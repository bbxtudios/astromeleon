import { useSyncExternalStore } from 'react';
import { normalizePageData } from '../../config.js';
import { stringifyFrontmatter } from '../../content/markdown.js';
import type { CmsConfig, FileChangeOperation, PageData } from '../../types.js';
import { adminPath, api, basePath, type Session } from './api.js';

/** Contenido de un documento: página, global o entrada de colección. */
export interface DocContent {
  data: Record<string, unknown>;
  body: string;
}

export type DocKind = 'page' | 'global' | 'entry';

export interface Doc {
  /** 'page:home', 'global:ajustes', 'entry:blog/hola'. */
  key: string;
  kind: DocKind;
  id: string;
  slug?: string;
  path: string;
  rev: string;
  previewPath: string | null;
  /** null: todavía no existe en la web. */
  published: DocContent | null;
  /**
   * Lo que enseña la web desplegada cuando va por detrás de lo publicado: en producción tarda unos
   * minutos en recompilarse. Sin valor, coincide con `published`.
   */
  deployed?: DocContent | null;
  draft: DocContent;
  deleted: boolean;
  past: DocContent[];
  future: DocContent[];
}

export interface PendingMedia {
  path: string;
  publicUrl: string;
  name: string;
  base64: string;
  mime: string;
  size: number;
}

export interface Toast {
  id: number;
  message: string;
  kind: 'success' | 'error';
}

interface State {
  config: CmsConfig;
  session: Session;
  docs: Record<string, Doc>;
  media: Record<string, PendingMedia>;
  /** Publicado en esta visita: la web desplegada aún no lo sirve. */
  recentMedia: Record<string, PendingMedia>;
  removedMedia: string[];
  toasts: Toast[];
  /** Cambia al publicar, para que las listas se vuelvan a pedir. */
  publishCount: number;
}

let state: State = {
  config: { siteName: '', mediaDir: '', mediaPublicPath: '', globals: {}, blocks: {}, pages: {}, collections: {} },
  session: { authenticated: false, mode: 'local' },
  docs: {},
  media: {},
  recentMedia: {},
  removedMedia: [],
  toasts: [],
  publishCount: 0,
};

const listeners = new Set<() => void>();
export const getState = () => state;
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setState(patch: Partial<State>, persist = true): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
  if (persist) schedulePersist();
}
export function useStore<T>(selector: (current: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}
export const useConfig = () => useStore((current) => current.config);

/* ---------- Borradores en IndexedDB: sobreviven a cerrar el navegador ---------- */

const DB_KEY = `drafts:${adminPath}`;

function withDb<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('astromeleon', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('state');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('state', mode);
      const request = run(transaction.objectStore('state'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => db.close();
    };
  });
}

let persistTimer = 0;
function persistNow(): void {
  clearTimeout(persistTimer);
  const docs = Object.fromEntries(
    Object.values(state.docs)
      .filter(isDirty)
      .map((doc) => [doc.key, { ...doc, past: [], future: [] }])
  );
  withDb('readwrite', (store) =>
    store.put({ docs, media: state.media, removedMedia: state.removedMedia }, DB_KEY)
  ).catch(() =>
    notify('El navegador no deja guardar borradores. Publica antes de salir.', 'error')
  );
}
function schedulePersist(): void {
  clearTimeout(persistTimer);
  persistTimer = window.setTimeout(persistNow, 400);
}
addEventListener('pagehide', () => {
  if (state.session.authenticated) persistNow();
});

export async function restoreDrafts(): Promise<void> {
  const saved = await withDb<unknown>('readonly', (store) => store.get(DB_KEY)).catch(() => null);
  if (saved) setState(saved as Pick<State, 'docs' | 'media' | 'removedMedia'>, false);
}

/* ---------- Avisos ---------- */

let toastId = 0;
export function notify(message: string, kind: Toast['kind'] = 'success'): void {
  const toast = { id: ++toastId, message, kind };
  setState({ toasts: [...state.toasts, toast] }, false);
  setTimeout(
    () => setState({ toasts: state.toasts.filter((item) => item.id !== toast.id) }, false),
    kind === 'error' ? 8000 : 3500
  );
}

/* ---------- Documentos ---------- */

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const isDirty = (doc: Doc) =>
  doc.deleted || !doc.published || !same(doc.published, doc.draft);

const putDoc = (doc: Doc) => setState({ docs: { ...state.docs, [doc.key]: doc } });

export function docKey(kind: DocKind, id: string, slug?: string): string {
  return slug === undefined ? `${kind}:${id}` : `${kind}:${id}/${slug}`;
}

function entryPreviewPath(collectionId: string, slug: string): string | null {
  const prefix = state.config.collections[collectionId]?.previewPathPrefix;
  return prefix ? `${prefix.replace(/\/+$/, '')}/${slug}` : null;
}

