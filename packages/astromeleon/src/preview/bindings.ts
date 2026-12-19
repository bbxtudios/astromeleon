import { getAtPath } from '../content/block-tree.js';
import type { FieldType, PreviewScope } from '../types.js';

/**
 * Averigua qué campo pinta cada elemento. Si la plantilla lleva `data-cms-field` o
 * `data-cms-global`, manda; si no, se deduce comparando los textos y las imágenes con los datos.
 * Por eso una web que ya existía se puede editar sin tocar sus componentes.
 */
export interface Binding {
  scope: string;
  field: string;
  type: FieldType;
}

interface Leaf {
  field: string;
  type: FieldType;
  text: string;
}

const TEXT_TYPES = new Set<FieldType>(['text', 'textarea', 'richtext', 'link', 'date']);
const MAX_TEXT = 4000;

export const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const stripMarkdown = (value: string) =>
  value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|\*|_|`)/g, '');

export function typeOfField(scope: PreviewScope, field: string): FieldType | undefined {
  const pattern = field.replace(/(^|\.)\d+(?=\.|$)/g, '$1*');
  return (
    scope.fieldTypes[pattern] ??
    (/\.(label|url)$/.test(pattern) && scope.fieldTypes[pattern.replace(/\.\w+$/, '')] === 'link'
      ? 'link'
      : undefined)
  );
}

/** Todos los valores de texto e imagen de un ámbito, con las listas expandidas. */
export function collectLeaves(scope: PreviewScope, data: Record<string, unknown>): Leaf[] {
  const leaves: Leaf[] = [];
  for (const [pattern, type] of Object.entries(scope.fieldTypes)) {
    if (!TEXT_TYPES.has(type) && type !== 'image' && type !== 'gallery') continue;
    let paths = [''];
    for (const segment of pattern.split('.')) {
      paths = paths.flatMap((path) => {
        const join = (part: string | number) => (path ? `${path}.${part}` : String(part));
        if (segment !== '*') return [join(segment)];
        const list = getAtPath(data, path);
        return Array.isArray(list) ? list.map((_, index) => join(index)) : [];
      });
    }
    for (const path of paths) {
      const value = getAtPath(data, path);
      const push = (field: string, text: unknown, leafType = type) => {
        if (typeof text === 'string' && text.trim() !== '') {
          leaves.push({ field, type: leafType, text });
        }
      };
      if (type === 'link') push(`${path}.label`, (value as { label?: unknown } | null)?.label);
      else if (type === 'gallery' && Array.isArray(value)) {
        value.forEach((image: { src?: unknown }, index) => push(`${path}.${index}.src`, image?.src, 'image'));
      } else push(path, value);
    }
  }
  return leaves;
}

function imageMatches(element: Element, url: string): boolean {
  const name = url.split('/').pop() ?? url;
  return ['src', 'srcset', 'data-src', 'poster', 'style'].some((attribute) => {
    const value = element.getAttribute(attribute);
    return Boolean(value && (value.includes(url) || decodeURIComponent(value).includes(`/${name}`)));
  });
}

export function findBlockElement(root: ParentNode, id: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-cms-block="${CSS.escape(id)}"]`);
}

export function computeBindings(
  root: HTMLElement,
  scopes: PreviewScope[],
  usePublished: boolean
): Map<Element, Binding> {
  const bindings = new Map<Element, Binding>();
  const order = (scope: PreviewScope) =>
    scope.key.startsWith('block:') ? 0 : scope.key.startsWith('global:') ? 2 : 1;

  for (const scope of [...scopes].sort((a, b) => order(a) - order(b))) {
    const isBlock = scope.key.startsWith('block:');
    const isGlobal = scope.key.startsWith('global:');
    const blockId = isBlock ? scope.key.slice('block:'.length) : null;
    const scopeRoot = blockId ? findBlockElement(root, blockId) : root;
    if (!scopeRoot) continue;

    const claimed = new Set<string>();
    const bind = (element: Element, field: string, type: FieldType | undefined) => {
      if (!type || bindings.has(element)) return;
      bindings.set(element, { scope: scope.key, field, type });
      claimed.add(field);
    };

    const elements = [scopeRoot, ...scopeRoot.querySelectorAll('*')].filter((element) => {
      if (element.closest('[data-cms-ui], script, style, svg')) return false;
      const owner = element.closest('[data-cms-block]');
      return isBlock ? owner === scopeRoot : isGlobal || owner === null;
    });

    // 1. Lo que la plantilla declara.
    for (const element of elements) {
      if (isGlobal) {
        const [globalId, ...rest] = (element.getAttribute('data-cms-global') ?? '').split('.');
        if (globalId === scope.key.slice('global:'.length)) {
          bind(element, rest.join('.'), typeOfField(scope, rest.join('.')));
        }
      } else {
        const field = element.getAttribute('data-cms-field');
        if (field) bind(element, field, typeOfField(scope, field));
      }
    }

    // 2. Lo que se deduce por el contenido.
    const leaves = collectLeaves(scope, usePublished ? scope.published : scope.data).filter(
      (leaf) => !claimed.has(leaf.field) && !claimed.has(leaf.field.replace(/\.label$/, ''))
    );
    const texts = new Map<string, Leaf[]>();
    for (const leaf of leaves) {
      if (leaf.type === 'image') continue;
      const text = normalizeText(leaf.type === 'richtext' ? stripMarkdown(leaf.text) : leaf.text);
      if (text.length < 2 || text.length > MAX_TEXT) continue;
      texts.set(text, [...(texts.get(text) ?? []), leaf]);
    }
    const images = leaves.filter((leaf) => leaf.type === 'image');
    const used = new Map<string, number>();

    for (const element of elements) {
      if (bindings.has(element)) continue;
      const image = images.find((leaf) => imageMatches(element, leaf.text));
      if (image) {
        bind(element, image.field, 'image');
        if (!isGlobal) images.splice(images.indexOf(image), 1);
        continue;
      }
      const raw = element.textContent ?? '';
      if (raw.length === 0 || raw.length > MAX_TEXT * 2) continue;
      const text = normalizeText(raw);
      const candidates = texts.get(text);
      if (!candidates) continue;
      // Solo el elemento más interno con ese texto.
      if ([...element.children].some((child) => normalizeText(child.textContent ?? '') === text)) {
        continue;
      }
      const seen = used.get(text) ?? 0;
      const leaf = candidates[isGlobal ? seen % candidates.length : seen];
      if (!leaf) continue;
      used.set(text, seen + 1);
      bind(element, leaf.field, leaf.type);
    }
  }
  return bindings;
}
