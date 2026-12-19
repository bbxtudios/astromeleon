/**
 * Se carga dentro de la web cuando el panel la abre en su iframe. Dibuja la selección, permite
 * escribir sobre el propio texto y arrastrar bloques, y aplica el HTML que pinta el servidor.
 */
import { getAtPath } from '../content/block-tree.js';
import type {
  PreviewClientMessage,
  PreviewDropTarget,
  PreviewMessage,
  PreviewScope,
  PreviewState,
} from '../types.js';
import {
  computeBindings,
  findBlockElement,
  normalizeText,
  typeOfField,
  type Binding,
} from './bindings.js';
import { morphAttributes, morphNode, type MorphHooks } from './morph.js';
import { Overlay, type ToolbarAction } from './overlay.js';

const BLOCK = '[data-cms-block]';
const CONTAINER = '[data-cms-blocks]';

let state: PreviewState | null = null;
let bindings = new Map<Element, Binding>();
let bindingsDirty = true;
let serverDocument: Document | null = null;
let selectedScope: string | null = null;
let selectedField: string | null = null;
let hovered: Element | null = null;
let editing: { element: HTMLElement; binding: Binding; original: string } | null = null;

const send = (message: PreviewClientMessage) => window.parent.postMessage(message, location.origin);

const overlay = new Overlay({
  action: (action: ToolbarAction) => {
    const blockId = selectedBlockId();
    if (blockId) send({ type: 'CMS_ACTION', blockId, action });
  },
  insert: (edge) => {
    const block = hovered?.closest(BLOCK) ?? selectedBlockElement();
    const container = block && containerOf(block);
    if (!block || !container) return;
    send({
      type: 'CMS_INSERT',
      target: { container, refId: block.getAttribute('data-cms-block'), after: edge === 'after' },
    });
  },
  dragStart: (event) => startBlockDrag(event),
});

/* ---------- Consultas sobre la página ---------- */

const scopeOf = (key: string): PreviewScope | undefined =>
  state?.scopes.find((scope) => scope.key === key);
const blockMeta = (id: string | null) => state?.blocks.find((block) => block.id === id);
const selectedBlockId = () =>
  selectedScope?.startsWith('block:') ? selectedScope.slice('block:'.length) : null;
const selectedBlockElement = () => {
  const id = selectedBlockId();
  return id ? findBlockElement(document, id) : null;
};

/** Los envoltorios con `display: contents` no ocupan sitio: se mide lo que contienen. */
function rectOf(element: Element): DOMRect {
  const own = element.getBoundingClientRect();
  if (own.width > 0 && own.height > 0) return own;
  const rects = [...element.children].map(rectOf).filter((rect) => rect.width > 0);
  if (rects.length === 0) return own;
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  return new DOMRect(
    left,
    top,
    Math.max(...rects.map((rect) => rect.right)) - left,
    Math.max(...rects.map((rect) => rect.bottom)) - top
  );
}

/** La plantilla puede no marcar el contenedor principal; entonces es el padre de los bloques. */
function containerOf(block: Element): string | null {
  const marked = block.parentElement?.closest(CONTAINER)?.getAttribute('data-cms-blocks');
  if (marked) return marked;
  const id = block.getAttribute('data-cms-block') ?? '';
  return state?.containers.find((container) => container.order.includes(id))?.key ?? null;
}

function containerElement(key: string): Element | null {
  const marked = document.querySelector(`[data-cms-blocks="${CSS.escape(key)}"]`);
  if (marked) return marked;
  const first = state?.containers.find((container) => container.key === key)?.order[0];
  return (first && findBlockElement(document, first)?.parentElement) || null;
}

function getBindings(): Map<Element, Binding> {
  if (bindingsDirty && state) {
    bindings = computeBindings(document.body, state.scopes, !state.rendered);
    bindingsDirty = false;
  }
  return bindings;
}

function boundAncestor(target: Element): { element: HTMLElement; binding: Binding } | null {
  const map = getBindings();
  const block = target.closest(BLOCK);
  for (let node: Element | null = target; node; node = node.parentElement) {
    const binding = map.get(node);
    if (binding) return { element: node as HTMLElement, binding };
    if (node === block) return null;
  }
  return null;
}

