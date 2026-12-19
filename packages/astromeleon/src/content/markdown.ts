import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

export interface ParsedFrontmatterDocument {
  frontmatter: Record<string, unknown>;
  body: string;
}

const FRONTMATTER_REGEX = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/**
 * Extrae y parsea frontmatter YAML sin depender de Buffer ni APIs exclusivas de Node.js.
 */
export function parseFrontmatter(rawContent: string): ParsedFrontmatterDocument {
  const match = FRONTMATTER_REGEX.exec(rawContent);
  if (!match) {
    return {
      frontmatter: {},
      body: rawContent.trim(),
    };
  }

  const yamlSource = match[1] ?? '';
  const body = rawContent.slice(match[0].length).replace(/^\r?\n+/, '');
  const parsed: unknown = yamlSource.trim().length > 0 ? parseYaml(yamlSource) : {};

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El frontmatter YAML debe ser un objeto clave-valor válido.');
  }

  return {
    frontmatter: parsed as Record<string, unknown>,
    body,
  };
}

/**
 * Serializa frontmatter YAML y cuerpo Markdown en un documento estándar compatible con Git y Astro.
 */
export function stringifyFrontmatter(
  frontmatter: Record<string, unknown>,
  body: string
): string {
  const yamlBlock = stringifyYaml(frontmatter, { lineWidth: 0 }).trimEnd();
  const normalizedBody = body.replace(/\r\n/g, '\n').trim();
  return `---\n${yamlBlock}\n---\n\n${normalizedBody}\n`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^(javascript|vbscript|data:text\/html):/i.test(trimmed)) {
    return '#';
  }
  return escapeHtml(trimmed);
}

function renderInlineMarkdown(text: string): string {
  const codePlaceholders: string[] = [];

  // 1. Proteger segmentos de código inline
  let processed = text.replace(/`([^`]+)`/g, (_match, code: string) => {
    const token = `@@CMSCODE${codePlaceholders.length}@@`;
    codePlaceholders.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  // 2. Escapar HTML restante
  processed = escapeHtml(processed);

  // 3. Imágenes: ![alt](url)
  processed = processed.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
    (_m, alt: string, url: string) => `<img src="${sanitizeUrl(url)}" alt="${alt}" loading="lazy" />`
  );

  // 4. Enlaces: [label](url)
  processed = processed.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_m, label: string, url: string) => `<a href="${sanitizeUrl(url)}">${label}</a>`
  );

  // 5. Negrita y cursiva
  processed = processed.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  processed = processed.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  processed = processed.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
  processed = processed.replace(/(^|[^_])_([^_]+)_(?!_)/g, '$1<em>$2</em>');

  // 6. Restaurar código inline
  for (let i = 0; i < codePlaceholders.length; i++) {
    processed = processed.replace(`@@CMSCODE${i}@@`, codePlaceholders[i] ?? '');
  }

  return processed;
}

/**
 * Renderizador Markdown -> HTML ligero, determinista y compatible con cualquier runtime Edge.
 */
export function renderMarkdownToHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return '';
  }

  const lines = normalized.split('\n');
  const htmlBlocks: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';

    // Saltar líneas vacías
    if (line.trim() === '') {
      index++;
      continue;
    }

    // Bloques de código cercados ```
    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(line.trim());
    if (fenceMatch) {
      const lang = fenceMatch[1];
      const codeLines: string[] = [];
      index++;
      while (index < lines.length && !(lines[index] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[index] ?? '');
        index++;
      }
      if (index < lines.length) {
        index++; // saltar cierre ```
      }
      const langAttr = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      htmlBlocks.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Encabezados # .. ######
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (headingMatch) {
      const level = (headingMatch[1] ?? '#').length;
      const content = renderInlineMarkdown(headingMatch[2] ?? '');
      htmlBlocks.push(`<h${level}>${content}</h${level}>`);
      index++;
      continue;
    }

    // Separador horizontal
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      htmlBlocks.push('<hr />');
      index++;
      continue;
    }

    // Citas >
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[index] ?? '').trim().replace(/^>\s?/, ''));
        index++;
      }
      htmlBlocks.push(`<blockquote><p>${renderInlineMarkdown(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    // Lista desordenada
    if (/^[-*+]\s+/.test(line.trim())) {
      const items: string[] = [];
      while (index < lines.length && /^[-*+]\s+/.test((lines[index] ?? '').trim())) {
        const itemText = (lines[index] ?? '').trim().replace(/^[-*+]\s+/, '');
        items.push(`<li>${renderInlineMarkdown(itemText)}</li>`);
        index++;
      }
      htmlBlocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Lista ordenada
    if (/^\d+\.\s+/.test(line.trim())) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test((lines[index] ?? '').trim())) {
        const itemText = (lines[index] ?? '').trim().replace(/^\d+\.\s+/, '');
        items.push(`<li>${renderInlineMarkdown(itemText)}</li>`);
        index++;
      }
      htmlBlocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Párrafo normal (agrupa líneas consecutivas que no inician otro bloque)
    const paragraphLines: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? '';
      const trimmed = current.trim();
      if (
        trimmed === '' ||
        trimmed.startsWith('```') ||
        /^(#{1,6})\s+/.test(trimmed) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed) ||
        trimmed.startsWith('>') ||
        /^[-*+]\s+/.test(trimmed) ||
        /^\d+\.\s+/.test(trimmed)
      ) {
        break;
      }
      paragraphLines.push(trimmed);
      index++;
    }
    htmlBlocks.push(`<p>${renderInlineMarkdown(paragraphLines.join(' '))}</p>`);
  }

  return htmlBlocks.join('\n');
}
