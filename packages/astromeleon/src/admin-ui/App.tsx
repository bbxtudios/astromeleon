import { useEffect, useRef, useState } from 'react';
import { VisualEditor } from './editor/VisualEditor.js';
import { MediaLibrary, MediaPickerHost } from './fields/MediaDialog.js';
import { api, basePath, setUnauthorizedHandler, type Session } from './lib/api.js';
import { adminApi, panels } from './lib/extensions.js';
import { useRoute } from './lib/router.js';
import { getState, restoreDrafts, setState, useStore } from './lib/store.js';
import { look } from './lib/theme.js';
import { EmptyState, Loading, Toasts } from './ui/primitives.js';
import { CollectionView } from './views/Collection.js';
import { Dashboard } from './views/Dashboard.js';
import { EntryEditor } from './views/EntryEditor.js';
import { PagesView } from './views/Pages.js';
import { PublishHost } from './views/Publish.js';
import { Screen, Shell } from './views/Shell.js';

type Phase = 'loading' | 'login' | 'ready' | 'error';

export function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const authenticated = useStore((state) => state.session.authenticated);

  const enter = async (session: Session) => {
    setState({ session }, false);
    const config = await api.schema();
    setState({ config }, false);
    await restoreDrafts();
    setPhase('ready');
  };

  useEffect(() => {
    // Los borradores siguen en memoria: al volver a entrar se continúa donde estaba.
    setUnauthorizedHandler(() =>
      setState({ session: { ...getState().session, authenticated: false } }, false)
    );
    const start = async () => {
      const session = await api.session();
      if (session.authenticated) return enter(session);
      setState({ session }, false);
      setPhase('login');
    };
    start().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    });
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        dispatchEvent(new Event('astromeleon:publish'));
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  if (phase === 'loading') return <Loading label="Abriendo el panel…" />;
  if (phase === 'error') {
    return (
      <div className="mx-auto max-w-xl p-8">
        <EmptyState
          title="El panel no pudo arrancar"
          action={<button type="button" className="ap-button" onClick={() => location.reload()}>Reintentar</button>}
        >
          {error}
        </EmptyState>
      </div>
    );
  }
  return (
    <>
      {phase === 'ready' && (
        <>
          <Routes />
          <MediaPickerHost />
          <PublishHost />
        </>
      )}
      {(phase === 'login' || !authenticated) && (
        <Login onLogin={phase === 'login' ? enter : async (session) => setState({ session }, false)} />
      )}
      <Toasts />
    </>
  );
}

function Routes() {
  const [section, id = '', slug = ''] = useRoute();
  if ((section === 'page' || section === 'global') && id) return <VisualEditor kind={section} id={id} />;
  if (section === 'entry' && slug) return <EntryEditor collection={id} slug={slug} />;
  return (
    <Shell>
      {section === undefined ? (
        <Dashboard />
      ) : section === 'pages' ? (
        <PagesView />
      ) : section === 'collection' ? (
        <CollectionView key={id} id={id} />
      ) : section === 'media' ? (
        <Screen title="Medios"><MediaLibrary /></Screen>
      ) : section === 'panel' ? (
        <PanelView key={id} id={id} />
      ) : (
        <Screen title="No encontrado">
          <EmptyState title="Esta sección no existe">Elige otra en el menú.</EmptyState>
        </Screen>
      )}
    </Shell>
  );
}

/** Pantalla propia de la web, definida en `src/cms/panels/<id>.ts`. */
function PanelView({ id }: { id: string }) {
  const panel = panels[id];
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const element = host.current;
    if (!element || !panel) return;
    let instance: { destroy?(): void } | void;
    try {
      instance = panel.mount(element, { api: adminApi });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
    return () => {
      instance?.destroy?.();
      element.replaceChildren();
    };
  }, [panel]);
  return (
    <Screen title={panel?.label ?? 'No encontrado'} description={panel?.description}>
      {!panel && <EmptyState title="Esta pantalla ya no existe" />}
      {error && <EmptyState title="La pantalla falló al abrirse">{error}</EmptyState>}
      <div ref={host} data-panel={id} />
    </Screen>
  );
}

function Login({ onLogin }: { onLogin(session: Session): Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { name, logo } = look.brand ?? {};
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-bg p-6">
      <form
        className="w-full max-w-[340px] space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setBusy(true);
          setError(null);
          api
            .login(String(data.get('email')), String(data.get('password')))
            .then(onLogin)
            .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
            .finally(() => setBusy(false));
        }}
      >
        <div>
          {logo && (
            <img
              src={logo.startsWith('/') ? `${basePath}${logo}` : logo}
              alt=""
              className="mb-5 max-h-14 max-w-48 object-contain"
            />
          )}
          <h1 className="font-heading text-[26px] leading-tight font-semibold">{name}</h1>
          <p className="mt-1 text-muted">Entra para editar la web.</p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="ap-label">Correo</span>
          <input name="email" type="email" autoComplete="username" required autoFocus className="ap-input min-h-11" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="ap-label">Contraseña</span>
          <input name="password" type="password" autoComplete="current-password" required className="ap-input min-h-11" />
        </label>
        {error && <p role="alert" className="text-danger">{error}</p>}
        <button type="submit" className="ap-button ap-button-primary min-h-11 w-full" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