/* ---------- Dibujo de la selección ---------- */

function refresh(): void {
  const blockElement = selectedBlockElement();
  if (blockElement && state) {
    const id = selectedBlockId();
    const meta = blockMeta(id);
    const container = state.containers.find((item) => item.order.includes(id ?? ''));
    const nested = Boolean(blockElement.parentElement?.closest(BLOCK));
    const movable = !state.lockStructure && !meta?.locked;
    const index = container?.order.indexOf(id ?? '') ?? -1;
    const actions = new Set<ToolbarAction>();
    if (nested) actions.add('parent');
    if (movable) {
      if (index > 0) actions.add('up');
      if (container && index < container.order.length - 1) actions.add('down');
      actions.add('duplicate').add('hide').add('delete');
    }
    overlay.showSelection({
      rect: rectOf(blockElement),
      label: meta?.label ?? 'Bloque',
      actions,
      draggable: movable,
    });
  } else if (selectedScope && selectedField) {
    const element = [...getBindings()].find(
      ([, binding]) => binding.scope === selectedScope && binding.field === selectedField
    )?.[0];
    overlay.showSelection(
      element ? { rect: rectOf(element), label: '', actions: null, draggable: false } : null
    );
  } else {
    overlay.showSelection(null);
  }

  if (editing || !hovered?.isConnected) {
    overlay.showHover(null);
    overlay.showInsert(null);
    return;
  }
  const block = hovered.closest(BLOCK);
  const bound = boundAncestor(hovered);
  if (bound) {
    const isForeign = !bound.binding.scope.startsWith('block:');
    overlay.showHover({
      rect: rectOf(bound.element),
      label: isForeign ? (scopeOf(bound.binding.scope)?.label ?? '') : '',
      isField: true,
    });
  } else if (block && block !== blockElement) {
    const meta = blockMeta(block.getAttribute('data-cms-block'));
    overlay.showHover(meta ? { rect: rectOf(block), label: meta.label, isField: false } : null);
  } else {
    overlay.showHover(null);
  }
  overlay.showInsert(block && state && !state.lockStructure ? rectOf(block) : null);
}

let frame = 0;
function scheduleRefresh(): void {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(refresh);
}

/* ---------- Huecos vacíos ---------- */

function syncPlaceholders(): void {
  for (const container of document.querySelectorAll<HTMLElement>(CONTAINER)) {
    const placeholder = container.querySelector<HTMLElement>(':scope > [data-cms-placeholder]');
    const isEmpty = !container.querySelector(BLOCK) && !state?.lockStructure;
    if (!isEmpty) {
      placeholder?.remove();
      continue;
    }
    if (placeholder) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-cms-ui', '');
    button.setAttribute('data-cms-placeholder', '');
    button.textContent = '+  Añadir bloque';
    button.style.cssText =
      'all:unset;box-sizing:border-box;display:grid;place-items:center;width:100%;min-height:96px;margin:4px 0;cursor:pointer;border:1.5px dashed currentColor;border-radius:8px;opacity:.55;font:500 14px system-ui,sans-serif;text-align:center';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      send({
        type: 'CMS_INSERT',
        target: {
          container: container.getAttribute('data-cms-blocks') ?? '',
          refId: null,
          after: true,
        },
      });
    });
    container.append(button);
  }
}

/* ---------- HTML del servidor ---------- */

/**
 * Lo recién insertado puede quedarse invisible esperando a un script de aparición que ya se
 * ejecutó. Si sigue transparente pasado un momento, se muestra.
 */
function revealInserted(node: Node): void {
  if (!(node instanceof HTMLElement)) return;
  setTimeout(() => {
    for (const element of [node, ...node.querySelectorAll<HTMLElement>('*')]) {
      const style = getComputedStyle(element);
      if (style.opacity === '0' && element.offsetHeight > 0 && style.pointerEvents !== 'none') {
        element.style.setProperty('opacity', '1', 'important');
        element.style.setProperty('transform', 'none', 'important');
      }
    }
    scheduleRefresh();
  }, 500);
}

