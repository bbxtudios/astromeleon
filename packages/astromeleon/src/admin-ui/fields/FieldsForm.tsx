import {
  ChevronRight, Copy, GripVertical, ImagePlus, MoreHorizontal, MoveDown, MoveUp, Plus, Trash2, X,
} from 'lucide-react';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { WidgetInstance } from '../../admin-sdk.js';
import { buildDefaultFieldsRecord } from '../../config.js';
import type {
  BlockInstance, BlocksField, CustomField, FieldSchema, GalleryImage, LinkValue, ListField,
} from '../../types.js';
import { blockSummary } from '../lib/blocks.js';
import { adminApi, widgets } from '../lib/extensions.js';
import { uploadFile } from '../lib/media.js';
import { notify, useConfig } from '../lib/store.js';
import { Icon } from '../ui/icons.js';
import { ActionMenu, IconButton, Switch, cx, useAsync } from '../ui/primitives.js';
import { MediaThumb, openMediaPicker } from './MediaDialog.js';
import { RichText } from './RichText.js';

type Data = Record<string, unknown>;

/** Lo que el formulario necesita del editor que lo contiene. */
interface FormContext {
  /** Campo señalado desde la página; `nonce` permite volver a señalar el mismo. */
  focus: { path: string; nonce: number } | null;
  selectBlock?(id: string): void;
  addBlock?(field: string): void;
}
export const FieldsFormContext = createContext<FormContext>({ focus: null });

interface FieldProps<TField extends FieldSchema, TValue> {
  field: TField;
  value: TValue;
  path: string;
  id: string;
  data: Data;
  onChange(value: unknown): void;
}

function isVisible(field: FieldSchema, data: Data): boolean {
  const { showIf } = field;
  if (!showIf) return true;
  const value = data[showIf.field];
  if (showIf.notEmpty) {
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== '' && value !== false;
  }
  return Array.isArray(showIf.equals)
    ? showIf.equals.includes(value as string)
    : value === showIf.equals;
}

export function FieldsForm({
  fields,
  data,
  onChange,
  basePath = '',
  tab,
}: {
  fields: Record<string, FieldSchema>;
  data: Data;
  onChange(key: string, value: unknown, path: string): void;
  basePath?: string;
  tab?: FieldSchema['tab'];
}) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-5">
      {Object.entries(fields)
        .filter(([, field]) => (tab === undefined || (field.tab ?? 'content') === tab) && isVisible(field, data))
        .map(([key, field]) => (
          <Field
            key={key}
            field={field}
            value={data[key]}
            data={data}
            path={basePath ? `${basePath}.${key}` : key}
            onChange={(value) => onChange(key, value, basePath ? `${basePath}.${key}` : key)}
          />
        ))}
    </div>
  );
}

