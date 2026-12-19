import { ArrowRight, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, basePath } from '../lib/api.js';
import { describeTarget } from '../lib/nav.js';
import { docTitle, isDirty, useConfig, useStore, type Doc } from '../lib/store.js';
import { Icon } from '../ui/icons.js';
import { useAsync } from '../ui/primitives.js';
import { Screen } from './Shell.js';

const hrefOf = (doc: Doc) => `#/${doc.key.replace(':', '/')}`;

/** La web tal cual está publicada, en pequeño. */
function SiteThumbnail({ path }: { path: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(entry.contentRect.width / 1280);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden className="aspect-16/9 overflow-hidden bg-canvas">
      <iframe
        title=""
        tabIndex={-1}
        loading="lazy"
        src={`${basePath}${path}`}
        className="pointer-events-none h-[740px] w-[1300px] origin-top-left"
        style={{ transform: `scale(${scale})` }}
      />
    </div>
  );
}

export function Dashboard() {
  const config = useConfig();
  const docs = useStore((state) => state.docs);
  const { title, message, shortcuts = [] } = config.admin?.dashboard ?? {};
  const publishCount = useStore((state) => state.publishCount);
  const { data: created, error } = useAsync(
    () => (config.dynamicPages ? api.pages() : Promise.resolve([])),
    [publishCount]
  );
  const pages = [
    ...Object.entries(config.pages).map(([id, page]) => ({ id, icon: 'file', ...page })),
    ...(created ?? [])
      .filter((page) => page.published)
      .map((page) => ({ id: page.id, label: page.title, previewPath: page.previewPath, icon: 'file', description: undefined })),
  ];
  const [first, ...others] = pages;
  const changes = Object.values(docs).filter(isDirty);
  const suggested = shortcuts.length
    ? shortcuts.map((shortcut) => ({ ...describeTarget(config, shortcut.target), ...shortcut }))
    : [
        ...Object.keys(config.collections).map((id) => `collection:${id}`),
        ...Object.keys(config.globals).map((id) => `global:${id}`),
      ]
        .map((target) => describeTarget(config, target))
        .filter((item) => item !== null)
        .map((item) => ({ ...item, description: undefined }));

  return (
    <Screen title={title ?? config.admin?.brand?.name ?? config.siteName} description={message}>
      <div className="grid grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)] items-start gap-6 max-lg:grid-cols-1">
        {first && (
          <section aria-label="Páginas" className="ap-card overflow-hidden">
            <a href={`#/page/${first.id}`} className="group block">
              <SiteThumbnail path={first.previewPath} />
              <span className="flex items-center gap-3 border-t border-line px-5 py-4">
                <span className="mr-auto">
                  <span className="block text-base font-semibold">{first.label}</span>
                  <span className="ap-hint">{first.description ?? first.previewPath}</span>
                </span>
                <span className="ap-button group-hover:border-muted">
                  <Pencil size={15} aria-hidden /> Editar
                </span>
              </span>
            </a>
            {others.length > 0 && (
              <ul className="divide-y divide-line border-t border-line">
                {others.slice(0, 6).map((page) => (
                  <li key={page.id}>
                    <a href={`#/page/${page.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-raised/60">
                      <span className="text-muted"><Icon name={page.icon} fallback="file" size={17} /></span>
                      <span className="mr-auto">{page.label}</span>
                      <span className="ap-hint">{page.previewPath}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {!first && (created || error) && (
          <section aria-label="Tu web" className="ap-card overflow-hidden">
            <SiteThumbnail path="/" />
            {config.dynamicPages && (
              <div className="flex items-center gap-3 border-t border-line px-5 py-4">
                <p className="mr-auto">Todavía no has creado ninguna página desde aquí.</p>
                <a href="#/pages" className="ap-button">Ir a Páginas</a>
              </div>
            )}
          </section>
        )}
        <div className="space-y-6">
          {changes.length > 0 && (
            <section>
              <h2 className="mb-2 text-[15px] font-semibold">Sin publicar</h2>
              <ul className="ap-card divide-y divide-line">
                {changes.map((doc) => (
                  <li key={doc.key}>
                    <a href={hrefOf(doc)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-raised/60">
                      <span className="mr-auto truncate">{docTitle(doc)}</span>
                      <span className={doc.deleted ? 'text-[13px] text-danger' : 'ap-hint'}>
                        {doc.deleted ? 'Se borrará' : doc.published ? 'Modificado' : 'Nuevo'}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {suggested.length > 0 && (
            <section>
              <h2 className="mb-2 text-[15px] font-semibold">Ir directo a</h2>
              <ul className="ap-card divide-y divide-line">
                {suggested.map((item) => (
                  <li key={item.target}>
                    <a href={item.href ?? '#/'} className="group flex items-center gap-3.5 px-4 py-3 hover:bg-raised/60">
                      <span className="text-accent"><Icon name={item.icon} size={19} /></span>
                      <span className="mr-auto min-w-0">
                        <span className="block font-medium">{item.label}</span>
                        {item.description && <span className="ap-hint block">{item.description}</span>}
                      </span>
                      <ArrowRight size={16} aria-hidden className="flex-none text-muted group-hover:text-fg" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </Screen>
  );
}
