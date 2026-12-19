import { Copy, ExternalLink, MoreHorizontal, Plus, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { cloneBlock } from '../../content/block-tree.js';
import type { BlockInstance, PageData } from '../../types.js';
import { api, basePath } from '../lib/api.js';
import { createBlock, createId } from '../lib/blocks.js';
import { slugify } from '../lib/media.js';
import { go } from '../lib/router.js';
import {
  createPage,
  deleteDoc,
  discardDoc,
  docKey,
  docTitle,
  getState,
  isDirty,
  loadDoc,
  notify,
  useConfig,
  useStore,
} from '../lib/store.js';
import { ActionMenu, ConfirmDialog, Dialog, EmptyState, Loading, useAsync } from '../ui/primitives.js';
import { Screen } from './Shell.js';

interface Row {
  id: string;
  title: string;
  previewPath: string;
  status: string;
  isCustom: boolean;
  deleted: boolean;
  isNew: boolean;
}

export function PagesView() {
  const config = useConfig();
  const docs = useStore((state) => state.docs);
  const publishCount = useStore((state) => state.publishCount);
  const { data, error } = useAsync(() => api.pages(), [publishCount]);
  const [creating, setCreating] = useState<{ from: string | null } | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  if (error) return <Screen title="Páginas"><EmptyState title="No se pudieron cargar">{error}</EmptyState></Screen>;
  if (!data) return <Loading />;

  // La API solo lista las creadas desde el panel; las de la web las declara la configuración.
  const published = [
    ...Object.entries(config.pages).map(([id, page]) => ({
      id,
      title: page.label,
      previewPath: page.previewPath,
      published: true,
    })),
    ...data,
  ];
  const known = new Set(published.map((page) => page.id));
  const rows: Row[] = [
    ...published.map((page): Row => {
      const doc = docs[docKey('page', page.id)];
      return {
        id: page.id,
        title: doc ? docTitle(doc) : page.title,
        previewPath: page.previewPath,
        status: doc?.deleted ? 'Se borrará' : doc && isDirty(doc) ? 'Cambios sin publicar' : page.published ? 'Publicada' : 'Borrador',
        isCustom: !config.pages[page.id],
        deleted: doc?.deleted ?? false,
        isNew: false,
      };
    }),
    ...Object.values(docs)
      .filter((doc) => doc.kind === 'page' && !doc.published && !known.has(doc.id))
      .map((doc): Row => ({
        id: doc.id,
        title: docTitle(doc),
        previewPath: doc.previewPath ?? '',
        status: 'Sin publicar',
        isCustom: true,
        deleted: false,
        isNew: true,
      })),
  ];

  return (
    <Screen
      title={config.dynamicPages?.label ?? 'Páginas'}
      actions={
        config.dynamicPages && (
          <button type="button" className="ap-button" onClick={() => setCreating({ from: null })}>
            <Plus size={16} aria-hidden /> Nueva página
          </button>
        )
      }
    >
      <ul className="ap-card divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2 pr-3 hover:bg-raised/40">
            <a href={row.deleted ? undefined : `#/page/${row.id}`} className="flex min-w-0 flex-1 items-center gap-4 py-3.5 pl-5">
              <span className="min-w-0 flex-1">
                <span className={row.deleted ? 'block truncate line-through opacity-60' : 'block truncate text-[15px] font-medium'}>{row.title}</span>
                <span className="ap-hint block truncate">{row.previewPath}</span>
              </span>
              <span className={row.deleted ? 'text-[13px] text-danger' : 'text-[13px] text-muted max-sm:hidden'}>{row.status}</span>
            </a>
            <ActionMenu
              label={`Opciones de ${row.title}`}
              trigger={<MoreHorizontal size={17} />}
              items={[
                ...(!row.isNew && !row.deleted
                  ? [{ label: 'Ver en la web', icon: <ExternalLink size={15} />, onSelect: () => void open(`${basePath}${row.previewPath}`, '_blank', 'noopener') }]
                  : []),
                ...(config.dynamicPages && !row.deleted
                  ? [{ label: 'Duplicar', icon: <Copy size={15} />, onSelect: () => setCreating({ from: row.id }) }]
                  : []),
                ...(row.deleted
                  ? [{ label: 'No borrar', icon: <Undo2 size={15} />, onSelect: () => discardDoc(docKey('page', row.id)) }]
                  : row.isCustom
                    ? [{ label: 'Eliminar', icon: <Trash2 size={15} />, danger: true, onSelect: () => setDeleting(row) }]
                    : []),
              ]}
            />
          </li>
        ))}
      </ul>
      {creating && <NewPageDialog from={creating.from} rows={rows} onClose={() => setCreating(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`Eliminar «${deleting.title}»`}
          action="Eliminar página"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void loadDoc('page', deleting.id).then(
              (doc) => deleteDoc(doc.key),
              (err: Error) => notify(err.message, 'error')
            );
          }}
        >
          {deleting.isNew ? 'Nunca se publicó, así que desaparecerá del todo.' : 'Dejará de verse en la web cuando publiques. Hasta entonces puedes recuperarla.'}
        </ConfirmDialog>
      )}
    </Screen>
  );
}

function NewPageDialog({ from, rows, onClose }: { from: string | null; rows: Row[]; onClose(): void }) {
  const { dynamicPages } = useConfig();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [source, setSource] = useState(from ?? '');
  const [error, setError] = useState<string | null>(null);
  const finalSlug = slug ?? slugify(title);
  const prefix = (dynamicPages?.routePrefix ?? '/').replace(/\/+$/, '');

  const create = async () => {
    if (!title.trim() || !finalSlug) {
      setError('Ponle un título.');
      return;
    }
    if (rows.some((row) => row.id === finalSlug || row.previewPath === `${prefix}/${finalSlug}`)) {
      setError('Ya hay una página con esa dirección.');
      return;
    }
    try {
      const { config } = getState();
      let blocks: BlockInstance[];
      let fields: Record<string, unknown> | undefined;
      if (source) {
        const original = (await loadDoc('page', source)).draft.data as unknown as PageData;
        blocks = original.blocks.map((block) => cloneBlock(block, config.blocks, createId));
        fields = structuredClone(original.fields);
      } else {
        blocks = (dynamicPages?.initialBlocks ?? []).map((block) => createBlock(config, block.type, block.data));
      }
      createPage(finalSlug, {
        slug: finalSlug,
        title: title.trim(),
        seo: {},
        blocks,
        ...(fields ? { fields } : {}),
        published: true,
      });
      onClose();
      go(`page:${finalSlug}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog
      title="Nueva página"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ap-button ap-button-quiet" onClick={onClose}>Cancelar</button>
          <button type="submit" form="ap-new-page" className="ap-button ap-button-primary">Crear página</button>
        </>
      }
    >
      <form id="ap-new-page" className="space-y-5" onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <label className="flex flex-col gap-1.5">
          <span className="ap-label">Título</span>
          <input className="ap-input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="ap-label">Dirección</span>
          <span className="flex items-center gap-1.5">
            <span className="text-muted">{prefix}/</span>
            <input className="ap-input" value={finalSlug} onChange={(event) => setSlug(event.target.value)} onBlur={() => slug !== null && setSlug(slugify(slug) || null)} />
          </span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="ap-label">Empezar desde</span>
          <select className="ap-input" value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="">{dynamicPages?.initialBlocks?.length ? 'La plantilla de la web' : 'Una página vacía'}</option>
            {rows.filter((row) => !row.deleted).map((row) => (
              <option key={row.id} value={row.id}>Copia de «{row.title}»</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="text-danger">{error}</p>}
      </form>
    </Dialog>
  );
}
