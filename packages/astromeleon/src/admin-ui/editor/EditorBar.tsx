import { ArrowLeft, ExternalLink, Monitor, Redo2, Smartphone, Tablet, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { basePath } from '../lib/api.js';
import { isDirty, redo, undo, useStore, type Doc } from '../lib/store.js';
import { IconButton } from '../ui/primitives.js';
import { PublishButton } from '../views/Publish.js';
import type { Viewport } from './Canvas.js';

const VIEWPORTS = [
  { id: 'desktop', label: 'Ordenador', icon: Monitor },
  { id: 'tablet', label: 'Tableta', icon: Tablet },
  { id: 'mobile', label: 'Móvil', icon: Smartphone },
] as const;

export function EditorBar({
  title,
  doc,
  activeKey = doc.key,
  viewport,
  onViewport,
  backTo = '#/',
  children,
}: {
  title: string;
  doc: Doc;
  /** Documento sobre el que actúan deshacer y rehacer. */
  activeKey?: string;
  viewport?: Viewport;
  onViewport?(viewport: Viewport): void;
  backTo?: string;
  children?: ReactNode;
}) {
  const active = useStore((state) => state.docs[activeKey]) ?? doc;
  const status = !doc.published
    ? 'Sin publicar'
    : isDirty(doc)
      ? 'Cambios sin publicar'
      : 'Publicado';
  return (
    <header className="flex h-14 flex-none items-center gap-1 border-b border-line bg-surface px-2">
      <a href={backTo} aria-label="Volver" title="Volver" className="ap-icon-button">
        <ArrowLeft size={18} />
      </a>
      <div className="mr-auto min-w-0 px-2">
        <h1 className="truncate text-[15px] leading-tight font-semibold">{title}</h1>
        <p className="ap-hint truncate leading-tight">{status}</p>
      </div>
      <IconButton
        label="Deshacer (Ctrl+Z)"
        disabled={active.past.length === 0}
        onClick={() => undo(activeKey)}
      >
        <Undo2 size={18} />
      </IconButton>
      <IconButton
        label="Rehacer (Ctrl+Mayús+Z)"
        disabled={active.future.length === 0}
        onClick={() => redo(activeKey)}
      >
        <Redo2 size={18} />
      </IconButton>
      {viewport && onViewport && (
        <div
          role="group"
          aria-label="Tamaño de pantalla"
          className="mx-2 flex border-x border-line px-2 max-md:hidden"
        >
          {VIEWPORTS.map((item) => (
            <IconButton
              key={item.id}
              label={item.label}
              pressed={viewport === item.id}
              onClick={() => onViewport(item.id)}
            >
              <item.icon size={18} />
            </IconButton>
          ))}
        </div>
      )}
      {children}
      {doc.published && doc.previewPath && (
        <a
          href={`${basePath}${doc.previewPath}`}
          target="_blank"
          rel="noopener"
          aria-label="Ver en la web"
          title="Ver en la web"
          className="ap-icon-button mr-1 max-sm:hidden"
        >
          <ExternalLink size={18} />
        </a>
      )}
      <PublishButton />
    </header>
  );
}
