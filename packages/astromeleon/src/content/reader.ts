import { normalizeFieldsData, normalizePageData } from '../config.js';
import type { CmsConfig, CollectionEntry, PageData, StorageAdapter } from '../types.js';
import { parseFrontmatter } from './markdown.js';

/** Lectura de contenido para la API del panel. La web no pasa por aquí: importa sus JSON. */

function parseJsonFile(rawText: string, filePath: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch (err: unknown) {
    throw new Error(
      `JSON inválido en "${filePath}": ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/** Archivo JSON de una página, sea declarada en `pages` o creada desde el panel. */
export function resolvePageFile(config: CmsConfig, pageId: string): string | null {
  const declared = config.pages[pageId];
  if (declared) return declared.path;
  if (!config.dynamicPages || !/^[a-zA-Z0-9_-]+$/.test(pageId)) return null;
  return `${config.dynamicPages.directory.replace(/\/+$/, '')}/${pageId}.json`;
}

export async function getGlobal(
  config: CmsConfig,
  globalId: string,
  adapter: StorageAdapter
): Promise<Record<string, unknown>> {
  const schema = config.globals[globalId];
  if (!schema) throw new Error(`"${globalId}" no está definido en la configuración del CMS.`);
  const file = await adapter.readFile(schema.path);
  return normalizeFieldsData(
    schema.fields,
    file ? parseJsonFile(file.content, schema.path) : {},
    config
  );
}

/** Devuelve `null` si la página todavía no tiene archivo. Incluye los bloques ocultos. */
export async function findPage(
  config: CmsConfig,
  pageId: string,
  adapter: StorageAdapter
): Promise<PageData | null> {
  const filePath = resolvePageFile(config, pageId);
  const file = filePath ? await adapter.readFile(filePath) : null;
  return file ? normalizePageData(config, pageId, parseJsonFile(file.content, file.path)) : null;
}

function splitFileName(filePath: string): { slug: string; extension: string } {
  const name = filePath.slice(filePath.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot === -1
    ? { slug: name, extension: '' }
    : { slug: name.slice(0, dot), extension: name.slice(dot + 1).toLowerCase() };
}

/** Páginas creadas desde el panel (`dynamicPages`). */
export async function getPages(config: CmsConfig, adapter: StorageAdapter): Promise<PageData[]> {
  if (!config.dynamicPages) return [];
  const declared = new Set(Object.values(config.pages).map((page) => page.path));
  const slugs = (await adapter.listFiles(config.dynamicPages.directory))
    .filter((file) => file.endsWith('.json') && !declared.has(file))
    .map((file) => splitFileName(file).slug)
    .filter((slug) => !config.pages[slug]);
  const pages = await Promise.all(
    slugs.map(async (slug) => {
      const page = await findPage(config, slug, adapter);
      return page ? { ...page, slug } : null;
    })
  );
  return pages.filter((page): page is NonNullable<typeof page> => page !== null);
}

async function readEntry(
  config: CmsConfig,
  collectionId: string,
  filePath: string,
  adapter: StorageAdapter
): Promise<CollectionEntry | null> {
  const schema = config.collections[collectionId];
  const file = schema ? await adapter.readFile(filePath) : null;
  if (!schema || !file) return null;
  const { slug } = splitFileName(filePath);
  const { data, body } =
    schema.format === 'json'
      ? { data: parseJsonFile(file.content, filePath) as Record<string, unknown>, body: '' }
      : (() => {
          const parsed = parseFrontmatter(file.content);
          return { data: parsed.frontmatter, body: parsed.body };
        })();
  return {
    slug,
    collection: collectionId,
    filePath,
    data: normalizeFieldsData(schema.fields, data, config),
    body,
  };
}

export async function getCollectionItems(
  config: CmsConfig,
  collectionId: string,
  adapter: StorageAdapter
): Promise<CollectionEntry[]> {
  const schema = config.collections[collectionId];
  if (!schema) return [];
  const allowed = schema.format === 'mdx' ? ['mdx', 'md'] : [schema.format];
  const files = (await adapter.listFiles(schema.directory)).filter((file) =>
    allowed.includes(splitFileName(file).extension)
  );
  const entries = await Promise.all(
    files.map((file) => readEntry(config, collectionId, file, adapter))
  );
  return entries.filter((entry): entry is CollectionEntry => entry !== null);
}

export async function getCollectionItem(
  config: CmsConfig,
  collectionId: string,
  slug: string,
  adapter: StorageAdapter
): Promise<CollectionEntry | null> {
  const schema = config.collections[collectionId];
  if (!schema) return null;
  for (const extension of schema.format === 'mdx' ? ['mdx', 'md'] : [schema.format]) {
    const path = `${schema.directory.replace(/\/+$/, '')}/${slug}.${extension}`;
    const entry = await readEntry(config, collectionId, path, adapter);
    if (entry) return entry;
  }
  return null;
}
