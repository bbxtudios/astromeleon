import { Copy, Eye, EyeOff, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getPageDefinition } from '../../config.js';
import { setAtPath } from '../../content/block-tree.js';
import type { BlockAction, BlockInstance, BlockStyle, FieldSchema, PageData } from '../../types.js';
import { ColorInput, FieldsForm, FieldsFormContext, ImageInput } from '../fields/FieldsForm.js';
import { editDoc, useConfig, type Doc } from '../lib/store.js';
import { Icon } from '../ui/icons.js';
import { IconButton, Switch, Tabs, cx } from '../ui/primitives.js';

type Focus = { path: string; nonce: number } | null;
type Tab = NonNullable<FieldSchema['tab']>;

const TAB_LABELS: Record<Tab, string> = {
  content: 'Contenido',
  style: 'Estilo',
  advanced: 'Avanzado',
};

function Panel({
  icon,
  title,
  hint,
  onClose,
  actions,
  children,
}: {
  icon?: string;
  title: string;
  hint?: string;
  onClose?(): void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="flex items-center gap-1 border-b border-line py-2 pr-2 pl-4">
        <span className="mr-1.5 text-muted">
          <Icon name={icon} />
        </span>
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-sm font-semibold">{title}</h2>
          {hint && <p className="ap-hint truncate leading-tight">{hint}</p>}
        </div>
        {actions}
        {onClose && (
          <IconButton label="Cerrar" onClick={onClose}>
            <X size={17} />
          </IconButton>
        )}
      </header>
      {children}
    </>
  );
}

/** Pestaña en la que está el campo señalado desde la página. */
function tabOfFocus(fields: Record<string, FieldSchema>, focus: Focus): Tab | null {
  const field = focus && fields[focus.path.split('.')[0] ?? ''];
  return field ? (field.tab ?? 'content') : null;
}

function useTab(fields: Record<string, FieldSchema>, focus: Focus): [Tab, (tab: Tab) => void] {
  const [tab, setTab] = useState<Tab>(() => tabOfFocus(fields, focus) ?? 'content');
  useEffect(() => {
    const target = tabOfFocus(fields, focus);
    if (target) setTab(target);
  }, [focus?.nonce]);
  return [tab, setTab];
}

export function BlockInspector({
  block,
  canRestructure,
  showStyles,
  focus,
  onField,
  onStyle,
  onAction,
  onSelectBlock,
  onAddBlock,
  onClose,
}: {
  block: BlockInstance;
  canRestructure: boolean;
  /** La web aplica `_style` a sus bloques. */
  showStyles: boolean;
  focus: Focus;
  onField(path: string, value: unknown): void;
  onStyle(style: BlockStyle | undefined): void;
  onAction(action: BlockAction): void;
  onSelectBlock(id: string): void;
  onAddBlock?(field: string): void;
  onClose(): void;
}) {
  const schema = useConfig().blocks[block._type];
  const fields = schema?.fields ?? {};
  const [tab, setTab] = useTab(fields, focus);
  const styles = showStyles && schema?.styleControls !== false;
  const used = new Set(Object.values(fields).map((field) => field.tab ?? 'content'));
  if (styles) used.add('style').add('advanced');
  const tabs = (Object.keys(TAB_LABELS) as Tab[])
    .filter((id) => used.has(id))
    .map((id) => ({ id, label: TAB_LABELS[id] }));
  const current = tabs.some((item) => item.id === tab) ? tab : (tabs[0]?.id ?? 'content');
  const context = useMemo(
    () => ({ focus, selectBlock: onSelectBlock, addBlock: onAddBlock }),
    [focus, onSelectBlock, onAddBlock]
  );
  const isHidden = block._visible === false;

  return (
    <Panel
      icon={schema?.icon}
      title={schema?.label ?? block._type}
      hint={isHidden ? 'Oculto en la web' : undefined}
      onClose={onClose}
      actions={
        canRestructure && (
          <>
            <IconButton label={isHidden ? 'Mostrar' : 'Ocultar'} onClick={() => onAction('hide')}>
              {isHidden ? <EyeOff size={16} /> : <Eye size={16} />}
            </IconButton>
            <IconButton label="Duplicar" onClick={() => onAction('duplicate')}>
              <Copy size={16} />
            </IconButton>
            <IconButton label="Eliminar" onClick={() => onAction('delete')}>
              <Trash2 size={16} />
            </IconButton>
          </>
        )
      }
    >
      {tabs.length > 1 && (
        <Tabs label="Propiedades del bloque" tabs={tabs} value={current} onChange={setTab} />
      )}
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
        {!schema && (
          <p className="text-muted">
            Este bloque ya no existe en la configuración de la web. Puedes dejarlo o eliminarlo.
          </p>
        )}
        {Object.values(fields).some((field) => (field.tab ?? 'content') === current) && (
          <FieldsFormContext value={context}>
            <FieldsForm
              fields={fields}
              data={block.data}
              tab={current}
              onChange={(key, value) => onField(key, value)}
            />
          </FieldsFormContext>
        )}
        {styles && current === 'style' && (
          <StyleControls value={block._style ?? {}} onChange={onStyle} />
        )}
        {styles && current === 'advanced' && (
          <AdvancedControls value={block._style ?? {}} onChange={onStyle} />
        )}
      </div>
    </Panel>
  );
}