function runScripts(node: Node): void {
  if (!(node instanceof Element)) return;
  const scripts = node.matches('script') ? [node] : [...node.querySelectorAll('script')];
  for (const script of scripts as HTMLScriptElement[]) {
    // Un módulo ya cargado no vuelve a ejecutarse; los demás hay que recrearlos para que corran.
    if (script.src && [...document.scripts].some((other) => other !== script && other.src === script.src)) {
      continue;
    }
    const fresh = document.createElement('script');
    for (const { name, value } of script.attributes) fresh.setAttribute(name, value);
    fresh.textContent = script.textContent;
    script.replaceWith(fresh);
  }
}

const hooks: MorphHooks = {
  skip: (live) => editing?.element === live,
  inserted: (node) => {
    runScripts(node);
    revealInserted(node);
  },
};

function withPendingMedia(html: string): string {
  let result = html;
  for (const [url, temporary] of Object.entries(state?.media ?? {})) {
    if (state?.base) result = result.replaceAll(`${state.base}${url}`, temporary);
    result = result.replaceAll(url, temporary);
  }
  return result;
}

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

async function loadPristineDocument(): Promise<Document> {
  const response = await fetch(location.href, { headers: { Accept: 'text/html' } });
  return parse(await response.text());
}
const pristine = loadPristineDocument().catch(() => null);

let applying: Promise<void> = Promise.resolve();

function applyHtml(html: string): void {
  applying = applying.then(async () => {
    const before = serverDocument ?? (await pristine);
    const after = parse(withPendingMedia(html));
    if (!before) return;

    const loaded = new Set(
      [...document.head.querySelectorAll('link[rel=stylesheet], style')].map(
        (node) => node.getAttribute('href') ?? node.textContent
      )
    );
    for (const node of after.head.querySelectorAll('link[rel=stylesheet], style')) {
      if (!loaded.has(node.getAttribute('href') ?? node.textContent)) {
        document.head.append(document.importNode(node, true));
      }
    }
    document.title = after.title;
    morphAttributes(document.documentElement, before.documentElement, after.documentElement);
    morphNode(document.body, before.body, after.body, hooks);
    serverDocument = after;
    afterDomChange();
    document.dispatchEvent(new CustomEvent('astromeleon:render'));
  });
}

// Una página nueva aún no tiene bloques al cargar: se vuelve a mirar cuando llega su HTML.
let reportedStyles: boolean | null = null;
function reportStyles(): void {
  const supported = document.querySelector('[data-cms-styles]') !== null;
  if (supported !== reportedStyles) send({ type: 'CMS_STYLES', supported });
  reportedStyles = supported;
}

function afterDomChange(): void {
  bindingsDirty = true;
  syncPlaceholders();
  scheduleRefresh();
  reportStyles();
}

/* ---------- Sin servidor: se actualiza campo a campo ---------- */

const originalBodies = new WeakMap<Element, string>();
function applyBody(): void {
  for (const element of document.querySelectorAll('[data-cms-body]')) {
    const original = originalBodies.get(element) ?? element.innerHTML;
    originalBodies.set(element, original);
    const html = withPendingMedia(state?.bodyHtml ?? original);
    if (element.innerHTML !== html) element.innerHTML = html;
  }
}

function applyFields(): void {
  if (!state) return;
  applyBody();
  for (const [element, binding] of getBindings()) {
    const scope = scopeOf(binding.scope);
    if (!scope || element === editing?.element) continue;
    const value = getAtPath(scope.data, binding.field);
    if (typeof value !== 'string') continue;
    if (binding.type === 'image') {
      const url = state.media[value] ?? value;
      if (element instanceof HTMLImageElement && element.getAttribute('src') !== url) {
        element.removeAttribute('srcset');
        element.src = url;
      }
    } else if (
      binding.type !== 'richtext' &&
      normalizeText(element.textContent ?? '') !== normalizeText(value)
    ) {
      element.textContent = value;
    }
  }
  for (const container of state.containers) {
    const parent = containerElement(container.key);
    if (!parent) continue;
    const visible = new Set(container.order);
    for (const block of parent.querySelectorAll<HTMLElement>(BLOCK)) {
      if (block.parentElement !== parent) continue;
      block.hidden = !visible.has(block.getAttribute('data-cms-block') ?? '');
    }
    container.order.forEach((id, index) => {
      const element = findBlockElement(parent, id);
      const previous = container.order[index - 1];
      const anchor = previous ? findBlockElement(parent, previous) : null;
      if (element && anchor && anchor.nextElementSibling !== element) anchor.after(element);
    });
  }
  scheduleRefresh();
}

