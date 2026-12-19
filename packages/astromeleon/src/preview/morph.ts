/**
 * Actualiza la página viva comparando tres árboles: lo que se ve ahora, el HTML anterior del
 * servidor y el nuevo. Solo se toca lo que cambió entre los dos últimos, así que lo que hayan
 * hecho los scripts de la web (animaciones, sliders, menús abiertos) se conserva.
 */
export interface MorphHooks {
  /** Elementos que no deben tocarse, como el texto que se está editando. */
  skip(live: Element): boolean;
  inserted(node: Node): void;
}

const isElement = (node: Node): node is Element => node.nodeType === 1;

function keyOf(node: Node): string {
  if (!isElement(node)) return '';
  const block = node.getAttribute('data-cms-block');
  return block ? `block:${block}` : node.id ? `#${node.id}` : '';
}

function significantChildren(parent: Node): Node[] {
  return [...parent.childNodes].filter((node) =>
    isElement(node)
      ? !node.hasAttribute('data-cms-ui')
      : node.nodeType === 3 && (node.nodeValue ?? '').trim() !== ''
  );
}

const compatible = (a: Node, b: Node) => a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

const tokens = (value: string | null) => new Set((value ?? '').split(/\s+/).filter(Boolean));

function declarations(value: string | null): Map<string, string> {
  return new Map(
    (value ?? '')
      .split(/;(?![^(]*\))/)
      .map((part): [string, string] => {
        const colon = part.indexOf(':');
        return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
      })
      .filter(([name]) => name !== '')
  );
}

export function morphAttributes(live: Element, prev: Element, next: Element): void {
  const names = new Set([...prev.getAttributeNames(), ...next.getAttributeNames()]);
  for (const name of names) {
    const before = prev.getAttribute(name);
    const after = next.getAttribute(name);
    if (before === after) continue;
    if (name === 'class') {
      const old = tokens(before);
      const fresh = tokens(after);
      live.classList.remove(...[...old].filter((token) => !fresh.has(token)));
      live.classList.add(...[...fresh].filter((token) => !old.has(token)));
    } else if (name === 'style' && 'style' in live) {
      const style = (live as HTMLElement).style;
      const old = declarations(before);
      const fresh = declarations(after);
      for (const property of old.keys()) if (!fresh.has(property)) style.removeProperty(property);
      for (const [property, value] of fresh) {
        if (old.get(property) === value) continue;
        const important = /\s*!important$/.test(value);
        style.setProperty(property, value.replace(/\s*!important$/, ''), important ? 'important' : '');
      }
    } else if (after === null) {
      live.removeAttribute(name);
    } else {
      live.setAttribute(name, after);
    }
  }
}

/** Empareja cada nodo nuevo con el que ya estaba: por clave, por igualdad y, si no, por orden. */
function pairChildren(prev: Node[], next: Node[]): Map<Node, Node> {
  const pairs = new Map<Node, Node>();
  const free = new Set(prev);
  const take = (node: Node, match: Node | undefined) => {
    if (!match) return false;
    pairs.set(node, match);
    free.delete(match);
    return true;
  };
  for (const node of next) {
    const key = keyOf(node);
    if (key) take(node, [...free].find((candidate) => compatible(candidate, node)));
  }
  for (const node of next) {
    if (!pairs.has(node)) take(node, [...free].find((candidate) => candidate.isEqualNode(node)));
  }
  for (const node of next) {
    if (!pairs.has(node)) take(node, [...free].find((candidate) => compatible(candidate, node)));
  }
  return pairs;
}

function morphChildren(live: Element, prev: Element, next: Element, hooks: MorphHooks): void {
  const document = live.ownerDocument;
  const before = significantChildren(prev);
  const after = significantChildren(next);
  const current = significantChildren(live);

  const liveOf = new Map<Node, Node>();
  let cursor = 0;
  for (const node of before) {
    const index = current.findIndex((child, i) => i >= cursor && compatible(child, node));
    if (index === -1) continue;
    liveOf.set(node, current[index] as Node);
    cursor = index + 1;
  }

  if (liveOf.size < before.length) {
    // Un script rehízo este contenido: no hay correspondencia fiable, se pinta de nuevo.
    const fresh = [...next.childNodes].map((node) => document.importNode(node, true));
    live.replaceChildren(...fresh);
    fresh.forEach((node) => hooks.inserted(node));
    return;
  }

  const pairs = pairChildren(before, after);
  const kept = new Set(pairs.values());
  for (const node of before) if (!kept.has(node)) liveOf.get(node)?.parentNode?.removeChild(liveOf.get(node) as Node);

  let last: Node | null = null;
  let lastIndex = -1;
  for (const node of after) {
    const match = pairs.get(node);
    const existing = match && liveOf.get(match);
    const target = existing ?? document.importNode(node, true);
    const index = match ? before.indexOf(match) : -1;
    if (existing && index > lastIndex) {
      lastIndex = index;
    } else {
      live.insertBefore(target, last ? last.nextSibling : live.firstChild);
    }
    last = target;
    if (existing && match) last = morphNode(existing, match, node, hooks);
    else hooks.inserted(target);
  }
}

/** Devuelve el nodo que queda en la página, que cambia si hubo que sustituirlo entero. */
export function morphNode(live: Node, prev: Node, next: Node, hooks: MorphHooks): Node {
  if (prev.isEqualNode(next)) return live;
  if (!isElement(live) || !isElement(prev) || !isElement(next)) {
    live.nodeValue = next.nodeValue;
    return live;
  }
  if (hooks.skip(live)) return live;
  if (/^(ASTRO-ISLAND|SCRIPT|STYLE|SVG)$/i.test(live.nodeName)) {
    // Una isla con props nuevas tiene que volver a hidratarse desde cero.
    const fresh = live.ownerDocument.importNode(next, true);
    live.replaceWith(fresh);
    hooks.inserted(fresh);
    return fresh;
  }
  morphAttributes(live, prev, next);
  morphChildren(live, prev, next, hooks);
  return live;
}