/** `true` si está en el repositorio pero la web desplegada todavía no tiene su dirección. */
async function awaitsDeploy(previewPath: string | null): Promise<boolean> {
  if (state.session.mode !== 'github' || previewPath === null) return false;
  const response = await fetch(`${basePath}${previewPath}`, { method: 'HEAD' }).catch(() => null);
  return response?.status === 404;
}

/** Trae un documento. Si tiene cambios sin publicar se conserva el borrador. */
export async function loadDoc(kind: DocKind, id: string, slug?: string): Promise<Doc> {
  const key = docKey(kind, id, slug);
  const existing = state.docs[key];
  if (existing && isDirty(existing)) return existing;
  const response = await api.content(kind === 'entry' ? 'collection' : kind, id, slug);
  const content: DocContent = {
    data: response.data as Record<string, unknown>,
    body: response.body ?? '',
  };
  const current = state.docs[key];
  if (current && (isDirty(current) || current.rev === response.rev)) return current;
  const previewPath =
    kind === 'page'
      ? (response.previewPath ?? '/')
      : kind === 'entry'
        ? entryPreviewPath(id, slug ?? '')
        : (state.config.globals[id]?.previewPath ??
          Object.values(state.config.pages)[0]?.previewPath ??
          '/');
  const isNew = kind !== 'global' && (await awaitsDeploy(previewPath));
  const doc: Doc = {
    key,
    kind,
    id,
    ...(slug === undefined ? {} : { slug }),
    path: response.path,
    rev: response.rev,
    previewPath,
    published: content,
    ...(isNew ? { deployed: null } : {}),
    draft: content,
    deleted: false,
    past: [],
    future: [],
  };
  setState({ docs: { ...state.docs, [key]: doc } }, false);
  return doc;
}

const NO_EDIT = { key: '', tag: '', at: 0 };
let lastEdit = NO_EDIT;

/** `tag` agrupa en un solo paso de deshacer lo que se escribe seguido en el mismo campo. */
export function editDoc(
  key: string,
  update: (content: DocContent) => DocContent,
  tag = ''
): void {
  const doc = state.docs[key];
  if (!doc) return;
  const draft = update(doc.draft);
  if (draft === doc.draft) return;
  const now = Date.now();
  const grouped =
    tag !== '' && lastEdit.key === key && lastEdit.tag === tag && now - lastEdit.at < 1200;
  lastEdit = { key, tag, at: now };
  putDoc({
    ...doc,
    draft,
    past: grouped && doc.past.length > 0 ? doc.past : [...doc.past.slice(-99), doc.draft],
    future: [],
  });
}

export function undo(key: string): void {
  const doc = state.docs[key];
  const previous = doc?.past.at(-1);
  if (!doc || !previous) return;
  lastEdit = NO_EDIT;
  putDoc({
    ...doc,
    draft: previous,
    past: doc.past.slice(0, -1),
    future: [doc.draft, ...doc.future],
  });
}

export function redo(key: string): void {
  const doc = state.docs[key];
  const next = doc?.future[0];
  if (!doc || !next) return;
  lastEdit = NO_EDIT;
  putDoc({ ...doc, draft: next, past: [...doc.past, doc.draft], future: doc.future.slice(1) });
}

function createDoc(
  doc: Pick<Doc, 'key' | 'kind' | 'id' | 'path' | 'previewPath' | 'draft'> & { slug?: string }
): Doc {
  const created: Doc = { ...doc, rev: 'new', published: null, deleted: false, past: [], future: [] };
  putDoc(created);
  return created;
}

export function createPage(slug: string, page: PageData): Doc {
  const { config } = state;
  const dynamic = config.dynamicPages;
  if (!dynamic) throw new Error('Esta web no permite crear páginas.');
  return createDoc({
    key: docKey('page', slug),
    kind: 'page',
    id: slug,
    path: `${dynamic.directory.replace(/\/+$/, '')}/${slug}.json`,
    previewPath: `${(dynamic.routePrefix ?? '/').replace(/\/+$/, '')}/${slug}`,
    draft: {
      data: normalizePageData(config, slug, page) as unknown as Record<string, unknown>,
      body: '',
    },
  });
}

export function createEntry(collectionId: string, slug: string, draft: DocContent): Doc {
  const collection = state.config.collections[collectionId];
  if (!collection) throw new Error(`No existe la colección "${collectionId}".`);
  return createDoc({
    key: docKey('entry', collectionId, slug),
    kind: 'entry',
    id: collectionId,
    slug,
    path: `${collection.directory.replace(/\/+$/, '')}/${slug}.${collection.format}`,
    previewPath: entryPreviewPath(collectionId, slug),
    draft,
  });
}

