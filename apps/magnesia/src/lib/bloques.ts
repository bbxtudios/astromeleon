import type { Circuit, Hold, Sector } from './wall';

export interface Bloque {
  slug: string;
  name: string;
  circuit: Circuit;
  sector: Sector;
  setter: string;
  date: string;
  notes: string;
  active: boolean;
  holds: Hold[];
}

const files = import.meta.glob<{ default: Omit<Bloque, 'slug'> }>('../data/bloques/*.json', {
  eager: true,
});

/** Bloques que siguen en la pared, los más recientes primero. */
export function getBloques(): Bloque[] {
  return Object.entries(files)
    .map(([file, module]) => ({
      ...module.default,
      slug: file.slice(file.lastIndexOf('/') + 1).replace('.json', ''),
    }))
    .filter((bloque) => bloque.active)
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'es'));
}

const long = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const formatDate = (date: string) => long.format(new Date(`${date}T00:00:00Z`));
