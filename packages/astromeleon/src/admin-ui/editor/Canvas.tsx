import { TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { PreviewClientMessage, PreviewMessage, PreviewState } from '../../types.js';
import { adminPath, basePath, renderPage } from '../lib/api.js';
import { getState } from '../lib/store.js';
import { Loading } from '../ui/primitives.js';

export type Viewport = 'desktop' | 'tablet' | 'mobile';
/** En un móvil, la vista de ordenador sale tan reducida que no se lee. */
export const initialViewport = (): Viewport => (innerWidth < 768 ? 'mobile' : 'desktop');
const WIDTHS: Record<Viewport, number> = { desktop: 1280, tablet: 820, mobile: 390 };

export interface CanvasHandle {
  send(message: PreviewMessage): void;
  /** Coordenadas de la ventana del panel → de la página, o null si están fuera. */
  toPage(x: number, y: number): { x: number; y: number } | null;
}

/**
 * La página real dentro de un iframe. Cada cambio se pinta en el servidor con los borradores y
 * el resultado se aplica sobre la página ya abierta.
 */
export function Canvas({
  ref,
  path,
  isLive,
  state,
  drafts,
  viewport,
  onMessage,
}: {
  ref?: Ref<CanvasHandle>;
  path: string;
  /** La página ya existe en la web. Si no, se parte de otra y se sustituye su contenido. */
  isLive: boolean;
  state: Omit<PreviewState, 'rendered'>;
  /** Archivos en borrador; null si el servidor no puede pintar este contenido. */
  drafts: Record<string, string> | null;
  viewport: Viewport;
  onMessage(message: PreviewClientMessage): void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(0);
  const [useFallback, setUseFallback] = useState(!isLive);
  const [rendered, setRendered] = useState(drafts !== null);
  const [error, setError] = useState<string | null>(null);

  const handler = useRef(onMessage);
  handler.current = onMessage;

  const send = useCallback((message: PreviewMessage) => {
    frame.current?.contentWindow?.postMessage(message, location.origin);
  }, []);

  const width = Math.max(WIDTHS[viewport], viewport === 'desktop' ? size.width : 0);
  const scale = size.width ? Math.min(1, size.width / width) : 1;

  useImperativeHandle(
    ref,
    () => ({
      send,
      toPage(x, y) {
        const rect = frame.current?.getBoundingClientRect();
        if (!rect || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
        return { x: (x - rect.left) / scale, y: (y - rect.top) / scale };
      },
    }),
    [send, scale]
  );

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const listener = (event: MessageEvent<PreviewClientMessage>) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'CMS_READY') setReady((count) => count + 1);
      handler.current(event.data);
    };
    addEventListener('message', listener);
    return () => removeEventListener('message', listener);
  }, []);

  // Publicada pero aún sin desplegar: la dirección no existe todavía.
  useEffect(() => {
    if (ready > 0 || useFallback) return;
    const timer = setTimeout(() => setUseFallback(true), 10_000);
    return () => clearTimeout(timer);
  }, [ready, useFallback]);

  useEffect(() => {
    if (ready > 0) send({ type: 'CMS_STATE', state: { ...state, rendered } });
  }, [ready, state, rendered, send]);

  const draftsKey = drafts ? JSON.stringify(drafts) : null;
  /** Número de carga del iframe sobre la que ya se aplicó HTML. */
  const renderedFor = useRef(0);
  useEffect(() => {
    if (ready === 0 || draftsKey === null) return;
    const isFirst = renderedFor.current !== ready;
    // Sin cambios, la página abierta ya es la correcta. En producción puede llevar un despliegue
    // de retraso respecto al repositorio, así que se pinta igualmente.
    if (isFirst && draftsKey === '{}' && !useFallback && getState().session.mode === 'local') return;
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const drafted = JSON.parse(draftsKey) as Record<string, string>;
          const result = await renderPage(path, drafted, controller.signal);
          if (controller.signal.aborted) return;
          if ('html' in result) {
            renderedFor.current = ready;
            setRendered(true);
            setError(null);
            send({ type: 'CMS_HTML', html: result.html });
          } else {
            if (result.fatal) setRendered(false);
            setError(result.error || null);
          }
        } catch (err: unknown) {
          if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
        }
      },
      isFirst ? 0 : 180
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draftsKey, path, ready, useFallback, send]);

  /**
   * El script del editor se añade desde aquí, no desde la web: así ninguna página pública
   * delata que hay un panel ni dónde está.
   */
  const addBridge = () => {
    const page = frame.current?.contentWindow;
    if (!page?.location.search.includes('cms_preview=1')) return;
    const [navigation] = page.performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    if (navigation?.responseStatus === 404 && !useFallback) return setUseFallback(true);
    const script = page.document.createElement('script');
    script.type = 'module';
    script.src = `${adminPath}/_assets/preview-bridge.js`;
    page.document.head.append(script);
  };

  const fallbackPath =
    Object.values(getState().config.pages).find((page) => page.previewPath !== path)?.previewPath ?? '/';
  const source = `${basePath}${useFallback ? fallbackPath : path}?cms_preview=1`;
  const cannotShow = useFallback && (!rendered || drafts === null);

  return (
    <div ref={area} className="relative grid h-full min-w-0 justify-center overflow-hidden bg-canvas">
      <div style={{ width: width * scale, height: size.height }} className="overflow-hidden bg-white">
        <iframe
          key={source}
          ref={frame}
          title="Vista de la página"
          src={source}
          onLoad={addBridge}
          style={{
            width,
            height: size.height / scale,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
          }}
          className={cannotShow ? 'invisible' : undefined}
        />
      </div>
      {ready === 0 && !cannotShow && (
        <div className="absolute inset-0 bg-canvas">
          <Loading label="Abriendo la página…" />
        </div>
      )}
      {cannotShow && (
        <div className="absolute inset-0 grid place-items-center bg-canvas p-8">
          <div className="max-w-[44ch] text-center">
            <h2 className="text-base font-semibold">Todavía no se puede ver</h2>
            <p className="mt-1 text-muted">
              Aparecerá en la web cuando la publiques. Mientras, puedes editar su contenido aquí al lado.
            </p>
          </div>
        </div>
      )}
      {error && !cannotShow && (
        <p
          role="status"
          className="ap-card absolute bottom-4 left-1/2 flex w-max max-w-[90%] -translate-x-1/2 items-center gap-2.5 px-4 py-2.5 text-[13px] shadow-xl"
        >
          <TriangleAlert size={16} aria-hidden className="flex-none text-warning" />
          <span>
            La página no se pudo pintar con estos cambios. <span className="text-muted">{error}</span>
          </span>
        </p>
      )}
    </div>
  );
}