export function discardDoc(key: string): void {
  const doc = state.docs[key];
  if (!doc) return;
  if (doc.published) {
    putDoc({
      ...doc,
      draft: doc.published,
      deleted: false,
      past: [...doc.past, doc.draft],
      future: [],
    });
  } else {
    const { [key]: _removed, ...docs } = state.docs;
    setState({ docs });
  }
}

export function deleteDoc(key: string): void {
  const doc = state.docs[key];
  if (!doc) return;
  if (doc.published) putDoc({ ...doc, deleted: true });
  else discardDoc(key);
}

/** Descarta el borrador y trae lo que hay ahora en la web. */
export async function reloadDoc(key: string): Promise<void> {
  const doc = state.docs[key];
  if (!doc) return;
  const { [key]: _removed, ...docs } = state.docs;
  setState({ docs });
  await loadDoc(doc.kind, doc.id, doc.slug);
}

export function docTitle(doc: Doc): string {
  const { config } = state;
  if (doc.kind === 'global') return config.globals[doc.id]?.label ?? doc.id;
  if (doc.kind === 'page') {
    return config.pages[doc.id]?.label ?? (String(doc.draft.data.title ?? '') || doc.id);
  }
  const field = config.collections[doc.id]?.slugField ?? 'title';
  return String(doc.draft.data[field] ?? '') || (doc.slug ?? '');
}

export function serializeDoc(doc: Doc): string {
  return doc.path.endsWith('.json')
    ? `${JSON.stringify(doc.draft.data, null, 2)}\n`
    : stringifyFrontmatter(doc.draft.data, doc.draft.body);
}

/** Contenido que tiene la web desplegada. */
export const deployedContent = (doc: Doc) =>
  doc.deployed === undefined ? doc.published : doc.deployed;

/** Archivos JSON que la vista previa debe pintar en lugar de los que tiene la web. */
export function draftFiles(docs: Record<string, Doc>): Record<string, string> {
  return Object.fromEntries(
    Object.values(docs)
      .filter((doc) => doc.path.endsWith('.json') && !doc.deleted)
      // En producción lo publicado puede no estar desplegado todavía: se manda siempre.
      .filter((doc) => isDirty(doc) || state.session.mode === 'github')
      .map((doc) => [doc.path, serializeDoc(doc)])
  );
}

export function countChanges(current: State): number {
  return (
    Object.values(current.docs).filter(isDirty).length +
    Object.keys(current.media).length +
    current.removedMedia.length
  );
}

/* ---------- Publicar ---------- */

/** Igual que `computeRev` del servidor. */
async function revOf(content: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  return [...new Uint8Array(hash).slice(0, 8)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function publishAll(message: string, force: boolean): Promise<void> {
  const dirty = Object.values(state.docs).filter(isDirty);
  const { media, removedMedia } = state;
  const operations: FileChangeOperation[] = [
    ...Object.values(media).map((item) => ({
      action: 'upsert' as const,
      path: item.path,
      content: item.base64,
      encoding: 'base64' as const,
    })),
    ...removedMedia.map((path) => ({ action: 'delete' as const, path })),
    ...dirty.map((doc) => ({
      action: doc.deleted ? ('delete' as const) : ('upsert' as const),
      path: doc.path,
      ...(doc.deleted ? {} : { content: serializeDoc(doc) }),
      ...(force ? {} : { expectedRev: doc.rev }),
    })),
  ];
  // Lo lee `admin-extensions` para que el panel no se recargue en desarrollo.
  Object.assign(window, { __ASTROMELEON_PUBLISHED_AT__: Date.now() });
  await api.publish(operations, message);

  const revs = new Map(
    await Promise.all(
      dirty.map(async (doc): Promise<[string, string]> => [doc.key, await revOf(serializeDoc(doc))])
    )
  );
  // Lo que se haya tocado mientras se publicaba sigue siendo un borrador.
  const deploysLater = state.session.mode === 'github';
  const docs = { ...state.docs };
  for (const sent of dirty) {
    const current = docs[sent.key];
    if (!current) continue;
    if (sent.deleted) delete docs[sent.key];
    else {
      docs[sent.key] = {
        ...current,
        published: sent.draft,
        rev: revs.get(sent.key) ?? sent.rev,
        ...(deploysLater ? { deployed: deployedContent(current) } : {}),
      };
    }
  }
  setState({
    docs,
    media: Object.fromEntries(Object.entries(state.media).filter(([url]) => !media[url])),
    ...(deploysLater ? { recentMedia: { ...state.recentMedia, ...media } } : {}),
    removedMedia: state.removedMedia.filter((path) => !removedMedia.includes(path)),
    publishCount: state.publishCount + 1,
  });
  persistNow();
}
