import { Search } from 'lucide-react';
import { useState } from 'react';
import { walkBlocks } from '../../content/block-tree.js';
import type { PageData } from '../../types.js';
import { basePath } from '../lib/api.js';
import { useConfig } from '../lib/store.js';
import { Icon } from '../ui/icons.js';
import { cx } from '../ui/primitives.js';

type BlockPresetData = Readonly<Record<string, unknown>> | undefined;
export type StartDrag = (
  event: React.PointerEvent,
  type: string,
  label: string,
  data?: BlockPresetData
) => void;

/** Catálogo de bloques de esta web, agrupado por categoría. */
export function AddPanel({
  page,
  allowed,
  onCancelTarget,
  onInsert,
  onDragStart,
}: {
  page: PageData;
  allowed: ReadonlyArray<string> | null;
  /** Presente cuando ya se ha elegido el hueco donde irá el bloque. */
  onCancelTarget?(): void;
  onInsert(type: string, data?: BlockPresetData): void;
  onDragStart: StartDrag;
}) {
  const config = useConfig();
  const [search, setSearch] = useState('');

  const counts = new Map<string, number>();
  walkBlocks(page.blocks, config.blocks, (block) =>
    counts.set(block._type, (counts.get(block._type) ?? 0) + 1)
  );
  const query = search.trim().toLowerCase();
  const groups = new Map<string, Array<{ type: string; full: boolean }>>();
  for (const [type, schema] of Object.entries(config.blocks)) {
    if (schema.hidden || (allowed && !allowed.includes(type))) continue;
    if (query && !`${schema.label} ${schema.description ?? ''}`.toLowerCase().includes(query)) continue;
    const category = schema.category ?? 'Bloques';
    const full = schema.maxPerPage !== undefined && (counts.get(type) ?? 0) >= schema.maxPerPage;
    groups.set(category, [...(groups.get(category) ?? []), { type, full }]);
  }

  return (
    <div className="flex flex-col gap-5 p-4">
      {onCancelTarget && (
        <div className="flex items-center justify-between gap-2 rounded-ap bg-raised px-3 py-2 text-[13px]">
          Elige qué añadir en ese hueco
          <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={onCancelTarget}>
            Cancelar
          </button>
        </div>
      )}
      <label className="relative">
        <Search size={15} aria-hidden className="absolute top-2.5 left-3 text-muted" />
        <input
          type="search"
          className="ap-input pl-9!"
          placeholder="Buscar bloque"
          aria-label="Buscar bloque"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {groups.size === 0 && <p className="ap-hint">Ningún bloque coincide.</p>}
      {[...groups].map(([category, items]) => (
        <section key={category} aria-label={category}>
          <h3 className="mb-2 text-[13px] font-medium text-muted">{category}</h3>
          <ul className="grid grid-cols-2 gap-2">
            {items.map(({ type, full }) => {
              const schema = config.blocks[type];
              if (!schema) return null;
              const thumbnail = schema.thumbnail?.startsWith('/')
                ? `${basePath}${schema.thumbnail}`
                : schema.thumbnail;
              const hasPresets = Boolean(schema.presets?.length);
              return (
                <li key={type} className={cx(hasPresets && 'col-span-2')}>
                  <button
                    type="button"
                    disabled={full}
                    title={full ? 'Ya está en esta página' : schema.description}
                    onPointerDown={(event) => onDragStart(event, type, schema.label)}
                    onClick={() => onInsert(type)}
                    className={cx(
                      'flex w-full cursor-grab! items-center justify-center gap-2 overflow-hidden rounded-ap border border-line bg-bg p-2.5 text-center text-[12.5px] leading-tight transition-colors select-none hover:border-accent disabled:cursor-not-allowed! disabled:opacity-40',
                      hasPresets && !thumbnail ? 'min-h-12' : 'h-full min-h-[86px] flex-col'
                    )}
                  >
                    {thumbnail ? (
                      <img src={thumbnail} alt="" draggable={false} className="h-16 w-full rounded-ap-sm object-cover" />
                    ) : (
                      <Icon name={schema.icon} size={22} />
                    )}
                    {schema.label}
                  </button>
                  {schema.presets && schema.presets.length > 0 && !full && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {schema.presets.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          title={preset.description}
                          onPointerDown={(event) => onDragStart(event, type, preset.label, preset.data)}
                          onClick={() => onInsert(type, preset.data)}
                          className="rounded-ap-sm border border-line px-2.5 py-1.5 text-[12.5px] text-muted select-none hover:border-accent hover:text-fg"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
