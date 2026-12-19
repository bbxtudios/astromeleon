import { Undo2 } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError } from '../lib/api.js';
import {
  countChanges,
  discardDoc,
  docTitle,
  getState,
  isDirty,
  notify,
  publishAll,
  reloadDoc,
  setState,
  useConfig,
  useStore,
  type Doc,
} from '../lib/store.js';
import { Dialog, IconButton } from '../ui/primitives.js';

let isOpen = false;
const listeners = new Set<() => void>();
function setOpen(open: boolean): void {
  isOpen = open;
  listeners.forEach((listener) => listener());
}
addEventListener('astromeleon:publish', () => setOpen(true));

export function PublishButton() {
  const count = useStore(countChanges);
  return (
    <button
      type="button"
      className="ap-button ap-button-primary"
      disabled={count === 0}
      onClick={() => setOpen(true)}
    >
      Publicar
      {count > 0 && <span className="tabular-nums opacity-75">{count}</span>}
    </button>
  );
}

export function PublishHost() {
  const open = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => isOpen
  );
  return open ? <PublishDialog onClose={() => setOpen(false)} /> : null;
}

function kindOf(doc: Doc, collections: Record<string, { label: string }>): string {
  if (doc.kind === 'page') return 'Página';
  if (doc.kind === 'global') return 'Toda la web';
  return collections[doc.id]?.label ?? doc.id;
}

function conflictPaths(error: unknown): string[] {
  if (!(error instanceof ApiError) || error.code !== 'STALE_CONTENT') return [];
  const details = error.details as { paths?: unknown } | unknown[] | undefined;
  const paths = Array.isArray(details) ? details : details?.paths;
  return Array.isArray(paths) ? paths.map(String) : [];
}

function PublishDialog({ onClose }: { onClose(): void }) {
  const { collections } = useConfig();
  const docs = useStore((state) => state.docs);
  const media = useStore((state) => state.media);
  const removedMedia = useStore((state) => state.removedMedia);
  const mode = useStore((state) => state.session.mode);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<string[]>([]);

  const dirty = Object.values(docs).filter(isDirty);
  const conflicted = dirty.filter((doc) => conflicts.includes(doc.path));
  const total = useStore(countChanges);

  useEffect(() => {
    if (total === 0 && !busy) onClose();
  }, [total, busy, onClose]);

  const publish = async (force: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const summary = dirty.map(docTitle).slice(0, 3).join(', ');
      await publishAll(message.trim() || `Contenido: ${summary || 'medios'}`, force);
      notify(mode === 'local' ? 'Publicado en los archivos del proyecto.' : 'Publicado. La web se actualizará en un par de minutos.');
      onClose();
    } catch (err: unknown) {
      const paths = conflictPaths(err);
      setConflicts(paths);
      if (paths.length === 0) setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const useCurrent = async () => {
    try {
      await Promise.all(conflicted.map((doc) => reloadDoc(doc.key)));
      setConflicts([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog
      title={conflicted.length > 0 ? 'Alguien lo cambió antes que tú' : 'Publicar cambios'}
      onClose={onClose}
      footer={
        conflicted.length > 0 ? (
          <>
            <button type="button" className="ap-button" disabled={busy} onClick={() => void useCurrent()}>
              Cargar la versión actual
            </button>
            <button type="button" className="ap-button ap-button-danger" disabled={busy} onClick={() => void publish(true)}>
              Publicar la mía encima
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ap-button ap-button-quiet" onClick={onClose}>
              Seguir editando
            </button>
            <button type="button" className="ap-button ap-button-primary" disabled={busy} onClick={() => void publish(false)}>
              {busy ? 'Publicando…' : 'Publicar'}
            </button>
          </>
        )
      }
    >
      {conflicted.length > 0 ? (
        <>
          <p className="mb-4 text-muted">
            Desde que empezaste a editar se ha publicado otra versión de esto. Si cargas la actual
            pierdes tus cambios en ello; si publicas la tuya, la otra se sustituye.
          </p>
          <ul className="divide-y divide-line border-y border-line">
            {conflicted.map((doc) => (
              <li key={doc.key} className="py-2.5 font-medium">{docTitle(doc)}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <ul className="divide-y divide-line border-y border-line">
            {dirty.map((doc) => (
              <li key={doc.key} className="flex items-center gap-3 py-2">
                <div className="mr-auto min-w-0">
                  <p className="truncate font-medium">{docTitle(doc)}</p>
                  <p className="ap-hint">{kindOf(doc, collections)}</p>
                </div>
                <span className={doc.deleted ? 'text-[13px] text-danger' : 'text-[13px] text-muted'}>
                  {doc.deleted ? 'Se borrará' : doc.published ? 'Modificado' : 'Nuevo'}
                </span>
                <IconButton label={`Descartar los cambios de ${docTitle(doc)}`} disabled={busy} onClick={() => discardDoc(doc.key)}>
                  <Undo2 size={16} />
                </IconButton>
              </li>
            ))}
            {Object.values(media).map((item) => (
              <li key={item.publicUrl} className="flex items-center gap-3 py-2">
                <p className="mr-auto truncate">{item.name}</p>
                <span className="text-[13px] text-muted">Archivo nuevo</span>
                <IconButton
                  label={`Quitar ${item.name}`}
                  disabled={busy}
                  onClick={() => {
                    const { [item.publicUrl]: _removed, ...rest } = getState().media;
                    setState({ media: rest });
                  }}
                >
                  <Undo2 size={16} />
                </IconButton>
              </li>
            ))}
            {removedMedia.map((path) => (
              <li key={path} className="flex items-center gap-3 py-2">
                <p className="mr-auto truncate">{path.split('/').at(-1)}</p>
                <span className="text-[13px] text-danger">Se borrará</span>
                <IconButton
                  label={`Conservar ${path}`}
                  disabled={busy}
                  onClick={() => setState({ removedMedia: removedMedia.filter((item) => item !== path) })}
                >
                  <Undo2 size={16} />
                </IconButton>
              </li>
            ))}
          </ul>
          <label className="mt-5 flex flex-col gap-1.5">
            <span className="ap-label">Nota para el historial</span>
            <input
              className="ap-input"
              placeholder="Opcional: nuevos horarios de verano"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && !busy && void publish(false)}
            />
          </label>
        </>
      )}
      {error && <p role="alert" className="mt-4 text-danger">{error}</p>}
    </Dialog>
  );
}
