import { useSyncExternalStore } from 'react';

/** Navegación por hash, porque el panel es una página estática: '#/page/home'. */
export function go(target: string): void {
  location.hash = target === 'home' ? '/' : `/${target.replace(':', '/')}`;
}

const parse = () =>
  location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);

let current = parse();
const listeners = new Set<() => void>();
addEventListener('hashchange', () => {
  current = parse();
  listeners.forEach((listener) => listener());
});

export function useRoute(): string[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current
  );
}
