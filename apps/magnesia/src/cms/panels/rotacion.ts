import { definePanel } from 'astromeleon/admin';
import { CIRCUITS, SECTORS, type Circuit, type Sector } from '../../lib/wall';

/** Días que aguanta un sector antes de que la gente se lo sepa de memoria. */
const LIMIT = 42;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
};

const daysSince = (date: string) =>
  Math.max(0, Math.floor((Date.now() - Date.parse(`${date}T00:00:00`)) / 86_400_000));

export default definePanel({
  label: 'Rotación',
  icon: 'refresh',
  description: `Cada sector se renueva antes de ${LIMIT} días.`,
  mount(element, { api }) {
    const list = el('div', 'rotacion');
    element.append(list);

    const render = async () => {
      const entries = (await api.listEntries('bloques')).filter(
        (entry) => entry.data.active !== false
      );
      const sectors = (Object.keys(SECTORS) as Sector[])
        .map((id) => {
          const items = entries.filter((entry) => entry.data.sector === id);
          const oldest = items.map((entry) => String(entry.data.date)).sort()[0];
          return { id, items, days: oldest ? daysSince(oldest) : null };
        })
        .sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity));

      list.replaceChildren(
        ...sectors.map(({ id, items, days }) => {
          const card = el('section', 'ap-card rotacion-sector');
          const isDue = days === null || days >= LIMIT;
          if (isDue) card.dataset.due = '';

          const bar = el('i');
          bar.style.width = `${Math.min(100, ((days ?? LIMIT) / LIMIT) * 100)}%`;
          const age =
            days === null
              ? 'Vacío: ya se puede montar'
              : isDue
                ? `Lleva ${days} días: toca renovarlo`
                : `Lleva ${days} días, le quedan ${LIMIT - days}`;

          const blocks = items.map((entry) => {
            const dot = el('span', 'rotacion-dot');
            dot.style.background = CIRCUITS[entry.data.circuit as Circuit]?.fill ?? 'none';
            const open = el('button', 'ap-button ap-button-quiet', dot, String(entry.data.name));
            open.type = 'button';
            open.addEventListener('click', () => api.navigate(`entry:bloques/${entry.slug}`));
            return open;
          });

          const empty = el('button', 'ap-button', 'Desmontar sector');
          empty.type = 'button';
          empty.disabled = items.length === 0;
          empty.addEventListener('click', async () => {
            empty.disabled = true;
            for (const entry of items) {
              await api.saveEntry('bloques', entry.slug, { ...entry.data, active: false }, entry.body);
            }
            api.notify(`${SECTORS[id]} queda vacío en cuanto publiques.`);
          });

          card.append(
            el('h2', '', SECTORS[id]),
            empty,
            el('div', 'rotacion-days', el('div', '', bar), el('span', '', age)),
            el('div', 'rotacion-list', ...blocks)
          );
          return card;
        })
      );
    };

    void render();
    const stop = api.onChange(() => void render());
    return { destroy: stop };
  },
});
