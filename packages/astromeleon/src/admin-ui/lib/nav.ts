import type { CmsConfig } from '../../types.js';
import { panels } from './extensions.js';

export interface NavItem {
  /** 'page:home', 'global:ajustes', 'collection:blog', 'panel:x', 'pages' o 'media'. */
  target: string;
  label: string;
  icon: string;
  href: string;
}

export function describeTarget(config: CmsConfig, target: string): NavItem | null {
  const [kind = '', id = ''] = target.split(':');
  const href = `#/${target === 'home' ? '' : target.replace(':', '/')}`;
  const item = (label: string | undefined, icon: string): NavItem | null =>
    label === undefined ? null : { target, label, icon, href };
  switch (kind) {
    case 'home':
      return item('Inicio', 'home');
    case 'pages':
      return item(config.dynamicPages?.label ?? 'Páginas', 'file');
    case 'media':
      return item('Medios', 'images');
    case 'page':
      return item(config.pages[id]?.label, config.pages[id]?.icon ?? 'file');
    case 'global':
      return item(config.globals[id]?.label, config.globals[id]?.icon ?? 'settings');
    case 'collection':
      return item(config.collections[id]?.label, config.collections[id]?.icon ?? 'folder');
    case 'panel':
      return item(panels[id]?.label, panels[id]?.icon ?? 'puzzle');
    default:
      return null;
  }
}

/** El menú declarado por la web; lo que no nombra se añade al final para que nada se pierda. */
export function buildNav(config: CmsConfig): Array<{ label?: string; items: NavItem[] }> {
  const describe = (targets: ReadonlyArray<string>) =>
    targets.map((target) => describeTarget(config, target)).filter((item) => item !== null);
  const declared = (config.admin?.nav ?? []).map((group) => ({
    ...(group.label ? { label: group.label } : {}),
    items: describe(group.items),
  }));
  const used = new Set(declared.flatMap((group) => group.items.map((item) => item.target)));
  const rest = (targets: string[]) => describe(targets.filter((target) => !used.has(target)));
  const hasPages = Object.keys(config.pages).length > 0 || Boolean(config.dynamicPages);
  // Si el menú ya lleva cada página por su nombre, la lista general sobra.
  const listsEveryPage =
    !config.dynamicPages && Object.keys(config.pages).every((id) => used.has(`page:${id}`));

  return [
    { items: rest(['home']) },
    ...declared,
    {
      items: rest([
        ...(hasPages && !listsEveryPage ? ['pages'] : []),
        ...Object.keys(config.collections).map((id) => `collection:${id}`),
        ...Object.keys(panels).map((id) => `panel:${id}`),
        'media',
      ]),
    },
    {
      label: 'Toda la web',
      items: rest(Object.keys(config.globals).map((id) => `global:${id}`)),
    },
  ].filter((group) => group.items.length > 0);
}
