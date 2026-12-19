/**
 * Limpieza del editor visual. Los campos `richtext` se guardan como HTML sencillo, que la web
 * pinta con `set:html` sin ninguna librería; el cuerpo de las entradas, como Markdown.
 */
const RENAME: Record<string, string> = { B: 'strong', I: 'em', DIV: 'p', H1: 'h2', H5: 'h4', H6: 'h4' };
const BLOCKS = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'pre', 'hr']);
const INLINE = new Set(['strong', 'em', 'a', 'code', 'br', 'img', 's', 'u', 'li']);
const DROP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'IFRAME', 'OBJECT', 'TEMPLATE']);

const escapeText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (value: string) => escapeText(value).replace(/"/g, '&quot;');
const isSafeUrl = (value: string) => !/^\s*(javascript|vbscript|data):/i.test(value);

const isElement = (node: Node): node is Element => node.nodeType === 1;
const tagOf = (element: Element) => RENAME[element.tagName] ?? element.tagName.toLowerCase();

function serialize(node: Node): string {
  if (node.nodeType === 3) return escapeText((node.nodeValue ?? '').replace(/\u00a0/g, ' '));
  if (!isElement(node) || DROP.has(node.tagName)) return '';
  const tag = tagOf(node);
  const inner = [...node.childNodes].map(serialize).join('');
  if (tag === 'br' || tag === 'hr') return `<${tag}>`;
  if (tag === 'img') {
    const src = node.getAttribute('src') ?? '';
    return src && isSafeUrl(src)
      ? `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(node.getAttribute('alt') ?? '')}">`
      : '';
  }
  if (tag === 'a') {
    const href = node.getAttribute('href') ?? '';
    if (!href || !isSafeUrl(href)) return inner;
    const target = node.getAttribute('target') === '_blank' ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${escapeAttribute(href)}"${target}>${inner}</a>`;
  }
  if (tag === 'li') return `<li>${inner.replace(/^<p>([\s\S]*)<\/p>$/, '$1')}</li>`;
  if (!BLOCKS.has(tag) && !INLINE.has(tag)) return inner;
  if (inner.trim() === '' || inner === '<br>') return '';
  return `<${tag}>${inner}</${tag}>`;
}

/**
 * Los bloques de primer nivel. El navegador mete las listas y citas nuevas dentro del párrafo donde
 * estaba el cursor, y un `<p>` no puede contener otro bloque: se sacan fuera.
 */
function topNodes(root: Node): Node[] {
  return [...root.childNodes].flatMap((node) =>
    isElement(node) && (tagOf(node) === 'p' || !BLOCKS.has(tagOf(node))) && node.querySelector('p,ul,ol,h2,h3,h4,blockquote,pre,hr,div')
      ? topNodes(node)
      : [node]
  );
}

/** HTML limpio: solo etiquetas de texto, sin estilos ni clases. */
export function toCleanHtml(root: Node): string {
  let html = '';
  let loose = '';
  const flush = () => {
    if (loose.trim() !== '') html += `<p>${loose.trim()}</p>`;
    loose = '';
  };
  for (const node of topNodes(root)) {
    if (isElement(node) && BLOCKS.has(tagOf(node))) {
      flush();
      html += serialize(node);
    } else {
      loose += serialize(node);
    }
  }
  flush();
  return html;
}

/** `false` si editarlo a la vista perdería algo: clases, tablas, HTML escrito a mano... */
export function isSimpleHtml(html: string, root: Node): boolean {
  const normalize = (value: string) =>
    value.replace(/>\s+</g, '><').replace(/\s+/g, ' ').replace(/ rel="[^"]*"/g, '').replace(/\s*\/>/g, '>').trim();
  const clean = normalize(toCleanHtml(root));
  const original = normalize(html);
  return clean === original || clean === `<p>${original}</p>`;
}

function inlineMarkdown(node: Node): string {
  if (node.nodeType === 3) return (node.nodeValue ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  if (!isElement(node) || DROP.has(node.tagName)) return '';
  const tag = tagOf(node);
  const inner = [...node.childNodes].map(inlineMarkdown).join('');
  // Los espacios van fuera de las marcas: "** hola**" no es negrita en Markdown.
  const wrap = (mark: string) => {
    const text = inner.trim();
    if (!text) return inner;
    return `${/^\s/.test(inner) ? ' ' : ''}${mark}${text}${mark}${/\s$/.test(inner) ? ' ' : ''}`;
  };
  switch (tag) {
    case 'strong':
      return wrap('**');
    case 'em':
      return wrap('*');
    case 'code':
      return `\`${node.textContent ?? ''}\``;
    case 'br':
      return '\n';
    case 'a': {
      const href = node.getAttribute('href') ?? '';
      return href && isSafeUrl(href) ? `[${inner.trim()}](${href})` : inner;
    }
    case 'img':
      return `![${node.getAttribute('alt') ?? ''}](${node.getAttribute('src') ?? ''})`;
    default:
      return inner;
  }
}

function listMarkdown(list: Element, depth: number): string {
  const ordered = list.tagName === 'OL';
  let index = 0;
  return [...list.children]
    .map((item) => {
      if (item.tagName === 'UL' || item.tagName === 'OL') return listMarkdown(item, depth + 1);
      index++;
      const nested = [...item.children].filter((child) => /^(UL|OL)$/.test(child.tagName));
      const text = [...item.childNodes]
        .filter((child) => !nested.includes(child as Element))
        .map(inlineMarkdown)
        .join('')
        .trim();
      return [
        `${'   '.repeat(depth)}${ordered ? `${index}.` : '-'} ${text}`,
        ...nested.map((child) => listMarkdown(child, depth + 1)),
      ].join('\n');
    })
    .join('\n');
}

export function toMarkdown(root: Node): string {
  const blocks: string[] = [];
  let loose = '';
  const flush = () => {
    if (loose.trim()) blocks.push(loose.trim());
    loose = '';
  };
  for (const node of topNodes(root)) {
    const tag = isElement(node) ? tagOf(node) : '';
    if (!BLOCKS.has(tag)) {
      loose += inlineMarkdown(node);
      continue;
    }
    flush();
    const element = node as Element;
    if (tag === 'hr') blocks.push('---');
    else if (tag === 'ul' || tag === 'ol') blocks.push(listMarkdown(element, 0));
    else if (tag === 'pre') {
      const code = element.querySelector('code');
      const language = /language-([\w-]+)/.exec(code?.className ?? '')?.[1] ?? '';
      blocks.push(`\`\`\`${language}\n${(element.textContent ?? '').replace(/\n$/, '')}\n\`\`\``);
    } else if (tag === 'blockquote') {
      const inner = element.querySelector('p') ? toMarkdown(element) : inlineMarkdown(element).trim();
      blocks.push(inner.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n'));
    } else {
      const level = /^h([2-4])$/.exec(tag)?.[1];
      const text = [...element.childNodes].map(inlineMarkdown).join('').trim();
      if (text) blocks.push(level ? `${'#'.repeat(Number(level))} ${text}` : text);
    }
  }
  flush();
  return blocks.join('\n\n');
}

const normalizeMarkdown = (value: string) =>
  value
    .replace(/\r\n/g, '\n')
    .replace(/^(\s*)[*+] /gm, '$1- ')
    .replace(/__([^_]+)__/g, '**$1**')
    .replace(/(^|[^\w_])_([^_\n]+)_(?!\w)/g, '$1*$2*')
    .replace(/^(\*{3,}|_{3,}|-{3,})$/gm, '---')
    .replace(/([^\n])\n(?=[^\n\-#>`\d\s])/g, '$1 ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n\n')
    .trim();

/** Solo se ofrece el editor visual si al guardar se obtiene el mismo Markdown. */
export function isSimpleMarkdown(markdown: string, root: Node): boolean {
  // Componentes MDX, HTML, tablas, notas al pie: se editan como texto para no estropearlos.
  // Dentro de un bloque de código sí pueden aparecer.
  const prose = markdown.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]+`/g, '');
  if (/^\s*(<[A-Za-z/!]|import\s|export\s|\||\[\^)|<\/?[A-Za-z][^>]*>/m.test(prose)) return false;
  return normalizeMarkdown(toMarkdown(root)) === normalizeMarkdown(markdown);
}
