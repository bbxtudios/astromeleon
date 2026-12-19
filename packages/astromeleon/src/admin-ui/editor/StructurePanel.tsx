import { Copy, Eye, EyeOff, Lock, MoreHorizontal, MoveDown, MoveUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getBlockSlots } from '../../content/block-tree.js';
import type { BlockAction, BlockInstance, BlockTarget, PageData } from '../../types.js';
import { blockSummary } from '../lib/blocks.js';
import { useConfig } from '../lib/store.js';
import { Icon } from '../ui/icons.js';
import { ActionMenu, EmptyState, IconButton, cx } from '../ui/primitives.js';

interface StructureProps {
  page: PageData;
  selectedId: string | null;
  locked: boolean;
  allowedFor(target: BlockTarget): ReadonlyArray<string> | null;
  onSelect(blockId: string): void;
  onMove(blockId: string, target: BlockTarget): void;
  onAction(blockId: string, action: BlockAction): void;
  onAdd(target: BlockTarget): void;
}

/** Árbol de la página. Se reordena arrastrando o desde el menú de cada bloque. */
export function StructurePanel(props: StructureProps) {
  const { page, locked, onAdd } = props;
  const dragged = useRef<BlockInstance | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const root = { parentId: null, field: '' };

  if (page.blocks.length === 0) {
    return (
      <div className="p-4">
        <EmptyState
          title="Página vacía"
          action={
            !locked && (
              <button type="button" className="ap-button" onClick={() => onAdd({ ...root, index: 0 })}>
                <Plus size={16} aria-hidden /> Añadir bloque
              </button>
            )
          }
        >
          Añade un bloque para empezar.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="p-2">
      <BlockList {...props} blocks={page.blocks} container={root} depth={0} dragged={dragged} over={over} setOver={setOver} />
      {!locked && (
        <button
          type="button"
          className="ap-button ap-button-quiet mt-2 w-full"
          onClick={() => onAdd({ ...root, index: page.blocks.length })}
        >
          <Plus size={16} aria-hidden /> Añadir al final
        </button>
      )}
    </div>
  );
}

function BlockList({
  blocks,
  container,
  depth,
  dragged,
  over,
  setOver,
  ...props
}: StructureProps & {
  blocks: BlockInstance[];
  container: Pick<BlockTarget, 'parentId' | 'field'>;
  depth: number;
  dragged: React.RefObject<BlockInstance | null>;
  over: string | null;
  setOver(key: string | null): void;
}) {
  const { blocks: schemas } = useConfig();
  const { selectedId, locked, allowedFor, onSelect, onMove, onAction, onAdd } = props;
  const selectedRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Con llaves: en Chrome reciente devuelve una promesa y React la tomaría por la limpieza.
    selectedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  /** Zona donde soltar: la línea aparece encima o debajo de la fila. */
  const dropProps = (key: string, index: (event: React.DragEvent) => number) => ({
    onDragOver: (event: React.DragEvent) => {
      const block = dragged.current;
      if (!block) return;
      const target = { ...container, index: index(event) };
      const allowed = allowedFor(target);
      if (allowed && !allowed.includes(block._type)) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(`${key}:${target.index}`);
    },
    onDrop: (event: React.DragEvent) => {
      const block = dragged.current;
      if (!block || !over?.startsWith(`${key}:`)) return;
      event.preventDefault();
      event.stopPropagation();
      onMove(block._id, { ...container, index: index(event) });
      setOver(null);
    },
  });
  const half = (event: React.DragEvent, index: number) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY > rect.top + rect.height / 2 ? index + 1 : index;
  };

  return (
    <ul>
      {blocks.map((block, index) => {
        const schema = schemas[block._type];
        const label = schema?.label ?? block._type;
        const isSelected = block._id === selectedId;
        const isHidden = block._visible === false;
        const canMove = !locked && !block._locked;
        const slots = getBlockSlots(schema, block.data);
        return (
          <li key={block._id}>
            <div
              ref={isSelected ? selectedRow : undefined}
              draggable={canMove}
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.effectAllowed = 'move';
                dragged.current = block;
              }}
              onDragEnd={() => {
                dragged.current = null;
                setOver(null);
              }}
              {...dropProps(block._id, (event) => half(event, index))}
              style={{ paddingLeft: 8 + depth * 14 }}
              className={cx(
                'group flex items-center rounded-ap-sm border-y-2 border-transparent pr-1',
                isSelected ? 'bg-raised' : 'hover:bg-raised/60',
                over === `${block._id}:${index}` && 'border-t-accent!',
                over === `${block._id}:${index + 1}` && 'border-b-accent!'
              )}
            >
              <button
                type="button"
                aria-current={isSelected || undefined}
                onClick={() => onSelect(block._id)}
                className={cx('flex min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left', isHidden && 'opacity-50')}
              >
                <span className={isSelected ? 'text-accent' : 'text-muted'}>
                  <Icon name={schema?.icon} size={17} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] leading-tight">{label}</span>
                  <span className="ap-hint block truncate leading-tight">{blockSummary(block)}</span>
                </span>
              </button>
              {block._locked && <Lock size={14} aria-label="Fijo" className="mx-2 text-muted" />}
              {canMove && (
                <>
                  <IconButton
                    label={isHidden ? `Mostrar ${label}` : `Ocultar ${label}`}
                    className={cx('size-7!', !isHidden && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
                    onClick={() => onAction(block._id, 'hide')}
                  >
                    {isHidden ? <EyeOff size={15} /> : <Eye size={15} />}
                  </IconButton>
                  <ActionMenu
                    label={`Opciones de ${label}`}
                    trigger={<MoreHorizontal size={15} />}
                    items={[
                      { label: 'Subir', icon: <MoveUp size={15} />, disabled: index === 0, onSelect: () => onAction(block._id, 'up') },
                      { label: 'Bajar', icon: <MoveDown size={15} />, disabled: index === blocks.length - 1, onSelect: () => onAction(block._id, 'down') },
                      { label: 'Duplicar', icon: <Copy size={15} />, onSelect: () => onAction(block._id, 'duplicate') },
                      { label: 'Eliminar', icon: <Trash2 size={15} />, danger: true, onSelect: () => onAction(block._id, 'delete') },
                    ]}
                  />
                </>
              )}
            </div>
            {slots.map((slot) => {
              const inner = { parentId: block._id, field: slot.path };
              return (
                <div key={slot.path}>
                  {slots.length > 1 && (
                    <p className="ap-hint pt-1.5 pb-0.5" style={{ paddingLeft: 22 + depth * 14 }}>
                      {slot.label}
                    </p>
                  )}
                  {slot.blocks.length > 0 ? (
                    <BlockList {...props} blocks={slot.blocks} container={inner} depth={depth + 1} dragged={dragged} over={over} setOver={setOver} />
                  ) : (
                    !locked && (
                      <EmptySlot
                        indent={22 + depth * 14}
                        target={{ ...inner, index: 0 }}
                        dragged={dragged}
                        allowedFor={allowedFor}
                        onMove={onMove}
                        onAdd={onAdd}
                      />
                    )
                  )}
                </div>
              );
            })}
          </li>
        );
      })}
    </ul>
  );
}

function EmptySlot({
  indent,
  target,
  dragged,
  allowedFor,
  onMove,
  onAdd,
}: Pick<StructureProps, 'allowedFor' | 'onMove' | 'onAdd'> & {
  indent: number;
  target: BlockTarget;
  dragged: React.RefObject<BlockInstance | null>;
}) {
  const [active, setActive] = useState(false);
  return (
    <button
      type="button"
      style={{ marginLeft: indent, width: `calc(100% - ${indent}px)` }}
      className={cx(
        'my-1 flex items-center gap-2 rounded-ap-sm border border-dashed px-2.5 py-1.5 text-[12.5px] text-muted hover:border-muted hover:text-fg',
        active ? 'border-accent' : 'border-line'
      )}
      onClick={() => onAdd(target)}
      onDragOver={(event) => {
        const allowed = allowedFor(target);
        if (!dragged.current || (allowed && !allowed.includes(dragged.current._type))) return;
        event.preventDefault();
        setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(event) => {
        event.preventDefault();
        setActive(false);
        if (dragged.current) onMove(dragged.current._id, target);
      }}
    >
      <Plus size={14} aria-hidden /> Añadir dentro
    </button>
  );
}
