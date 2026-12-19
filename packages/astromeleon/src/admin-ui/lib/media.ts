import type { MediaAsset } from '../../types.js';
import { api, basePath } from './api.js';
import { getState, setState, useStore, type PendingMedia } from './store.js';

const MAX_SIDE = 2200;
const blobUrls = new Map<string, string>();

function blobUrl(item: PendingMedia): string {
  const key = `${item.publicUrl}:${item.size}`;
  let url = blobUrls.get(key);
  if (!url) {
    const bytes = Uint8Array.from(atob(item.base64), (char) => char.charCodeAt(0));
    url = URL.createObjectURL(new Blob([bytes], { type: item.mime }));
    blobUrls.set(key, url);
  }
  return url;
}

/** Imágenes sin publicar: URL pública → URL temporal. */
export function pendingMediaUrls(media: Record<string, PendingMedia>): Record<string, string> {
  return Object.fromEntries(Object.values(media).map((item) => [item.publicUrl, blobUrl(item)]));
}

const remoteUrls = new Map<string, string>();
export function rememberPreviewUrls(assets: MediaAsset[]): void {
  for (const asset of assets) {
    if (asset.previewUrl) remoteUrls.set(asset.publicUrl, asset.previewUrl);
  }
}

let listed: Promise<void> | undefined;
/** Dirección alternativa de una imagen publicada que la web desplegada todavía no tiene. */
export async function fallbackMediaUrl(url: string): Promise<string | undefined> {
  if (!remoteUrls.has(url) && getState().session.mode === 'github') {
    await (listed ??= api.media().then(rememberPreviewUrls).catch(() => undefined));
  }
  return remoteUrls.get(url);
}

export function useMediaUrl(url: string): string {
  const pending = useStore((state) => state.media[url] ?? state.recentMedia[url]);
  if (pending) return blobUrl(pending);
  return url.startsWith('/') ? `${basePath}${url}` : url;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(blob);
  });
}

/** Reduce fotos enormes y las pasa a WebP. Los GIF, SVG y vídeos se dejan como están. */
async function optimize(file: File): Promise<{ blob: Blob; extension: string | null }> {
  const untouched = { blob: file, extension: null };
  if (!/^image\/(jpeg|png)$/.test(file.type)) return untouched;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return untouched;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.84));
  return blob && blob.type === 'image/webp' && blob.size < file.size
    ? { blob, extension: 'webp' }
    : untouched;
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 70)
    .replace(/^-+|-+$/g, '');
}

/** Deja el archivo en borrador y devuelve su URL definitiva. */
export async function uploadFile(file: File, existing: MediaAsset[] = []): Promise<string> {
  const { config } = getState();
  const { blob, extension } = await optimize(file);
  if (blob.size > 20 * 1024 * 1024) throw new Error(`"${file.name}" supera los 20 MB.`);
  const dot = file.name.lastIndexOf('.');
  const ext = extension ?? file.name.slice(dot + 1).toLowerCase();
  if (dot < 1 || !/^(png|jpe?g|webp|avif|gif|svg|ico|mp4|webm|pdf)$/.test(ext)) {
    throw new Error(`"${file.name}" no es un tipo de archivo admitido.`);
  }
  const stem = slugify(file.name.slice(0, dot)) || 'archivo';
  const base64 = await toBase64(blob);
  const taken = new Set([
    ...existing.map((asset) => asset.name),
    ...Object.values(getState().media).map((item) => item.name),
  ]);
  let name = `${stem}.${ext}`;
  for (let copy = 2; taken.has(name); copy++) name = `${stem}-${copy}.${ext}`;
  const publicUrl = `${config.mediaPublicPath}/${name}`;
  const item: PendingMedia = {
    path: `${config.mediaDir}/${name}`,
    publicUrl,
    name,
    base64,
    mime: blob.type || 'application/octet-stream',
    size: blob.size,
  };
  setState({ media: { ...getState().media, [publicUrl]: item } });
  return publicUrl;
}
