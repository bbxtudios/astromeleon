import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  buildFieldsRecordZodSchema,
  buildPageDataZodSchema,
  normalizeFieldsData,
  normalizePageData,
  walkFields,
} from '../config.js';
import { parseFrontmatter } from '../content/markdown.js';
import { CMS_DIR, findConfigPath, loadCmsConfig } from '../integration/load-config.js';
import { matchPageRoute, parsePageRoute, type PageRoute } from '../integration/page-routes.js';
import { DEFAULT_ADMIN_PATH } from '../paths.js';
import type { CmsConfig, FieldSchema } from '../types.js';
import { mentionOf } from './admin-path.js';
import { CliError, listFiles, openProject, read } from './project.js';

export interface Finding {
  level: 'error' | 'aviso';
  message: string;
}

const SOURCE = /\.(astro|ts|tsx|js|jsx|mjs|vue|svelte|mdx)$/;

/** Comprueba que la config, el contenido y las plantillas encajan. */
export async function check(root: string): Promise<{ findings: Finding[]; config: CmsConfig }> {
  const project = openProject(root);
  const configPath = findConfigPath(root);
  if (!configPath) throw new CliError(`Falta ${CMS_DIR}/cms.config.ts. Créalo con "npx astromeleon init".`);
  const { config } = await loadCmsConfig(root, configPath);

  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ level: 'error', message });
  const warn = (message: string) => findings.push({ level: 'aviso', message });

  const sources = listFiles(root, 'src', SOURCE)
    .filter((file) => !file.startsWith(`${CMS_DIR}/`))
    .map((file) => ({ file, text: read(root, file) }));
  const isRead = (path: string) => {
    const name = path.split('/').at(-1) ?? path;
    const parent = path.split('/').slice(0, -1).at(-1) ?? '';
    return sources.some(({ text }) => text.includes(name) || (parent !== '' && text.includes(`${parent}/*`)));
  };

  const routes = listFiles(root, 'src/pages', /\.astro$/)
    .map((file) => parsePageRoute(`/${file}`, '/src/pages'))
    .filter((route): route is PageRoute => route !== null);

  const readJson = (path: string, owner: string): unknown => {
    if (!existsSync(resolve(root, path))) {
      error(`${owner}: no existe ${path}.`);
      return undefined;
    }
    try {
      return JSON.parse(read(root, path));
    } catch (err: unknown) {
      error(`${owner}: ${path} no es JSON válido (${err instanceof Error ? err.message : String(err)}).`);
      return undefined;
    }
  };
  type Schema = ReturnType<typeof buildPageDataZodSchema>;
  const validate = (schema: Schema, value: unknown, path: string) => {
    const result = schema.safeParse(value);
    if (result.success) return;
    for (const issue of result.error.issues.slice(0, 8)) {
      error(`${path} → ${issue.path.join('.')}: ${issue.message}`);
    }
  };

  for (const [id, schema] of Object.entries(config.globals)) {
    const data = readJson(schema.path, `Global "${id}"`);
    if (data === undefined) continue;
    const normalized = normalizeFieldsData(schema.fields, data, config);
    validate(buildFieldsRecordZodSchema(schema.fields, config), normalized, schema.path);
    if (!isRead(schema.path)) warn(`Global "${id}": ningún archivo de src/ importa ${schema.path}.`);
  }

  const pageFiles = Object.entries(config.pages).map(([id, page]) => ({ id, path: page.path }));
  for (const [id, page] of Object.entries(config.pages)) {
    if (!matchPageRoute(routes, page.previewPath)) {
      error(`Página "${id}": ningún archivo de src/pages pinta "${page.previewPath}".`);
    }
    if (!isRead(page.path)) warn(`Página "${id}": ningún archivo de src/ importa ${page.path}.`);
  }
  if (config.dynamicPages) {
    const { directory, routePrefix = '/' } = config.dynamicPages;
    for (const path of listFiles(root, directory, /\.json$/)) {
      if (!pageFiles.some((page) => page.path === path)) {
        pageFiles.push({ id: path.split('/').at(-1)?.replace('.json', '') ?? path, path });
      }
    }
    if (!matchPageRoute(routes, `${routePrefix.replace(/\/+$/, '')}/una-pagina-nueva`)) {
      error(`dynamicPages: falta una página dinámica ([...slug].astro) que pinte ${directory}.`);
    }
    if (!existsSync(resolve(root, directory)) || listFiles(root, directory, /\.json$/).length === 0) {
      warn(
        `dynamicPages: deja al menos un JSON en ${directory} (puede llevar "published": false); sin él no hay vista previa de las páginas nuevas.`
      );
    }
  }
  for (const { id, path } of pageFiles) {
    const data = readJson(path, `Página "${id}"`);
    if (data === undefined) continue;
    const seen = new Set<string>();
    JSON.stringify(data, (key, value: unknown) => {
      if (key === '_id' && typeof value === 'string') {
        if (seen.has(value)) error(`${path}: hay dos bloques con _id "${value}".`);
        seen.add(value);
      }
      return value;
    });
    validate(buildPageDataZodSchema(config, id), normalizePageData(config, id, data), path);
  }

  for (const [id, collection] of Object.entries(config.collections)) {
    if (!collection.fields[collection.slugField]) {
      error(`Colección "${id}": slugField "${collection.slugField}" no está entre sus campos.`);
    }
    const files = listFiles(root, collection.directory, new RegExp(`\\.(${collection.format === 'mdx' ? 'mdx|md' : collection.format})$`));
    if (files.length === 0) warn(`Colección "${id}": no hay archivos .${collection.format} en ${collection.directory}.`);
    const schema = buildFieldsRecordZodSchema(collection.fields, config);
    for (const path of files) {
      try {
        const data = collection.format === 'json' ? JSON.parse(read(root, path)) : parseFrontmatter(read(root, path)).frontmatter;
        validate(schema, normalizeFieldsData(collection.fields, data, config), path);
      } catch (err: unknown) {
        error(`${path}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  for (const type of Object.keys(config.blocks)) {
    const hasComponent =
      sources.some(({ file }) => file.endsWith(`/${type}.astro`)) ||
      sources.some(({ text }) => new RegExp(`['"]${type}['"]|\\b${type}\\s*:`).test(text));
    if (!hasComponent) warn(`Bloque "${type}": no encuentro el componente que lo pinta en src/.`);
  }

  const widgets = config.admin?.widgets ?? {};
  const checkWidgets = (owner: string, fields: Record<string, FieldSchema>) =>
    walkFields(fields, (field, path) => {
      if (field.type === 'custom' && !widgets[field.widget]) {
        error(`${owner} → ${path.join('.')}: falta ${CMS_DIR}/widgets/${field.widget}.ts.`);
      }
      if (field.type === 'reference' && !config.collections[field.collection]) {
        error(`${owner} → ${path.join('.')}: no existe la colección "${field.collection}".`);
      }
    });
  for (const [id, item] of Object.entries(config.blocks)) checkWidgets(`Bloque "${id}"`, item.fields);
  for (const [id, item] of Object.entries(config.globals)) checkWidgets(`Global "${id}"`, item.fields);
  for (const [id, item] of Object.entries(config.collections)) checkWidgets(`Colección "${id}"`, item.fields);

  // Lo que permite desinstalar el plugin sin tocar la web.
  for (const { file, text } of sources) {
    if (/from\s+['"]astromeleon(\/[^'"]*)?['"]|import\(['"]astromeleon/.test(text)) {
      error(`${file} importa astromeleon. Fuera de ${CMS_DIR}/ la web no debe depender del plugin.`);
    }
    if (text.includes(`${CMS_DIR.replace('src/', '')}/cms.config`)) {
      error(`${file} importa la config del panel. La web no debe depender de ${CMS_DIR}/.`);
    }
  }

  if (config.adminPath && config.adminPath !== DEFAULT_ADMIN_PATH) {
    const mention = mentionOf(config.adminPath);
    const published = [
      ...listFiles(root, 'src', /\.(astro|vue|svelte|[jt]sx|mdx?|json)$/).filter((file) => !file.startsWith(`${CMS_DIR}/`)),
      ...listFiles(root, 'public', /\.(txt|html|xml|json|js)$|^_(headers|redirects)$/),
    ];
    for (const file of published.filter((name) => mention.test(read(root, name)))) {
      warn(`${file} nombra la dirección del panel (${config.adminPath}): si sale en la web, deja de ser discreta.`);
    }
  }

  if (!project.astroConfig || !/astromeleon/.test(read(root, project.astroConfig))) {
    error('astro.config no incluye la integración astromeleon().');
  } else if (!config.apiBaseUrl && !/\badapter\s*:/.test(read(root, project.astroConfig))) {
    warn('Sin adaptador de servidor ni "apiBaseUrl" el panel solo funciona en local (astro dev).');
  }
  if (existsSync(join(root, 'cms.config.ts')) && existsSync(join(root, CMS_DIR, 'cms.config.ts'))) {
    warn(`Hay dos configuraciones; se usa ${CMS_DIR}/cms.config.ts.`);
  }
  return { findings, config };
}