function Field({ field, value, path, data, onChange }: Omit<FieldProps<FieldSchema, unknown>, 'id'>) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const { focus } = useContext(FieldsFormContext);
  const isTarget = focus?.path === path || focus?.path.replace(/\.(label|url|\d+\.src)$/, '') === path;

  useEffect(() => {
    if (!isTarget || !ref.current) return;
    ref.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    ref.current.animate(
      [{ backgroundColor: 'color-mix(in srgb, var(--ap-accent) 22%, transparent)' }, { backgroundColor: 'transparent' }],
      { duration: 1100, easing: 'ease-out' }
    );
  }, [isTarget, focus?.nonce]);

  const props = { field, value, path, data, id, onChange } as FieldProps<never, never>;
  const isInline = field.type === 'boolean';
  const isFieldset = ['group', 'list', 'blocks', 'gallery', 'custom', 'link', 'tags'].includes(field.type);
  const maxLength = 'maxLength' in field ? field.maxLength : undefined;
  const length = typeof value === 'string' ? value.length : 0;

  return (
    <div
      ref={ref}
      data-field-path={path}
      role={isFieldset ? 'group' : undefined}
      aria-labelledby={isFieldset ? `${id}-label` : undefined}
      className={cx(
        '-m-1.5 min-w-0 rounded-ap p-1.5',
        field.width === 'half' ? 'col-span-1 max-[360px]:col-span-2' : 'col-span-2',
        isInline ? 'flex items-center justify-between gap-4' : 'flex flex-col gap-1.5'
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        {isFieldset ? (
          <span id={`${id}-label`} className="ap-label">{field.label}</span>
        ) : (
          <label htmlFor={id} className="ap-label">{field.label}</label>
        )}
        {maxLength !== undefined && length > maxLength * 0.7 && (
          <span className={cx('text-[12px] tabular-nums', length > maxLength ? 'text-danger' : 'text-muted')}>
            {length}/{maxLength}
          </span>
        )}
      </div>
      <FieldControl {...props} />
      {field.description && <p className={cx('ap-hint', isInline && 'basis-full')}>{field.description}</p>}
    </div>
  );
}

function FieldControl(props: FieldProps<never, never>): ReactNode {
  const { id, onChange } = props;
  const field = props.field as FieldSchema;
  const value = props.value as unknown;
  const text = typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value);

  switch (field.type) {
    case 'text':
      return (
        <input
          id={id}
          className="ap-input"
          value={text}
          placeholder={field.placeholder}
          aria-invalid={field.maxLength !== undefined && text.length > field.maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case 'textarea':
      return (
        <textarea
          id={id}
          className="ap-input"
          value={text}
          placeholder={field.placeholder}
          aria-invalid={field.maxLength !== undefined && text.length > field.maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case 'richtext':
      return <RichText format="html" value={text} label={field.label} placeholder={field.placeholder} onChange={onChange} />;
    case 'number': {
      const number = typeof value === 'number' ? value : (field.min ?? 0);
      const limits = { min: field.min, max: field.max, step: field.step ?? 1 };
      return (
        <div className="flex items-center gap-3">
          {field.display === 'slider' && (
            <input
              type="range"
              aria-label={field.label}
              className="min-w-0 flex-1 accent-(--ap-accent)"
              {...limits}
              value={number}
              onChange={(event) => onChange(event.target.valueAsNumber)}
            />
          )}
          <span className={cx('relative', field.display === 'slider' ? 'w-24' : 'w-full')}>
            <input
              id={id}
              type="number"
              className={cx('ap-input tabular-nums', field.unit && 'pr-9!')}
              {...limits}
              value={number}
              onChange={(event) => {
                if (!Number.isNaN(event.target.valueAsNumber)) onChange(event.target.valueAsNumber);
              }}
            />
            {field.unit && <span className="ap-hint pointer-events-none absolute top-2 right-2.5">{field.unit}</span>}
          </span>
        </div>
      );
    }
    case 'boolean':
      return <Switch id={id} checked={Boolean(value)} onChange={onChange} />;
    case 'color':
      return <ColorInput id={id} value={text} onChange={onChange} />;
    case 'select':
      return field.display === 'buttons' ? (
        <div role="radiogroup" aria-label={field.label} className="flex flex-wrap gap-1 rounded-ap bg-bg p-1">
          {field.options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={option.value === value}
              onClick={() => onChange(option.value)}
              className={cx(
                'min-h-8 flex-1 rounded-ap-sm px-2.5 text-[13px]',
                option.value === value ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg'
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : (
        <select id={id} className="ap-input" value={text} onChange={(event) => onChange(event.target.value)}>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      );
    case 'image':
      return <ImageInput id={id} value={text} onChange={onChange} />;
    case 'gallery':
      return <GalleryInput value={(value as GalleryImage[] | undefined) ?? []} onChange={onChange} />;
    case 'link':
      return <LinkInput value={(value as LinkValue | undefined) ?? { label: '', url: '' }} onChange={onChange} />;
    case 'date':
      return <input id={id} type="date" className="ap-input" value={text.slice(0, 10)} onChange={(event) => onChange(event.target.value)} />;
    case 'icon':
      return field.options?.length ? (
        <div role="radiogroup" aria-label={field.label} className="flex flex-wrap gap-1 rounded-ap border border-line bg-bg p-1.5">
          {field.options.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={option === value}
              aria-label={option}
              title={option}
              onClick={() => onChange(option)}
              className={cx('grid size-9 place-items-center rounded-ap-sm hover:bg-raised', option === value && 'bg-raised outline-2 outline-accent')}
            >
              <Icon name={option} />
            </button>
          ))}
        </div>
      ) : (
        <input id={id} className="ap-input" value={text} onChange={(event) => onChange(event.target.value)} />
      );
    case 'tags':
      return <TagsInput value={(value as string[] | undefined) ?? []} suggestions={field.suggestions} label={field.label} onChange={onChange} />;
    case 'reference':
      return <ReferenceInput id={id} collection={field.collection} value={text} onChange={onChange} />;
    case 'group':
      return (
        <div className="rounded-ap border border-line p-3">
          <FieldsForm
            fields={field.fields}
            data={(value as Data | undefined) ?? {}}
            basePath={props.path}
            onChange={(key, next) => onChange({ ...(value as Data | undefined), [key]: next })}
          />
        </div>
      );
    case 'list':
      return <ListInput field={field} value={(value as Data[] | undefined) ?? []} path={props.path} onChange={onChange} />;
    case 'blocks':
      return <NestedBlocks field={field} value={(value as BlockInstance[] | undefined) ?? []} path={props.path} />;
    case 'custom':
      return <WidgetHost key={field.widget} field={field} value={value} data={props.data} onChange={onChange} />;
  }
}

const HEX = /^#[0-9a-f]{6}$/i;

export function ColorInput({ id, value, onChange }: { id?: string; value: string; onChange(value: string): void }) {
  const palette = useConfig().admin?.palette ?? [];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label className="relative size-9 flex-none overflow-hidden rounded-ap border border-line" style={{ background: value || 'transparent' }}>
          <input
            type="color"
            aria-label="Elegir color"
            className="absolute -inset-2 size-14 cursor-pointer opacity-0"
            value={HEX.test(value) ? value : '#888888'}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
        <input id={id} className="ap-input font-mono text-[13px]!" spellCheck={false} value={value} onChange={(event) => onChange(event.target.value)} />
      </div>
      {palette.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {palette.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Usar ${color}`}
              aria-pressed={color === value}
              title={color}
              onClick={() => onChange(color)}
              className="size-6 rounded-full border border-line aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-accent"
              style={{ background: color }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ImageInput({ id, value, onChange }: { id?: string; value: string; onChange(value: string): void }) {
  const pick = async () => {
    const url = await openMediaPicker();
    if (url) onChange(url);
  };
  return (
    <div
      className="flex flex-col gap-2"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        const file = event.dataTransfer.files[0];
        if (!file) return;
        event.preventDefault();
        uploadFile(file).then(onChange, (err: Error) => notify(err.message, 'error'));
      }}
    >
      <button
        type="button"
        onClick={() => void pick()}
        aria-label={value ? 'Cambiar imagen' : 'Elegir imagen'}
        className={cx('group relative h-36 overflow-hidden rounded-ap border', value ? 'ap-checker border-line' : 'border-dashed border-line hover:border-muted')}
      >
        {value ? (
          <>
            <MediaThumb url={value} className="size-full object-contain" />
            <span className="absolute inset-x-0 bottom-0 bg-black/70 py-1.5 text-[13px] text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
              Cambiar
            </span>
          </>
        ) : (
          <span className="flex flex-col items-center gap-2 text-[13px] text-muted">
            <ImagePlus size={20} aria-hidden /> Elegir o arrastrar una imagen
          </span>
        )}
      </button>
      <div className="flex gap-1">
        <input id={id} className="ap-input text-[13px]!" placeholder="/uploads/… o https://…" value={value} onChange={(event) => onChange(event.target.value)} />
        {value && (
          <IconButton label="Quitar imagen" onClick={() => onChange('')}>
            <Trash2 size={16} />
          </IconButton>
        )}
      </div>
    </div>
  );
}

const swap = <T,>(list: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
};

function GalleryInput({ value, onChange }: { value: GalleryImage[]; onChange(value: unknown): void }) {
  const update = (index: number, patch: Partial<GalleryImage>) =>
    onChange(value.map((image, i) => (i === index ? { ...image, ...patch } : image)));
  return (
    <div className="flex flex-col gap-2">
      {value.map((image, index) => (
        <div key={`${image.src}-${index}`} className="flex items-center gap-2">
          <MediaThumb url={image.src} className="ap-checker size-14 flex-none rounded-ap-sm object-cover" />
          <input
            className="ap-input text-[13px]!"
            aria-label={`Descripción de la imagen ${index + 1}`}
            placeholder="Describe la imagen"
            value={image.alt ?? ''}
            onChange={(event) => update(index, { alt: event.target.value })}
          />
          <ActionMenu
            label={`Opciones de la imagen ${index + 1}`}
            trigger={<MoreHorizontal size={16} />}
            items={[
              { label: 'Subir', icon: <MoveUp size={15} />, disabled: index === 0, onSelect: () => onChange(swap(value, index, index - 1)) },
              { label: 'Bajar', icon: <MoveDown size={15} />, disabled: index === value.length - 1, onSelect: () => onChange(swap(value, index, index + 1)) },
              { label: 'Quitar', icon: <Trash2 size={15} />, danger: true, onSelect: () => onChange(value.filter((_, i) => i !== index)) },
            ]}
          />
        </div>
      ))}
      <button
        type="button"
        className="ap-button"
        onClick={async () => {
          const src = await openMediaPicker();
          if (src) onChange([...value, { src, alt: '' }]);
        }}
      >
        <Plus size={16} aria-hidden /> Añadir imagen
      </button>
    </div>
  );
}

function LinkInput({ value, onChange }: { value: LinkValue; onChange(value: unknown): void }) {
  const id = useId();
  const { pages } = useConfig();
  return (
    <div className="flex flex-col gap-2 rounded-ap border border-line p-3">
      <input className="ap-input" aria-label="Texto" placeholder="Texto" value={value.label} onChange={(event) => onChange({ ...value, label: event.target.value })} />
      <input className="ap-input" aria-label="Destino" placeholder="/contacto o https://…" list={id} value={value.url} onChange={(event) => onChange({ ...value, url: event.target.value })} />
      <datalist id={id}>
        {Object.values(pages).map((page) => (
          <option key={page.previewPath} value={page.previewPath}>{page.label}</option>
        ))}
      </datalist>
      <label className="flex items-center justify-between gap-3 text-[13px] text-muted">
        Abrir en otra pestaña
        <Switch label="Abrir en otra pestaña" checked={Boolean(value.newTab)} onChange={(newTab) => onChange({ ...value, newTab })} />
      </label>
    </div>
  );
}

function TagsInput({ value, suggestions = [], label, onChange }: { value: string[]; suggestions?: ReadonlyArray<string>; label: string; onChange(value: unknown): void }) {
  const id = useId();
  const [text, setText] = useState('');
  const add = (tag: string) => {
    const clean = tag.trim();
    if (clean && !value.includes(clean)) onChange([...value, clean]);
    setText('');
  };
  return (
    <div className="ap-input flex flex-wrap gap-1.5 p-1.5!">
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-ap-sm bg-raised py-0.5 pr-1 pl-2 text-[13px]">
          {tag}
          <button type="button" aria-label={`Quitar ${tag}`} className="text-muted hover:text-fg" onClick={() => onChange(value.filter((item) => item !== tag))}>
            <X size={13} />
          </button>
        </span>
      ))}
      <input
        aria-label={`Añadir a ${label}`}
        list={id}
        className="min-w-24 flex-1 bg-transparent px-1.5 outline-none"
        placeholder={value.length ? '' : 'Escribe y pulsa Intro'}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => add(text)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            add(text);
          } else if (event.key === 'Backspace' && text === '') {
            onChange(value.slice(0, -1));
          }
        }}
      />
      <datalist id={id}>
        {suggestions.filter((tag) => !value.includes(tag)).map((tag) => <option key={tag} value={tag} />)}
      </datalist>
    </div>
  );
}

function ReferenceInput({ id, collection, value, onChange }: { id: string; collection: string; value: string; onChange(value: string): void }) {
  const schema = useConfig().collections[collection];
  const { data } = useAsync(() => adminApi.listEntries(collection), [collection]);
  const entries = data ?? [];
  return (
    <select id={id} className="ap-input" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Sin elegir</option>
      {value && !entries.some((entry) => entry.slug === value) && <option value={value}>{value}</option>}
      {entries.map((entry) => (
        <option key={entry.slug} value={entry.slug}>
          {String(entry.data[schema?.slugField ?? 'title'] ?? '') || entry.slug}
        </option>
      ))}
    </select>
  );
}

function itemLabel(field: ListField, item: Data, index: number): string {
  const key = field.itemLabelField ?? Object.keys(field.fields).find((name) => field.fields[name]?.type === 'text');
  const value = key ? item[key] : undefined;
  // Una lista de huecos (columnas, pestañas) se nombra por el hueco.
  const slot = Object.values(field.fields).find((nested) => nested.type === 'blocks');
  return (typeof value === 'string' && value.trim()) || `${slot?.label ?? 'Elemento'} ${index + 1}`;
}

function ListInput({ field, value, path, onChange }: { field: ListField; value: Data[]; path: string; onChange(value: unknown): void }) {
  const { focus } = useContext(FieldsFormContext);
  const [open, setOpen] = useState<number | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  useEffect(() => {
    if (!focus?.path.startsWith(`${path}.`)) return;
    const index = Number(focus.path.slice(path.length + 1).split('.')[0]);
    if (!Number.isNaN(index)) setOpen(index);
  }, [focus, path]);

  const move = (from: number, to: number) => {
    onChange(swap(value, from, to));
    if (open === from) setOpen(to);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {value.map((item, index) => {
        const label = itemLabel(field, item, index);
        const isOpen = open === index;
        return (
          <div
            key={index}
            className={cx('rounded-ap border bg-surface', over === index && dragged !== index ? 'border-accent' : 'border-line', dragged === index && 'opacity-50')}
            onDragOver={(event) => {
              if (dragged === null) return;
              event.preventDefault();
              event.stopPropagation();
              setOver(index);
            }}
            onDrop={(event) => {
              if (dragged === null) return;
              event.preventDefault();
              event.stopPropagation();
              move(dragged, index);
              setDragged(null);
              setOver(null);
            }}
          >
            <div className="flex items-center pr-1">
              <span
                draggable
                aria-hidden
                className="grid w-7 cursor-grab place-items-center self-stretch text-muted"
                onDragStart={(event) => {
                  event.stopPropagation();
                  event.dataTransfer.effectAllowed = 'move';
                  setDragged(index);
                }}
                onDragEnd={() => {
                  setDragged(null);
                  setOver(null);
                }}
              >
                <GripVertical size={15} />
              </span>
              <button type="button" aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-1.5 py-2 text-left text-[13.5px]" onClick={() => setOpen(isOpen ? null : index)}>
                <ChevronRight size={15} aria-hidden className={cx('flex-none text-muted transition-transform', isOpen && 'rotate-90')} />
                <span className="truncate">{label}</span>
              </button>
              <ActionMenu
                label={`Opciones de ${label}`}
                trigger={<MoreHorizontal size={16} />}
                items={[
                  { label: 'Subir', icon: <MoveUp size={15} />, disabled: index === 0, onSelect: () => move(index, index - 1) },
                  { label: 'Bajar', icon: <MoveDown size={15} />, disabled: index === value.length - 1, onSelect: () => move(index, index + 1) },
                  { label: 'Duplicar', icon: <Copy size={15} />, onSelect: () => onChange([...value.slice(0, index + 1), structuredClone(item), ...value.slice(index + 1)]) },
                  { label: 'Eliminar', icon: <Trash2 size={15} />, danger: true, onSelect: () => { onChange(value.filter((_, i) => i !== index)); setOpen(null); } },
                ]}
              />
            </div>
            {isOpen && (
              <div className="border-t border-line p-3">
                <FieldsForm
                  fields={field.fields}
                  data={item}
                  basePath={`${path}.${index}`}
                  onChange={(key, next) => onChange(value.map((entry, i) => (i === index ? { ...entry, [key]: next } : entry)))}
                />
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="ap-button"
        onClick={() => {
          onChange([...value, buildDefaultFieldsRecord(field.fields)]);
          setOpen(value.length);
        }}
      >
        <Plus size={16} aria-hidden /> Añadir
      </button>
    </div>
  );
}

function NestedBlocks({ field, value, path }: { field: BlocksField; value: BlockInstance[]; path: string }) {
  const { blocks } = useConfig();
  const { selectBlock, addBlock } = useContext(FieldsFormContext);
  return (
    <div className="flex flex-col gap-1">
      {value.map((block) => (
        <button key={block._id} type="button" className="flex items-center gap-2.5 rounded-ap border border-line px-3 py-2 text-left text-[13.5px] hover:border-muted" onClick={() => selectBlock?.(block._id)}>
          <Icon name={blocks[block._type]?.icon} size={16} />
          <span className="flex-none">{blocks[block._type]?.label ?? block._type}</span>
          <span className="truncate text-muted">{blockSummary(block)}</span>
        </button>
      ))}
      {addBlock && (field.max === undefined || value.length < field.max) && (
        <button type="button" className="ap-button" onClick={() => addBlock(path)}>
          <Plus size={16} aria-hidden /> Añadir bloque
        </button>
      )}
    </div>
  );
}

/** Monta el editor propio de la web. Sirve cualquier framework: solo recibe un elemento. */
function WidgetHost({ field, value, data, onChange }: { field: CustomField; value: unknown; data: Data; onChange(value: unknown): void }) {
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<WidgetInstance | null>(null);
  const emitted = useRef<unknown>(value);
  const latest = useRef({ onChange, value, data });
  latest.current = { onChange, value, data };
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const definition = widgets[field.widget];

  useEffect(() => {
    const host = element.current;
    if (!host || !definition) return;
    try {
      instance.current =
        definition.mount(host, {
          value: latest.current.value,
          data: latest.current.data,
          options: { ...field.options },
          api: adminApi,
          onChange: (next) => {
            emitted.current = next;
            latest.current.onChange(next);
          },
        }) ?? null;
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
    return () => {
      instance.current?.destroy?.();
      instance.current = null;
      host.replaceChildren();
    };
  }, [definition, version, field.options]);

  useEffect(() => {
    if (value === emitted.current) return;
    emitted.current = value;
    if (instance.current?.update) instance.current.update(value, data);
    else setVersion((current) => current + 1);
  }, [value, data]);

  return (
    <>
      <div ref={element} data-widget={field.widget} />
      {(error ?? (!definition && `Falta el archivo src/cms/widgets/${field.widget}.ts`)) && (
        <p role="alert" className="text-[13px] text-danger">
          {error ?? `Falta el archivo src/cms/widgets/${field.widget}.ts`}
        </p>
      )}
    </>
  );
}
