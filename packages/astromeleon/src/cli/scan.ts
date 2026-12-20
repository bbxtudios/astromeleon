import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { listFiles, openProject, read } from './project.js';

const unique = <T,>(items: T[]) => [...new Set(items)];

/** Quita el código para quedarse con el marcado de un `.astro`. */
function markupOf(source: string): string {
  return source
    .replace(/^\s*---[\s\S]*?\n---/, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/** Textos escritos a mano en la plantilla: candidatos a ser editables. */
export function hardcodedTexts(source: string): string[] {
  return unique(
    [...markupOf(source).matchAll(/>([^<>{}]+)</g)]
      .map((match) => (match[1] ?? '').replace(/\s+/g, ' ').trim())
      // Restos de expresiones de JavaScript, no texto.
      .filter((text) => /\p{L}{2,}/u.test(text) && !/=>|[;]|\)\s*\.|\breturn\b/.test(text))
  );
}

const imagesOf = (source: string) =>
  unique([...markupOf(source).matchAll(/\bsrc="(\/[^"]+\.(?:png|jpe?g|webp|avif|svg|gif))"/g)].map((match) => match[1] ?? ''));

const dataOf = (source: string) =>
  unique([...source.matchAll(/['"]([^'"]+\.(?:json|ya?ml))['"]/g)].map((match) => match[1] ?? ''));

/** Radiografía de una web que no nació con el plugin, para que el agente sepa por dónde empezar. */
export function scan(root: string): string {
  const project = openProject(root);
  const lines: string[] = [];
  const section = (title: string, items: string[]) => {
    if (items.length > 0) lines.push(`\n## ${title}\n`, ...items);
  };
  const astro = project.astroConfig ? read(root, project.astroConfig) : '';
  const { dependencies } = project;
  const adapter = /\badapter\s*:\s*(\w+)/.exec(astro)?.[1];

  lines.push(
    `# Radiografía de la web`,
    '',
    `- Astro ${dependencies.astro}`,
    `- Estilos: ${dependencies.tailwindcss ? `Tailwind ${dependencies.tailwindcss}` : 'sin Tailwind'}`,
    `- Servidor para el panel: ${adapter ?? 'ninguno (en producción hará falta un adaptador o "apiBaseUrl")'}`,
    `- Interactividad: ${['react', 'vue', 'svelte', 'solid-js', 'preact', 'alpinejs'].filter((name) => dependencies[name]).join(', ') || 'ninguna librería'}`
  );

  const describe = (file: string) => {
    const source = read(root, file);
    const texts = hardcodedTexts(source);
    const images = imagesOf(source);
    const data = dataOf(source);
    const collections = unique([...source.matchAll(/get(?:Collection|Entry)\(\s*['"]([\w-]+)['"]/g)].map((match) => match[1] ?? ''));
    const details = [
      data.length ? `lee ${data.join(', ')}` : '',
      collections.length ? `usa la colección ${collections.join(', ')}` : '',
      texts.length ? `${texts.length} textos fijos: ${texts.slice(0, 4).map((text) => `«${text.slice(0, 50)}»`).join(', ')}${texts.length > 4 ? '…' : ''}` : '',
      images.length ? `${images.length} imágenes fijas` : '',
    ].filter(Boolean);
    return `- \`${file}\`${details.length ? `: ${details.join('; ')}` : ''}`;
  };

  section('Páginas', listFiles(root, 'src/pages', /\.astro$/).map(describe));
  section('Layouts', listFiles(root, 'src/layouts', /\.astro$/).map(describe));
  section('Componentes', listFiles(root, 'src/components', /\.astro$/).map(describe));
  section(
    'Componentes de otros frameworks (su contenido solo es editable si llega por props)',
    listFiles(root, 'src', /\.(tsx|jsx|vue|svelte)$/).map((file) => `- \`${file}\``)
  );

  const contentConfig = ['src/content.config.ts', 'src/content.config.mjs', 'src/content/config.ts'].find((file) =>
    existsSync(join(root, file))
  );
  if (contentConfig) {
    section('Colecciones de contenido', [
      `Definidas en \`${contentConfig}\`. Declara cada una en \`collections\` con los mismos campos.`,
      ...unique(listFiles(root, 'src/content', /\.(md|mdx|json)$/).map((file) => file.split('/').slice(0, -1).join('/'))).map(
        (dir) => `- \`${dir}\`: ${listFiles(root, dir, /\.(md|mdx|json)$/).length} archivos`
      ),
    ]);
  }
  section('Datos JSON', listFiles(root, 'src', /\.json$/).filter((file) => !file.startsWith('src/content/')).map((file) => `- \`${file}\``));

  const variables = listFiles(root, 'src', /\.css$/).flatMap((file) =>
    [...read(root, file).matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{3,8}|(?:rgb|hsl|oklch|oklab)\([^)]*\))/gi)].map(
      (match) => `- \`${match[1]}: ${match[2]}\` en \`${file}\``
    )
  );
  section('Colores en variables CSS (sirven con `cssVar`)', unique(variables).slice(0, 40));

  lines.push(
    '\n## Qué hacer\n',
    '1. Lleva a JSON los textos e imágenes fijos que el cliente deba poder cambiar, sin tocar el diseño.',
    '2. Decláralos en `src/cms/`: globales, páginas, bloques y colecciones.',
    '3. Comprueba con `npx astromeleon check` y abre el panel.',
    '',
    'La guía está en `node_modules/astromeleon/llms.txt`.'
  );
  return lines.join('\n');
}
