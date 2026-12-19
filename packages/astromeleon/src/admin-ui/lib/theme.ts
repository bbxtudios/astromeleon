import { useSyncExternalStore } from 'react';
import type { AdminConfig, AdminThemeTokens } from '../../types.js';
import { adminPath } from './api.js';

type Theme = 'dark' | 'light';
const KEY = `astromeleon:theme:${adminPath}`;

const VARIABLES: Record<keyof AdminThemeTokens, string> = {
  accent: '--ap-accent',
  accentText: '--ap-accent-text',
  background: '--ap-bg',
  surface: '--ap-surface',
  surfaceRaised: '--ap-raised',
  text: '--ap-text',
  textMuted: '--ap-muted',
  border: '--ap-border',
};

/** Identidad de la web, disponible antes de iniciar sesión. */
export const look = JSON.parse(
  document.getElementById('astromeleon-admin-root')?.dataset.look ?? '{}'
) as Pick<AdminConfig, 'brand' | 'theme' | 'appearance'>;

let theme: Theme = 'dark';
const listeners = new Set<() => void>();

function setTheme(next: Theme): void {
  theme = next;
  document.documentElement.dataset.apTheme = next;
  listeners.forEach((listener) => listener());
}

const rule = (selector: string, variables: Array<[string, string | undefined]>) => {
  const body = variables
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
  return body ? `${selector}{${body}}` : '';
};

const tokens = (values: AdminThemeTokens | undefined) =>
  Object.entries(values ?? {}).map(([key, value]): [string, string | undefined] => [
    VARIABLES[key as keyof AdminThemeTokens],
    value as string | undefined,
  ]);

/** Aplica la identidad que la web declara en `admin`. */
export function applyTheme({ theme: custom, appearance = 'dark' }: typeof look): void {
  const style = document.createElement('style');
  style.textContent = [
    rule(':root', [
      ['--ap-font', custom?.font],
      ['--ap-heading-font', custom?.headingFont],
      ['--ap-radius', custom?.radius === undefined ? undefined : `${custom.radius}px`],
    ]),
    rule('[data-ap-theme="dark"]', tokens(custom?.dark)),
    rule('[data-ap-theme="light"]', tokens(custom?.light)),
  ].join('\n');
  // Justo tras los estilos del panel: `src/cms/admin.css`, que va después, sigue mandando.
  const base = document.querySelector('link[href$="/_assets/admin.css"]');
  if (base) base.after(style);
  else document.head.append(style);

  const saved = localStorage.getItem(KEY);
  const system = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  setTheme(
    saved === 'dark' || saved === 'light' ? saved : appearance === 'auto' ? system : appearance
  );
}

export function toggleTheme(): void {
  setTheme(theme === 'dark' ? 'light' : 'dark');
  localStorage.setItem(KEY, theme);
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => theme
  );
}
