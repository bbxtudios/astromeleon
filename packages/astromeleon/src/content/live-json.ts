import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Borradores activos durante el render de una vista previa: ruta del archivo → JSON en texto.
 * AsyncLocalStorage garantiza que un borrador no se filtre a otra petición simultánea.
 */
type DraftFiles = ReadonlyMap<string, string>;

interface GlobalWithDrafts {
  __ASTROMELEON_DRAFTS__?: AsyncLocalStorage<DraftFiles>;
}

// El middleware y los JSON de la web pueden acabar en bundles distintos; comparten la instancia.
const shared = globalThis as unknown as GlobalWithDrafts;
const drafts = (shared.__ASTROMELEON_DRAFTS__ ??= new AsyncLocalStorage<DraftFiles>());

export function runWithDrafts<T>(files: DraftFiles, callback: () => Promise<T>): Promise<T> {
  return drafts.run(files, callback);
}

const parsed = new WeakMap<DraftFiles, Map<string, object>>();

function readDraft(path: string): object | null {
  const files = drafts.getStore();
  const raw = files?.get(path);
  if (!files || raw === undefined) return null;
  let cache = parsed.get(files);
  if (!cache) parsed.set(files, (cache = new Map()));
  let value = cache.get(path);
  if (!value) cache.set(path, (value = JSON.parse(raw) as object));
  return value;
}

/**
 * Sustituye al valor que exporta un JSON gestionado por el CMS. Se comporta como el objeto
 * original y solo cambia dentro de una vista previa, así que la web puede importar sus JSON
 * como siempre y no sabe nada del plugin.
 */
export function liveJson<T>(path: string, original: T): T {
  if (original === null || typeof original !== 'object') return original;
  const current = (target: object) => readDraft(path) ?? target;
  return new Proxy(original, {
    get: (target, key) => Reflect.get(current(target), key),
    has: (target, key) => Reflect.has(current(target), key),
    ownKeys: (target) => Reflect.ownKeys(current(target)),
    getOwnPropertyDescriptor: (target, key) =>
      Reflect.getOwnPropertyDescriptor(current(target), key),
  });
}
