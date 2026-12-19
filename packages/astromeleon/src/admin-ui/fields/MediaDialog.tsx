import { FileText, Search, Trash2, Undo2, Upload } from 'lucide-react';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { MediaAsset } from '../../types.js';
import { api } from '../lib/api.js';
import { fallbackMediaUrl, rememberPreviewUrls, uploadFile, useMediaUrl } from '../lib/media.js';
import { getState, notify, setState, useStore } from '../lib/store.js';
import { Dialog, EmptyState, IconButton, Loading, cx, useAsync } from '../ui/primitives.js';

export const isImage = (url: string) => /\.(png|jpe?g|webp|avif|gif|svg|ico)$/i.test(url.split('?')[0] ?? '');
const isVideo = (url: string) => /\.(mp4|webm)$/i.test(url);

export function MediaThumb({ url, className }: { url: string; className?: string }) {
  const src = useMediaUrl(url);
  if (isVideo(url)) return <video src={src} muted className={className} />;
  if (url !== '' && !isImage(url) && !/^https?:/.test(url)) {
    return (
      <span className={cx('grid place-items-center text-muted', className)}>
        <FileText size={26} aria-hidden />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={className}
      onError={async ({ currentTarget: image }) => {
        const fallback = await fallbackMediaUrl(url);
        if (fallback && image.src !== fallback) image.src = fallback;
      }}
    />
  );
}

function formatSize(bytes: number | undefined): string {
  if (!bytes) return '';
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toLocaleString('es', { maximumFractionDigits: 1 })} MB`;
}

async function uploadAll(files: Iterable<File>, existing: MediaAsset[]): Promise<string[]> {
  const urls: string[] = [];
  for (const file of files) {
    try {
      urls.push(await uploadFile(file, existing));
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  }
  return urls;
}

/** Biblioteca de medios: la misma en la pantalla propia y en el selector de los campos. */
export function MediaLibrary({ onPick }: { onPick?(url: string): void }) {
  const publishCount = useStore((state) => state.publishCount);
  const pending = useStore((state) => state.media);
  const removed = useStore((state) => state.removedMedia);
  const [search, setSearch] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { data, error } = useAsync(async () => {
    const assets = await api.media();
    rememberPreviewUrls(assets);
    return assets;
  }, [publishCount]);

  if (error) return <EmptyState title="No se pudo abrir la biblioteca">{error}</EmptyState>;
  if (!data) return <Loading />;

  const drafts = Object.values(pending).map((item) => ({ ...item, isDraft: true }));
  const assets = [...drafts, ...data.map((item) => ({ ...item, isDraft: false }))].filter((item) =>
    item.name.toLowerCase().includes(search.trim().toLowerCase())
  );
  const upload = async (files: Iterable<File>) => {
    const urls = await uploadAll(files, data);
    if (onPick && urls.length === 1 && urls[0]) onPick(urls[0]);
  };

  return (
    <div
      className={cx('flex flex-col gap-4 rounded-ap-lg', dragging && 'outline-2 outline-offset-4 outline-accent outline-dashed')}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void upload(event.dataTransfer.files);
      }}
    >
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-48 flex-1">
          <Search size={16} aria-hidden className="absolute top-2.5 left-3 text-muted" />
          <input
            type="search"
            className="ap-input pl-9!"
            placeholder="Buscar por nombre"
            aria-label="Buscar por nombre"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <button type="button" className="ap-button ap-button-primary" onClick={() => input.current?.click()}>
          <Upload size={16} aria-hidden /> Subir archivos
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept="image/*,video/mp4,video/webm,application/pdf"
          onChange={(event) => {
            void upload([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
      </div>

      {assets.length === 0 ? (
        <EmptyState title={search ? 'Nada con ese nombre' : 'Aún no hay archivos'}>
          {search ? 'Prueba con otra palabra.' : 'Arrastra aquí tus fotos o pulsa «Subir archivos». Se reducen solas para que la web cargue rápido.'}
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          {assets.map((asset) => {
            const isRemoved = removed.includes(asset.path);
            return (
              <li key={asset.publicUrl} className={cx('group relative', isRemoved && 'opacity-40')}>
                <button
                  type="button"
                  disabled={!onPick || isRemoved}
                  onClick={() => onPick?.(asset.publicUrl)}
                  aria-label={`Usar ${asset.name}`}
                  className="ap-checker block aspect-4/3 w-full overflow-hidden rounded-ap border border-line not-disabled:hover:border-accent disabled:cursor-default"
                >
                  <MediaThumb url={asset.publicUrl} className="size-full object-contain" />
                </button>
                <p className="mt-1.5 truncate text-[12.5px]" title={asset.name}>
                  {asset.name}
                </p>
                <p className="ap-hint">
                  {isRemoved ? 'Se borrará al publicar' : asset.isDraft ? 'Sin publicar' : formatSize(asset.size)}
                </p>
                {!onPick && (
                  <IconButton
                    label={isRemoved ? `Recuperar ${asset.name}` : `Borrar ${asset.name}`}
                    className="absolute top-1.5 right-1.5 bg-surface! opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => {
                      if (asset.isDraft) {
                        const { [asset.publicUrl]: _removed, ...media } = getState().media;
                        setState({ media });
                      } else {
                        setState({
                          removedMedia: isRemoved
                            ? removed.filter((path) => path !== asset.path)
                            : [...removed, asset.path],
                        });
                      }
                    }}
                  >
                    {isRemoved ? <Undo2 size={16} /> : <Trash2 size={16} />}
                  </IconButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* Selector que se abre desde cualquier campo, widget o pantalla propia. */
let resolvePicker: ((url: string | null) => void) | null = null;
const listeners = new Set<() => void>();

function settle(url: string | null): void {
  resolvePicker?.(url);
  resolvePicker = null;
  listeners.forEach((listener) => listener());
}

export function openMediaPicker(): Promise<string | null> {
  settle(null);
  return new Promise((resolve) => {
    resolvePicker = resolve;
    listeners.forEach((listener) => listener());
  });
}

export function MediaPickerHost() {
  const isOpen = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => resolvePicker !== null
  );
  return isOpen ? (
    <Dialog wide title="Elegir archivo" onClose={() => settle(null)}>
      <MediaLibrary onPick={settle} />
    </Dialog>
  ) : null;
}