interface StyleProps {
  value: BlockStyle;
  onChange(style: BlockStyle | undefined): void;
}

function patchStyle({ value, onChange }: StyleProps) {
  return (patch: Partial<BlockStyle>) => {
    const next = Object.fromEntries(
      Object.entries({ ...value, ...patch }).filter(
        ([, item]) => item !== undefined && item !== '' && !(Array.isArray(item) && item.length === 0)
      )
    ) as BlockStyle;
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };
}

function Pixels({ label, value, onChange }: { label: string; value?: number; onChange(value: number | undefined): void }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="ap-hint">{label}</span>
      <input
        type="number"
        className="ap-input tabular-nums"
        placeholder="Auto"
        value={value ?? ''}
        onChange={(event) =>
          onChange(event.target.value === '' ? undefined : event.target.valueAsNumber)
        }
      />
    </label>
  );
}

const ALIGNMENTS = [
  ['left', 'Izquierda'],
  ['center', 'Centro'],
  ['right', 'Derecha'],
] as const;

function StyleControls(props: StyleProps) {
  const { value } = props;
  const patch = patchStyle(props);
  return (
    <div className="space-y-5 not-first:border-t not-first:border-line not-first:pt-5">
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="ap-label mb-2">Espacio (px)</legend>
        <Pixels label="Interior arriba" value={value.paddingTop} onChange={(paddingTop) => patch({ paddingTop })} />
        <Pixels label="Interior abajo" value={value.paddingBottom} onChange={(paddingBottom) => patch({ paddingBottom })} />
        <Pixels label="Exterior arriba" value={value.marginTop} onChange={(marginTop) => patch({ marginTop })} />
        <Pixels label="Exterior abajo" value={value.marginBottom} onChange={(marginBottom) => patch({ marginBottom })} />
        <Pixels label="Ancho máximo" value={value.maxWidth} onChange={(maxWidth) => patch({ maxWidth })} />
        <Pixels label="Esquinas" value={value.radius} onChange={(radius) => patch({ radius })} />
      </fieldset>
      <div className="space-y-1.5">
        <p className="ap-label">Alineación del texto</p>
        <div className="flex gap-1 rounded-ap bg-bg p-1">
          {ALIGNMENTS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={value.align === id}
              onClick={() => patch({ align: value.align === id ? undefined : id })}
              className={cx(
                'min-h-8 flex-1 rounded-ap-sm text-[13px]',
                value.align === id ? 'bg-raised font-medium' : 'text-muted hover:text-fg'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="ap-label">Color de fondo</p>
        <ColorInput value={value.background ?? ''} onChange={(background) => patch({ background })} />
      </div>
      <div className="space-y-1.5">
        <p className="ap-label">Color del texto</p>
        <ColorInput value={value.textColor ?? ''} onChange={(textColor) => patch({ textColor })} />
      </div>
      <div className="space-y-1.5">
        <p className="ap-label">Imagen de fondo</p>
        <ImageInput value={value.backgroundImage ?? ''} onChange={(backgroundImage) => patch({ backgroundImage })} />
      </div>
      {Object.keys(value).length > 0 && (
        <button type="button" className="ap-button w-full" onClick={() => props.onChange(undefined)}>
          Volver al estilo original
        </button>
      )}
    </div>
  );
}

const DEVICES = [
  ['mobile', 'Móvil'],
  ['tablet', 'Tableta'],
  ['desktop', 'Ordenador'],
] as const;

function AdvancedControls(props: StyleProps) {
  const { value } = props;
  const patch = patchStyle(props);
  const hidden = value.hideOn ?? [];
  return (
    <div className="space-y-5 not-first:border-t not-first:border-line not-first:pt-5">
      <fieldset className="space-y-3">
        <legend className="ap-label mb-2">Se ve en</legend>
        {DEVICES.map(([id, label]) => (
          <label key={id} className="flex items-center justify-between text-[13.5px]">
            {label}
            <Switch
              label={`Visible en ${label}`}
              checked={!hidden.includes(id)}
              onChange={(visible) =>
                patch({ hideOn: visible ? hidden.filter((item) => item !== id) : [...hidden, id] })
              }
            />
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="ap-label">Ancla</span>
        <input
          className="ap-input"
          placeholder="precios"
          value={value.anchor ?? ''}
          onChange={(event) =>
            patch({ anchor: event.target.value.replace(/\s+/g, '-').replace(/[^\w-]/g, '') })
          }
        />
        <span className="ap-hint">
          Para enlazar directamente aquí: /pagina#{value.anchor || 'precios'}
        </span>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="ap-label">Clases CSS</span>
        <input
          className="ap-input font-mono text-[13px]!"
          value={value.className ?? ''}
          onChange={(event) => patch({ className: event.target.value })}
        />
      </label>
    </div>
  );
}

export function GlobalInspector({
  doc,
  focus,
  onField,
  onClose,
}: {
  doc: Doc;
  focus: Focus;
  onField(path: string, value: unknown): void;
  onClose?(): void;
}) {
  const schema = useConfig().globals[doc.id];
  const context = useMemo(() => ({ focus }), [focus]);
  return (
    <Panel
      icon={schema?.icon ?? 'settings'}
      title={schema?.label ?? doc.id}
      hint="Se aplica en toda la web"
      onClose={onClose}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {schema?.description && <p className="ap-hint mb-5">{schema.description}</p>}
        <FieldsFormContext value={context}>
          <FieldsForm
            fields={schema?.fields ?? {}}
            data={doc.draft.data}
            onChange={(key, value) => onField(key, value)}
          />
        </FieldsFormContext>
      </div>
    </Panel>
  );
}

const SEO_FIELDS: Record<string, FieldSchema> = {
  title: {
    type: 'text',
    label: 'Título en Google',
    maxLength: 70,
    description: 'Si lo dejas vacío se usa el título de la página.',
  },
  description: { type: 'textarea', label: 'Descripción en Google', maxLength: 170 },
  ogImage: { type: 'image', label: 'Imagen al compartir' },
};

export function PageInspector({
  doc,
  page,
  focus,
  onField,
}: {
  doc: Doc;
  page: PageData;
  focus: Focus;
  onField(path: string, value: unknown): void;
}) {
  const config = useConfig();
  const fields = getPageDefinition(config, doc.id)?.fields;
  const isCustom = !config.pages[doc.id];
  const [tab, setTab] = useState<'content' | 'seo'>(fields ? 'content' : 'seo');
  useEffect(() => {
    if (focus) setTab('content');
  }, [focus]);
  const context = useMemo(() => ({ focus }), [focus]);
  const setPage = (path: string, value: unknown) =>
    editDoc(
      doc.key,
      (content) => ({ ...content, data: setAtPath(content.data, path, value) }),
      path
    );

  return (
    <Panel
      icon={config.pages[doc.id]?.icon ?? 'file'}
      title="Página"
      hint={doc.previewPath ?? undefined}
    >
      {fields && (
        <Tabs<'content' | 'seo'>
          label="Página"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'content', label: 'Contenido' },
            { id: 'seo', label: 'Ajustes' },
          ]}
        />
      )}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {fields && tab === 'content' ? (
          <FieldsFormContext value={context}>
            <FieldsForm
              fields={fields}
              data={page.fields ?? {}}
              onChange={(key, value) => onField(key, value)}
            />
          </FieldsFormContext>
        ) : (
          <>
            {isCustom && (
              <label className="flex items-center justify-between gap-4">
                <span>
                  <span className="ap-label block">Visible en la web</span>
                  <span className="ap-hint">Apágalo para guardarla como borrador.</span>
                </span>
                <Switch
                  label="Visible en la web"
                  checked={page.published !== false}
                  onChange={(published) => setPage('published', published)}
                />
              </label>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="ap-label">Título</span>
              <input
                className="ap-input"
                value={page.title}
                onChange={(event) => setPage('title', event.target.value)}
              />
            </label>
            <FieldsForm
              fields={SEO_FIELDS}
              data={{ ...page.seo }}
              onChange={(key, value) => setPage(`seo.${key}`, value)}
            />
          </>
        )}
      </div>
    </Panel>
  );
}