/* ---------- Escribir sobre la página ---------- */

function readText(element: HTMLElement): string {
  let text = '';
  for (const node of element.childNodes) {
    text += node.nodeName === 'BR' ? '\n' : (node.textContent ?? '');
  }
  return text.replace(/\u00a0/g, ' ').replace(/\n$/, '');
}

function canEditInline(element: HTMLElement, binding: Binding): boolean {
  return (
    ['text', 'textarea', 'link'].includes(binding.type) &&
    [...element.children].every((child) => child.nodeName === 'BR') &&
    element.textContent !== ''
  );
}

function startEditing(element: HTMLElement, binding: Binding, event?: MouseEvent): void {
  if (editing?.element === element) return;
  stopEditing();
  const scope = scopeOf(binding.scope);
  const value = scope && getAtPath(scope.data, binding.field);
  // Se edita el valor guardado, no lo que se ve: la plantilla puede haberlo transformado.
  if (typeof value === 'string' && normalizeText(value) !== normalizeText(readText(element))) return;
  editing = { element, binding, original: readText(element) };
  element.setAttribute('contenteditable', 'plaintext-only');
  element.style.setProperty('outline', 'none');
  element.focus({ preventScroll: true });
  if (event && document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(event.clientX, event.clientY);
    if (range && element.contains(range.startContainer)) {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }
  }
  scheduleRefresh();
}

function stopEditing(): void {
  if (!editing) return;
  const { element } = editing;
  editing = null;
  element.removeAttribute('contenteditable');
  element.style.removeProperty('outline');
  if (element.getAttribute('style') === '') element.removeAttribute('style');
  bindingsDirty = true;
  scheduleRefresh();
}

document.addEventListener('input', (event) => {
  if (!editing || event.target !== editing.element) return;
  const { element, binding } = editing;
  send({
    type: 'CMS_INLINE',
    scope: binding.scope,
    field: binding.field,
    value: binding.type === 'textarea' ? readText(element) : normalizeText(readText(element)),
  });
  scheduleRefresh();
});
document.addEventListener('focusout', (event) => {
  if (editing && event.target === editing.element) stopEditing();
});

/* ---------- Ratón y teclado ---------- */

function select(scope: string | null, field: string | null, scroll: boolean): void {
  selectedScope = scope;
  selectedField = field;
  if (scroll) {
    const element =
      selectedBlockElement() ??
      [...getBindings()].find(([, binding]) => binding.scope === scope && (!field || binding.field === field))?.[0];
    if (element) {
      const rect = rectOf(element);
      if (rect.top < 60 || rect.top > innerHeight * 0.7) {
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({
          top: rect.top + scrollY - Math.max(80, (innerHeight - rect.height) / 3),
          behavior: reduce ? 'instant' : 'smooth',
        });
      }
    }
  }
  scheduleRefresh();
}

document.addEventListener('pointermove', (event) => {
  if (dragging || overlay.owns(event)) return;
  if (hovered === event.target) return;
  hovered = event.target as Element;
  scheduleRefresh();
});
document.documentElement.addEventListener('pointerleave', () => {
  hovered = null;
  scheduleRefresh();
});

