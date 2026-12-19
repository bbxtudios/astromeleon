/** Capa visual del editor sobre la página. Vive en un shadow DOM: no hereda ni altera estilos. */

const ICONS = {
  grip: '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
  parent: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v5"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  duplicate:
    '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1"/>',
  hide: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.4.8-1.2 2-2.5 3.2M6.6 7.6C4.5 9 3.1 10.9 2.5 12c1 1.8 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1"/>',
  delete: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
} as const;

export type ToolbarAction = 'parent' | 'up' | 'down' | 'duplicate' | 'hide' | 'delete';

const TOOLBAR: Array<[ToolbarAction, string]> = [
  ['parent', 'Seleccionar el bloque que lo contiene'],
  ['up', 'Subir'],
  ['down', 'Bajar'],
  ['duplicate', 'Duplicar'],
  ['hide', 'Ocultar en la web'],
  ['delete', 'Eliminar'],
];

const CSS_TEXT = `
:host{all:initial;position:fixed;inset:0;z-index:2147483600;pointer-events:none;
  font:500 12px/1 system-ui,-apple-system,"Segoe UI",sans-serif;--accent:#3858e9}
[hidden]{display:none!important}
.box{position:absolute;box-sizing:border-box;border-radius:2px}
.hover{box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--accent) 65%,transparent)}
.hover.field{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 70%,transparent);border-radius:3px}
.selected{box-shadow:inset 0 0 0 2px var(--accent)}
.tag{position:absolute;left:0;top:0;padding:5px 8px;background:var(--accent);color:#fff;white-space:nowrap;border-radius:2px 0 4px 0}
.bar{position:absolute;display:flex;align-items:stretch;height:36px;background:#1e1e1e;color:#fff;border-radius:6px;
  box-shadow:0 4px 18px rgb(0 0 0/.35);pointer-events:auto;overflow:hidden}
.bar span{display:flex;align-items:center;padding:0 12px 0 4px;white-space:nowrap;border-right:1px solid #3a3a3a}
button{all:unset;box-sizing:border-box;display:grid;place-items:center;width:32px;cursor:pointer;color:inherit}
button:hover{background:#3a3a3a}
button:focus-visible{outline:2px solid #fff;outline-offset:-3px}
button.grip{width:26px;cursor:grab;touch-action:none}
svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.grip svg{fill:currentColor;stroke:none}
.plus{position:absolute;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:var(--accent);color:#fff;
  pointer-events:auto;box-shadow:0 2px 8px rgb(0 0 0/.3);transition:transform .12s}
.plus:hover{background:var(--accent);transform:scale(1.14)}
.line{position:absolute;background:var(--accent);border-radius:3px;box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 25%,transparent)}
.ghost{position:absolute;padding:8px 12px;border-radius:6px;background:var(--accent);color:#fff;transform:translate(12px,12px)}
@media (prefers-reduced-motion:reduce){.plus{transition:none}}
`;

const icon = (name: keyof typeof ICONS) => `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`;

export interface OverlayEvents {
  action(action: ToolbarAction): void;
  insert(edge: 'before' | 'after'): void;
  dragStart(event: PointerEvent): void;
}

export interface SelectionView {
  rect: DOMRect;
  label: string;
  actions: ReadonlySet<ToolbarAction> | null;
  draggable: boolean;
}

export class Overlay {
  readonly host: HTMLElement;
  private readonly hover: HTMLElement;
  private readonly tag: HTMLElement;
  private readonly selected: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly barLabel: HTMLElement;
  private readonly plusBefore: HTMLElement;
  private readonly plusAfter: HTMLElement;
  private readonly line: HTMLElement;
  private readonly ghost: HTMLElement;

