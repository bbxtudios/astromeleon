import { Copy, MoreHorizontal, Plus, Search, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { buildDefaultFieldsRecord } from '../../config.js';
import type { CollectionSchema } from '../../types.js';
import { MediaThumb } from '../fields/MediaDialog.js';
import { api } from '../lib/api.js';
import { slugify } from '../lib/media.js';
import { go } from '../lib/router.js';
import {
  createEntry,
  deleteDoc,
  discardDoc,
  docKey,
  isDirty,
  loadDoc,
  notify,
  useConfig,
  useStore,
} from '../lib/store.js';
import { ActionMenu, ConfirmDialog, Dialog, EmptyState, Loading, useAsync } from '../ui/primitives.js';
import { Screen } from './Shell.js';

interface Row {
  slug: string;
  data: Record<string, unknown>;
  status: string;
  deleted: boolean;
  isNew: boolean;
}

function firstField(collection: CollectionSchema, type: string): string | undefined {
  return Object.keys(collection.fields).find((key) => collection.fields[key]?.type === type);
}

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
function formatDate(value: unknown): string {
  const date = new Date(String(value ?? ''));
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

export function CollectionView({ id }: { id: string }) {
  const collection = useConfig().collections[id];
  const docs = useStore((state) => state.docs);
  const publishCount = useStore((state) => state.publishCount);
  const { data, error } = useAsync(() => api.entries(id), [id, publishCount]);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState<{ from: string | null } | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  if (!collection) return <Screen title="No existe"><EmptyState title="Esta sección ya no existe" /></Screen>;
  if (error) return <Screen title={collection.label}><EmptyState title="No se pudo cargar">{error}</EmptyState></Screen>;
  if (!data) return <Loading />;

  const singular = collection.singular ?? 'Entrada';
  const dateField = firstField(collection, 'date');
  const imageField = firstField(collection, 'image');
  const known = new Set(data.map((entry) => entry.slug));
  const titleOf = (row: Row) => String(row.data[collection.slugField] ?? '') || row.slug;
  const rows: Row[] = [
    ...Object.values(docs)
      .filter((doc) => doc.kind === 'entry' && doc.id === id && !doc.published && !known.has(doc.slug ?? ''))
      .map((doc): Row => ({ slug: doc.slug ?? '', data: doc.draft.data, status: 'Sin publicar', deleted: false, isNew: true })),
    ...data.map((entry): Row => {
      const doc = docs[docKey('entry', id, entry.slug)];
      return {
        slug: entry.slug,
        data: doc?.draft.data ?? entry.data,
        status: doc?.deleted ? 'Se borrará' : doc && isDirty(doc) ? 'Cambios sin publicar' : '',
        deleted: doc?.deleted ?? false,
        isNew: false,
      };
    }),
  ];
  rows.sort((a, b) =>
    dateField
      ? new Date(String(b.data[dateField] ?? 0)).getTime() - new Date(String(a.data[dateField] ?? 0)).getTime() || 0
      : titleOf(a).localeCompare(titleOf(b), 'es', { numeric: true })
  );
  const query = search.trim().toLowerCase();
  const visible = rows.filter((row) => titleOf(row).toLowerCase().includes(query));
  const newButton = (
    <button type="button" className="ap-button" onClick={() => setCreating({ from: null })}>
      <Plus size={16} aria-hidden /> Añadir {singular.toLowerCase()}
    </button>
  );

  return (
    <Screen title={collection.label} description={collection.description} actions={rows.length > 0 && newButton}>
      {rows.length === 0 ? (
        <EmptyState title="Todavía no hay nada" action={newButton}>
          Lo que añadas aquí aparecerá en la web al publicar.
        </EmptyState>
      ) : (
        <>
          {rows.length > 8 && (
            <label className="relative mb-4 block max-w-sm">
              <Search size={16} aria-hidden className="absolute top-2.5 left-3 text-muted" />
              <input type="search" className="ap-input pl-9!" placeholder="Buscar" aria-label={`Buscar en ${collection.label}`} value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
          )}
          {visible.length === 0 && <p className="text-muted">Nada coincide con «{search}».</p>}
          <ul className="ap-card divide-y divide-line empty:hidden">
            {visible.map((row) => (
              <li key={row.slug} className="flex items-center gap-2 pr-3 hover:bg-raised/40">
                <a href={row.deleted ? undefined : `#/entry/${id}/${row.slug}`} className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4">
                  {imageField && (
                    <span className="ap-checker block h-11 w-16 flex-none overflow-hidden rounded-ap-sm">
                      {row.data[imageField] ? <MediaThumb url={String(row.data[imageField])} className="size-full object-cover" /> : null}
                    </span>
                  )}
                  <span className={row.deleted ? 'min-w-0 flex-1 truncate line-through opacity-60' : 'min-w-0 flex-1 truncate text-[15px] font-medium'}>
                    {titleOf(row)}
                  </span>
                  {row.status && <span className={row.deleted ? 'text-[13px] text-danger' : 'text-[13px] text-muted'}>{row.status}</span>}
                  {dateField && <span className="w-28 flex-none text-right text-[13px] text-muted tabular-nums max-sm:hidden">{formatDate(row.data[dateField])}</span>}
                </a>
                <ActionMenu
                  label={`Opciones de ${titleOf(row)}`}
                  trigger={<MoreHorizontal size={17} />}
                  items={
                    row.deleted
                      ? [{ label: 'No borrar', icon: <Undo2 size={15} />, onSelect: () => discardDoc(docKey('entry', id, row.slug)) }]
                      : [
                          { label: 'Duplicar', icon: <Copy size={15} />, onSelect: () => setCreating({ from: row.slug }) },
                          { label: 'Eliminar', icon: <Trash2 size={15} />, danger: true, onSelect: () => setDeleting(row) },
                        ]
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {creating && (
        <NewEntryDialog id={id} collection={collection} from={creating.from} taken={rows.map((row) => row.slug)} onClose={() => setCreating(null)} />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Eliminar «${titleOf(deleting)}»`}
          action="Eliminar"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void loadDoc('entry', id, deleting.slug).then(
              (doc) => deleteDoc(doc.key),
              (err: Error) => notify(err.message, 'error')
            );
          }}
        >
          {deleting.isNew ? 'Nunca se publicó, así que desaparecerá del todo.' : 'Dejará de verse en la web cuando publiques. Hasta entonces puedes recuperarlo.'}
        </ConfirmDialog>
      )}
    </Screen>
  );
}

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

function NewEntryDialog({
  id,
  collection,
  from,
  taken,
  onClose,
}: {
  id: string;
  collection: CollectionSchema;
  from: string | null;
  taken: string[];
  onClose(): void;
}) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    const base = slugify(title);
    if (!base) {
      setError('Escribe algo para poder crearlo.');
      return;
    }
    let slug = base;
    for (let copy = 2; taken.includes(slug); copy++) slug = `${base}-${copy}`;
    try {
      const source = from === null ? null : (await loadDoc('entry', id, from)).draft;
      const data = source ? structuredClone(source.data) : buildDefaultFieldsRecord(collection.fields);
      for (const [key, field] of Object.entries(collection.fields)) {
        if (!source && field.type === 'date' && !data[key]) data[key] = today();
      }
      data[collection.slugField] = title.trim();
      createEntry(id, slug, { data, body: source?.body ?? '' });
      onClose();
      go(`entry:${id}/${slug}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <Dialog
      title={from ? 'Duplicar' : `Añadir ${(collection.singular ?? 'entrada').toLowerCase()}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ap-button ap-button-quiet" onClick={onClose}>Cancelar</button>
          <button type="submit" form="ap-new-entry" className="ap-button ap-button-primary">Crear</button>
        </>
      }
    >
      <form id="ap-new-entry" onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <label className="flex flex-col gap-1.5">
          <span className="ap-label">{collection.fields[collection.slugField]?.label ?? 'Título'}</span>
          <input className="ap-input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
      </form>
    </Dialog>
  );
}