window.addEventListener(
  'click',
  (event) => {
    if (overlay.owns(event)) return;
    const target = event.target as Element;
    if (target.closest('[data-cms-placeholder]')) return;
    const link = target.closest<HTMLAnchorElement>('a[href]');
    event.preventDefault();
    if (editing?.element.contains(target)) {
      event.stopPropagation();
      return;
    }
    if (link && (event.ctrlKey || event.metaKey) && link.origin === location.origin) {
      send({ type: 'CMS_NAVIGATE', pathname: link.pathname });
      return;
    }
    const bound = boundAncestor(target);
    const block = target.closest(BLOCK);
    // Botones propios de la web (pestañas, acordeones) siguen funcionando mientras se edita.
    if (link || target.closest('button[type=submit], form button:not([type])')) event.stopPropagation();

    if (bound) {
      select(bound.binding.scope, bound.binding.field, false);
      send({ type: 'CMS_PICK', scope: bound.binding.scope, field: bound.binding.field });
      if (canEditInline(bound.element, bound.binding)) startEditing(bound.element, bound.binding, event);
      return;
    }
    const scope = block ? `block:${block.getAttribute('data-cms-block')}` : null;
    select(scope, null, false);
    send({ type: 'CMS_PICK', scope, field: null });
  },
  true
);
window.addEventListener('submit', (event) => event.preventDefault(), true);

window.addEventListener(
  'keydown',
  (event) => {
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const shortcut =
      modifier && key === 's'
        ? 'save'
        : modifier && (key === 'y' || (key === 'z' && event.shiftKey))
          ? 'redo'
          : modifier && key === 'z'
            ? 'undo'
            : null;
    if (shortcut) {
      event.preventDefault();
      stopEditing();
      send({ type: 'CMS_SHORTCUT', key: shortcut });
      return;
    }
    if (editing) {
      if (event.key === 'Escape' || (event.key === 'Enter' && editing.binding.type !== 'textarea')) {
        event.preventDefault();
        editing.element.blur();
      }
      event.stopPropagation();
      return;
    }
    if ((event.target as Element).closest('input, textarea, select')) return;
    const blockId = selectedBlockId();
    if (event.key === 'Escape') {
      select(null, null, false);
      send({ type: 'CMS_SHORTCUT', key: 'escape' });
    } else if (blockId && !state?.lockStructure && !blockMeta(blockId)?.locked) {
      const action =
        event.key === 'Delete' || event.key === 'Backspace'
          ? 'delete'
          : event.altKey && event.key === 'ArrowUp'
            ? 'up'
            : event.altKey && event.key === 'ArrowDown'
              ? 'down'
              : modifier && key === 'd'
                ? 'duplicate'
                : null;
      if (action) {
        event.preventDefault();
        send({ type: 'CMS_ACTION', blockId, action });
      }
    }
  },
  true
);

/* ---------- Arrastrar ---------- */

let dragging: { blockType: string; blockId: string | null } | null = null;
let dropTarget: PreviewDropTarget | null = null;

function directBlocks(container: Element): Element[] {
  const ownBlock = container.closest(BLOCK);
  return [...container.querySelectorAll(BLOCK)].filter(
    (block) => (block.parentElement?.closest(BLOCK) ?? null) === ownBlock && container.contains(block)
  );
}

function trackDrag(x: number, y: number, blockType: string, blockId: string | null): void {
  dragging = { blockType, blockId };
  const edge = 70;
  if (y < edge) window.scrollBy({ top: -(edge - y) / 3, behavior: 'instant' });
  else if (y > innerHeight - edge) {
    window.scrollBy({ top: (y - innerHeight + edge) / 3, behavior: 'instant' });
  }

  const dragged = blockId ? findBlockElement(document, blockId) : null;
  const candidates = (state?.containers ?? [])
    .filter((container) => !container.allowed || container.allowed.includes(blockType))
    .map((container) => ({ container, element: containerElement(container.key) }))
    .filter(
      (item): item is { container: typeof item.container; element: Element } =>
        item.element !== null && !dragged?.contains(item.element)
    )
    .map((item) => ({ ...item, rect: rectOf(item.element) }));

  // El más interno que esté bajo el cursor; fuera de todos, el principal.
  const inside = candidates.filter(
    ({ rect }) => x >= rect.left && x <= rect.right && y >= rect.top - 12 && y <= rect.bottom + 12
  );
  const best =
    inside.sort((a, b) => a.rect.width * a.rect.height - b.rect.width * b.rect.height)[0] ??
    candidates.find(({ container }) => !container.key.includes(':'));
  if (!best) {
    dropTarget = null;
    overlay.showDrop(null);
    return;
  }

  const blocks = directBlocks(best.element).filter((block) => block !== dragged);
  if (blocks.length === 0) {
    dropTarget = { container: best.container.key, refId: null, after: true };
    overlay.showDrop({
      x: best.rect.left,
      y: best.rect.top + best.rect.height / 2 - 2,
      width: best.rect.width,
      height: 4,
    });
    return;
  }
  const rects = blocks.map(rectOf);
  const [first, second] = rects;
  const horizontal = Boolean(first && second && second.left >= first.right - 4);
  let nearest = 0;
  let distance = Infinity;
  rects.forEach((rect, index) => {
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    if (Math.hypot(dx, dy) < distance) {
      distance = Math.hypot(dx, dy);
      nearest = index;
    }
  });
  const rect = rects[nearest] as DOMRect;
  const after = horizontal ? x > rect.left + rect.width / 2 : y > rect.top + rect.height / 2;
  dropTarget = {
    container: best.container.key,
    refId: blocks[nearest]?.getAttribute('data-cms-block') ?? null,
    after,
  };
  overlay.showDrop(
    horizontal
      ? { x: (after ? rect.right : rect.left) - 2, y: rect.top, width: 4, height: rect.height }
      : { x: rect.left, y: (after ? rect.bottom : rect.top) - 2, width: rect.width, height: 4 }
  );
}