  constructor(events: OverlayEvents) {
    this.host = document.createElement('astromeleon-overlay');
    this.host.setAttribute('data-cms-ui', '');
    const shadow = this.host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${CSS_TEXT}</style>
      <div class="box hover" hidden><div class="tag"></div></div>
      <div class="box selected" hidden></div>
      <button class="plus" data-edge="before" aria-label="Añadir un bloque encima" hidden>${icon('plus')}</button>
      <button class="plus" data-edge="after" aria-label="Añadir un bloque debajo" hidden>${icon('plus')}</button>
      <div class="bar" role="toolbar" aria-label="Bloque" hidden>
        <button class="grip" aria-label="Arrastrar" title="Arrastrar">${icon('grip')}</button><span></span>
        ${TOOLBAR.map(([action, label]) => `<button data-action="${action}" aria-label="${label}" title="${label}">${icon(action)}</button>`).join('')}
      </div>
      <div class="line" hidden></div><div class="ghost" hidden></div>`;
    const find = (selector: string) => shadow.querySelector(selector) as HTMLElement;
    this.hover = find('.hover');
    this.tag = find('.tag');
    this.selected = find('.selected');
    this.bar = find('.bar');
    this.barLabel = find('.bar span');
    this.plusBefore = find('[data-edge=before]');
    this.plusAfter = find('[data-edge=after]');
    this.line = find('.line');
    this.ghost = find('.ghost');

    // Que pulsar la barra no quite el foco del texto que se está escribiendo.
    this.bar.addEventListener('mousedown', (event) => event.preventDefault());
    this.bar.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLElement>('[data-action]');
      if (button) events.action(button.dataset.action as ToolbarAction);
    });
    find('.grip').addEventListener('pointerdown', (event) => events.dragStart(event as PointerEvent));
    this.plusBefore.addEventListener('click', () => events.insert('before'));
    this.plusAfter.addEventListener('click', () => events.insert('after'));
    document.documentElement.append(this.host);
  }

  owns(event: Event): boolean {
    return event.composedPath().includes(this.host);
  }

  setAccent(color: string | undefined): void {
    if (color) this.host.style.setProperty('--accent', color);
  }

  private place(element: HTMLElement, rect: DOMRect): void {
    Object.assign(element.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
  }

  showHover(view: { rect: DOMRect; label: string; isField: boolean } | null): void {
    this.hover.hidden = !view;
    if (!view) return;
    this.place(this.hover, view.rect);
    this.hover.classList.toggle('field', view.isField);
    this.tag.textContent = view.label;
    this.tag.hidden = view.label === '';
    // Los elementos pequeños llevan la etiqueta por encima para no taparse.
    this.tag.style.top = view.isField && view.rect.top > 26 ? '-24px' : '0';
  }

  showSelection(view: SelectionView | null): void {
    this.selected.hidden = !view;
    this.bar.hidden = !view?.actions;
    if (!view) return;
    this.place(this.selected, view.rect);
    if (!view.actions) return;
    this.barLabel.textContent = view.label;
    for (const button of this.bar.querySelectorAll<HTMLElement>('[data-action]')) {
      button.hidden = !view.actions.has(button.dataset.action as ToolbarAction);
    }
    (this.bar.firstElementChild as HTMLElement).hidden = !view.draggable;
    this.barLabel.style.paddingLeft = view.draggable ? '4px' : '12px';
    const width = this.bar.offsetWidth;
    const above = view.rect.top - 44;
    this.bar.style.left = `${Math.max(8, Math.min(view.rect.left, innerWidth - width - 8))}px`;
    this.bar.style.top = `${above >= 8 ? above : Math.max(8, Math.min(view.rect.top + 8, innerHeight - 44))}px`;
  }

  showInsert(rect: DOMRect | null): void {
    for (const [button, y] of [
      [this.plusBefore, rect?.top ?? 0],
      [this.plusAfter, rect?.bottom ?? 0],
    ] as const) {
      button.hidden = !rect || y < 0 || y > innerHeight;
      if (!rect) continue;
      button.style.left = `${rect.left + rect.width / 2}px`;
      button.style.top = `${Math.max(16, Math.min(y, innerHeight - 16))}px`;
    }
  }

  showDrop(line: { x: number; y: number; width: number; height: number } | null): void {
    this.line.hidden = !line;
    if (line) this.place(this.line, new DOMRect(line.x, line.y, line.width, line.height));
  }

  showGhost(label: string | null, x = 0, y = 0): void {
    this.ghost.hidden = label === null;
    if (label === null) return;
    this.ghost.textContent = label;
    this.ghost.style.left = `${x}px`;
    this.ghost.style.top = `${y}px`;
  }
}
