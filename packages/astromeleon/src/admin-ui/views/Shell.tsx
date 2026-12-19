import { ExternalLink, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api, basePath } from '../lib/api.js';
import { buildNav } from '../lib/nav.js';
import { useRoute } from '../lib/router.js';
import { setState, useConfig, useStore } from '../lib/store.js';
import { toggleTheme, useTheme } from '../lib/theme.js';
import { Icon } from '../ui/icons.js';
import { IconButton, cx } from '../ui/primitives.js';
import { PublishButton } from './Publish.js';

export function Brand({ className }: { className?: string }) {
  const { siteName, admin } = useConfig();
  const { name = siteName, logo, tagline } = admin?.brand ?? {};
  return (
    <span className={cx('flex min-w-0 items-center gap-3', className)}>
      {logo && (
        <img
          src={logo.startsWith('/') ? `${basePath}${logo}` : logo}
          alt=""
          className="max-h-9 max-w-24 flex-none object-contain"
        />
      )}
      <span className="min-w-0">
        <span className="block truncate font-heading text-[15px] leading-tight font-semibold">{name}</span>
        {tagline && <span className="ap-hint block truncate leading-tight">{tagline}</span>}
      </span>
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const config = useConfig();
  const session = useStore((state) => state.session);
  const theme = useTheme();
  const route = useRoute();
  const current = route.length === 0 ? 'home' : route.slice(0, 2).join(':');
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [route]);

  return (
    <div className="flex h-full max-md:flex-col">
      <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2 md:hidden">
        <IconButton label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={19} /> : <Menu size={19} />}
        </IconButton>
        <Brand className="mr-auto" />
        <PublishButton />
      </div>
      <div
        className={cx(
          'flex w-[236px] flex-none flex-col border-r border-line bg-surface max-md:w-full max-md:border-r-0 max-md:border-b',
          !menuOpen && 'max-md:hidden'
        )}
      >
        <a href="#/" className="flex h-16 items-center px-5 max-md:hidden">
          <Brand />
        </a>
        <nav aria-label="Secciones" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-3">
          {buildNav(config).map((group, index) => (
            <div key={group.label ?? index}>
              {group.label && <h2 className="mb-1.5 px-2.5 text-[12.5px] font-medium text-muted">{group.label}</h2>}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isCurrent = item.target === current;
                  return (
                    <li key={item.target}>
                      <a
                        href={item.href}
                        aria-current={isCurrent ? 'page' : undefined}
                        className={cx(
                          'flex items-center gap-3 rounded-ap px-2.5 py-2 text-[14px]',
                          isCurrent ? 'bg-raised font-medium text-fg' : 'text-muted hover:bg-raised/60 hover:text-fg'
                        )}
                      >
                        <span className={isCurrent ? 'text-accent' : undefined}>
                          <Icon name={item.icon} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-0.5 border-t border-line p-2">
          <a href={`${basePath}/`} target="_blank" rel="noopener" className="ap-button ap-button-quiet mr-auto px-2.5! text-[13px]!">
            <ExternalLink size={16} aria-hidden /> Ver la web
          </a>
          <IconButton label={theme === 'dark' ? 'Panel claro' : 'Panel oscuro'} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </IconButton>
          {session.mode === 'github' && (
            <IconButton
              label={`Cerrar sesión${session.email ? ` de ${session.email}` : ''}`}
              onClick={async () => {
                await api.logout().catch(() => undefined);
                setState({ session: { ...session, authenticated: false } }, false);
              }}
            >
              <LogOut size={17} />
            </IconButton>
          )}
        </div>
      </div>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}

/** Cabecera común de las pantallas. */
export function Screen({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-8 py-7 max-md:px-4 max-md:py-5">
      <header className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[22px] leading-tight font-semibold">{title}</h1>
          {description && <p className="mt-1 max-w-[65ch] text-muted">{description}</p>}
        </div>
        {actions}
        <span className="max-md:hidden">
          <PublishButton />
        </span>
      </header>
      {children}
    </div>
  );
}
