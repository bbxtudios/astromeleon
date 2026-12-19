import { defineWidget } from 'astromeleon/admin';
import {
  CIRCUITS,
  SHAPES,
  WALL,
  holdTransform,
  type Circuit,
  type Hold,
  type HoldShape,
} from '../../lib/wall';

/**
 * Editor de la pared: se elige una presa y se coloca donde va. Debajo se ven, apagados, los demás
 * bloques del mismo sector para no montar uno encima de otro.
 */
const svg = <K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number> = {},
  ...children: Node[]
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  node.append(...children);
  return node;
};

function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = 'ap-button';
  node.textContent = label;
  node.addEventListener('click', onClick);
  return node;
}

const circuitOf = (data: Record<string, unknown>) =>
  CIRCUITS[data.circuit as Circuit] ?? CIRCUITS.amarillo;

const drawHold = (hold: Hold, colors: { fill: string; shade: string }) =>
  svg(
    'g',
    { transform: holdTransform(hold) },
    svg('path', { d: SHAPES[hold.shape].outline, fill: colors.fill }),
    svg('path', {
      d: SHAPES[hold.shape].edge,
      fill: 'none',
      stroke: colors.shade,
      'stroke-width': 4,
      'stroke-linecap': 'round',
    })
  );

export default defineWidget<Hold[]>({
  mount(element, { value, data, onChange, api }) {
    let holds = [...(value ?? [])];
    let context = data;
    let shape: HoldShape = 'jug';
    let selected: number | null = null;
    let neighbours: Array<{ holds: Hold[]; circuit: Circuit; sector: unknown; name: unknown }> = [];

    const board = svg('svg', {
      class: 'pared-board',
      viewBox: `0 0 ${WALL.width} ${WALL.height}`,
      role: 'application',
      'aria-label': 'Pared. Pulsa para colocar una presa.',
    });
    const others = svg('g', { opacity: 0.28, 'pointer-events': 'none' });
    const layer = svg('g');
    board.append(others, layer);

    const shapes = document.createElement('div');
    shapes.className = 'pared-tools';
    shapes.setAttribute('role', 'group');
    shapes.setAttribute('aria-label', 'Tipo de presa');
    const shapeButtons = (Object.keys(SHAPES) as HoldShape[]).map((id) => {
      const node = button('', () => {
        shape = id;
        if (selected !== null) update(selected, { shape: id });
        else paint();
      });
      node.append(
        svg(
          'svg',
          { viewBox: '-60 -54 120 108', 'aria-hidden': 'true' },
          svg('path', { d: SHAPES[id].outline, fill: 'currentColor' })
        ),
        SHAPES[id].label
      );
      shapes.append(node);
      return { id, node };
    });

    const actions = document.createElement('div');
    actions.className = 'pared-tools';
    const hint = document.createElement('p');
    hint.className = 'ap-hint';

    const commit = (next: Hold[]) => {
      holds = next;
      onChange(next);
      paint();
    };
    const update = (index: number, patch: Partial<Hold>) =>
      commit(holds.map((hold, position) => (position === index ? { ...hold, ...patch } : hold)));
    const remove = (index: number) => {
      selected = null;
      commit(holds.filter((_, position) => position !== index));
    };
    /** Solo hay una salida y un TOP: al marcar otra, la anterior lo pierde. */
    const setRole = (index: number, role: 'start' | 'top') =>
      commit(
        holds.map((hold, position) => {
          const { role: current, ...rest } = hold;
          if (position === index) return current === role ? rest : { ...rest, role };
          return current === role ? rest : hold;
        })
      );

    function paint(): void {
      const colors = circuitOf(context);
      others.replaceChildren(
        ...neighbours
          .filter((other) => other.sector === context.sector && other.name !== context.name)
          .flatMap((other) =>
            other.holds.map((hold) => drawHold(hold, CIRCUITS[other.circuit] ?? CIRCUITS.amarillo))
          )
      );
      layer.replaceChildren(
        ...holds.map((hold, index) => {
          const node = drawHold(hold, colors);
          node.dataset.index = String(index);
          node.setAttribute('tabindex', '0');
          node.setAttribute('role', 'button');
          node.setAttribute('aria-label', `${SHAPES[hold.shape].label} ${index + 1}`);
          if (index === selected) node.dataset.selected = '';
          node.append(svg('circle', { r: 68, class: 'ring' }));
          if (hold.role) {
            const label = svg('text', {
              y: hold.role === 'top' ? -58 : 78,
              'text-anchor': 'middle',
              'font-size': 26,
              'font-weight': 700,
              fill: '#fff',
              transform: `rotate(${-hold.turn})`,
            });
            label.textContent = hold.role === 'top' ? 'TOP' : 'Salida';
            node.append(label);
          }
          return node;
        })
      );

      const current = selected === null ? undefined : holds[selected];
      for (const { id, node } of shapeButtons) {
        node.setAttribute('aria-pressed', String(id === (current?.shape ?? shape)));
      }
      if (current && selected !== null) {
        const index = selected;
        const start = button('Salida', () => setRole(index, 'start'));
        const top = button('TOP', () => setRole(index, 'top'));
        start.setAttribute('aria-pressed', String(current.role === 'start'));
        top.setAttribute('aria-pressed', String(current.role === 'top'));
        actions.replaceChildren(
          button('Girar', () => update(index, { turn: (current.turn + 30) % 360 })),
          start,
          top,
          button('Quitar', () => remove(index))
        );
        hint.textContent = 'Arrástrala para moverla, o usa las flechas del teclado.';
      } else {
        actions.replaceChildren();
        hint.textContent =
          holds.length === 0
            ? 'Elige una presa y pulsa en la pared para colocarla.'
            : `${holds.length} presas. Pulsa una para girarla, marcarla o quitarla.`;
      }
    }

    const pointAt = (event: PointerEvent) => {
      const box = board.getBoundingClientRect();
      const clamp = (amount: number, max: number) => Math.round(Math.min(max, Math.max(0, amount)));
      return {
        x: clamp(((event.clientX - box.left) / box.width) * WALL.width, WALL.width),
        y: clamp(((event.clientY - box.top) / box.height) * WALL.height, WALL.height),
      };
    };

    board.addEventListener('pointerdown', (event) => {
      const target = (event.target as Element).closest<SVGGElement>('[data-index]');
      event.preventDefault();
      if (!target) {
        if (selected !== null) {
          selected = null;
          paint();
          return;
        }
        commit([...holds, { ...pointAt(event), shape, turn: 0 }]);
        return;
      }
      const index = Number(target.dataset.index);
      selected = index;
      paint();
      const before = holds;
      const start = pointAt(event);
      const origin = holds[index];
      if (!origin) return;
      board.setPointerCapture(event.pointerId);
      const move = (moved: PointerEvent) => {
        const point = pointAt(moved);
        const next = { ...origin, x: origin.x + point.x - start.x, y: origin.y + point.y - start.y };
        holds = before.map((hold, position) => (position === index ? next : hold));
        paint();
      };
      const end = () => {
        board.removeEventListener('pointermove', move);
        board.removeEventListener('pointerup', end);
        board.removeEventListener('pointercancel', end);
        if (holds !== before) commit(holds);
      };
      board.addEventListener('pointermove', move);
      board.addEventListener('pointerup', end);
      board.addEventListener('pointercancel', end);
    });

    board.addEventListener('keydown', (event) => {
      const node = (event.target as Element).closest<SVGGElement>('[data-index]');
      if (!node) return;
      const index = Number(node.dataset.index);
      const hold = holds[index];
      if (!hold) return;
      const step = event.shiftKey ? 40 : 10;
      const moves: Record<string, Partial<Hold>> = {
        ArrowLeft: { x: hold.x - step },
        ArrowRight: { x: hold.x + step },
        ArrowUp: { y: hold.y - step },
        ArrowDown: { y: hold.y + step },
      };
      const patch = moves[event.key];
      if (patch) {
        event.preventDefault();
        selected = index;
        update(index, patch);
        layer.querySelector<SVGGElement>(`[data-index="${index}"]`)?.focus();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selected = index;
        paint();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        remove(index);
      }
    });

    const root = document.createElement('div');
    root.className = 'pared';
    root.append(shapes, board, actions, hint);
    element.append(root);
    paint();

    void api.listEntries('bloques').then((entries) => {
      neighbours = entries
        .filter((entry) => entry.data.active !== false)
        .map(({ data: entry }) => ({
          holds: entry.holds as Hold[],
          circuit: entry.circuit as Circuit,
          sector: entry.sector,
          name: entry.name,
        }));
      paint();
    });

    return {
      update(next, nextData) {
        holds = [...(next ?? [])];
        context = nextData;
        if (selected !== null && !holds[selected]) selected = null;
        paint();
      },
    };
  },
});