function endDrag(): void {
  dragging = null;
  dropTarget = null;
  overlay.showDrop(null);
  overlay.showGhost(null);
  scheduleRefresh();
}

function startBlockDrag(event: PointerEvent): void {
  const blockId = selectedBlockId();
  const meta = blockMeta(blockId);
  if (!blockId || !meta) return;
  event.preventDefault();
  const grip = event.currentTarget as HTMLElement;
  grip.setPointerCapture(event.pointerId);
  const move = (moveEvent: PointerEvent) => {
    trackDrag(moveEvent.clientX, moveEvent.clientY, meta.type, blockId);
    overlay.showGhost(meta.label, moveEvent.clientX, moveEvent.clientY);
  };
  const finish = (cancelled: boolean) => {
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', drop);
    grip.removeEventListener('pointercancel', cancel);
    if (!cancelled && dropTarget) send({ type: 'CMS_MOVE', blockId, target: dropTarget });
    endDrag();
  };
  const drop = () => finish(false);
  const cancel = () => finish(true);
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', drop);
  grip.addEventListener('pointercancel', cancel);
}

/* ---------- Mensajes del panel ---------- */

window.addEventListener('message', (event: MessageEvent<PreviewMessage>) => {
  if (event.origin !== location.origin || event.source !== window.parent) return;
  const message = event.data;
  switch (message?.type) {
    case 'CMS_STATE': {
      const isFirst = state === null;
      state = message.state;
      for (const [name, value] of Object.entries(state.cssVars)) {
        document.documentElement.style.setProperty(name, value);
      }
      if (isFirst) afterDomChange();
      if (!state.rendered) applyFields();
      else scheduleRefresh();
      break;
    }
    case 'CMS_HTML':
      applyHtml(message.html);
      break;
    case 'CMS_SELECT':
      if (message.scope !== selectedScope || message.scroll) {
        if (editing?.binding.scope !== message.scope) stopEditing();
        select(message.scope, message.field ?? null, message.scroll);
      }
      break;
    case 'CMS_DRAG':
      trackDrag(message.x, message.y, message.blockType, null);
      send({ type: 'CMS_DROP_TARGET', target: dropTarget });
      break;
    case 'CMS_DRAG_END':
      endDrag();
      break;
  }
});

window.addEventListener('scroll', scheduleRefresh, { capture: true, passive: true });
window.addEventListener('resize', scheduleRefresh);
new ResizeObserver(scheduleRefresh).observe(document.body);

// La barra de desarrollo de Astro estorba al editar.
const devToolbarStyle = document.createElement('style');
devToolbarStyle.textContent = 'astro-dev-toolbar{display:none!important}';
document.head.append(devToolbarStyle);

const ready = () => send({ type: 'CMS_READY', pathname: location.pathname });
if (document.readyState === 'complete') ready();
else window.addEventListener('load', ready);
