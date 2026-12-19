import { useEffect, useMemo, useRef, useState } from 'react';
import { setAtPath } from '../../content/block-tree.js';
import type { PreviewClientMessage } from '../../types.js';
import { Canvas, type CanvasHandle, initialViewport, type Viewport } from '../editor/Canvas.js';
import { EditorBar } from '../editor/EditorBar.js';
import { FieldsForm, FieldsFormContext } from '../fields/FieldsForm.js';
import { RichText } from '../fields/RichText.js';
import { buildPreviewState } from '../lib/preview-state.js';
import {
  docKey,
  docTitle,
  deployedContent,
  draftFiles,
  editDoc,
  getState,
  loadDoc,
  redo,
  undo,
  useConfig,
  useStore,
  type Doc,
} from '../lib/store.js';
import { EmptyState, Loading, useAsync } from '../ui/primitives.js';

export function EntryEditor({ collection, slug }: { collection: string; slug: string }) {
  const key = docKey('entry', collection, slug);
  const { error } = useAsync(
    () =>
      Promise.all([
        loadDoc('entry', collection, slug),
        ...Object.keys(getState().config.globals).map((id) => loadDoc('global', id)),
      ]),
    [key]
  );
  const doc = useStore((state) => state.docs[key]);
  if (error && !doc) {
    return <div className="p-8"><EmptyState title="No se pudo abrir">{error}</EmptyState></div>;
  }
  return doc ? <Editor key={key} doc={doc} /> : <Loading />;
}

function Editor({ doc }: { doc: Doc }) {
  const config = useConfig();
  const docs = useStore((state) => state.docs);
  const pendingMedia = useStore((state) => state.media);
  const recentMedia = useStore((state) => state.recentMedia);
  const media = useMemo(() => ({ ...recentMedia, ...pendingMedia }), [recentMedia, pendingMedia]);
  const collection = config.collections[doc.id];
  const canvas = useRef<CanvasHandle>(null);
  const [showPage, setShowPage] = useState(false);
  const [viewport, setViewport] = useState<Viewport>(initialViewport);
  const [focus, setFocus] = useState<{ path: string; nonce: number } | null>(null);
  const context = useMemo(() => ({ focus }), [focus]);

  const fields = collection?.fields ?? {};
  const titleField = collection?.slugField ?? 'title';
  const hasBody = !collection?.hideBody && !doc.path.endsWith('.json');
  const { [titleField]: titleSchema, ...otherFields } = fields;
  const title = String(doc.draft.data[titleField] ?? '');

  const setField = (path: string, value: unknown) =>
    editDoc(doc.key, (content) => ({ ...content, data: setAtPath(content.data, path, value) }), path);
  const setBody = (body: string) =>
    editDoc(doc.key, (content) => (content.body === body ? content : { ...content, body }), 'body');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if ((event.target as Element).closest('[contenteditable], dialog')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo(doc.key);
      else undo(doc.key);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [doc.key]);

  const previewState = useMemo(
    () => buildPreviewState(config, docs, media, doc, true),
    [config, docs, media, doc]
  );
  // Las entradas Markdown las lee Astro al arrancar: su vista previa se actualiza campo a campo.
  const drafts = useMemo(() => (doc.path.endsWith('.json') ? draftFiles(docs) : null), [docs, doc.path]);

  const onMessage = (message: PreviewClientMessage) => {
    if (message.type === 'CMS_INLINE') {
      if (message.scope === 'entry') setField(message.field, message.value);
      else if (message.scope.startsWith('global:')) {
        editDoc(
          message.scope,
          (content) => ({ ...content, data: setAtPath(content.data, message.field, message.value) }),
          message.field
        );
      }
    } else if (message.type === 'CMS_PICK' && message.scope === 'entry' && message.field) {
      const path = message.field;
      setFocus((current) => ({ path, nonce: (current?.nonce ?? 0) + 1 }));
    } else if (message.type === 'CMS_SHORTCUT') {
      if (message.key === 'undo') undo(doc.key);
      else if (message.key === 'redo') redo(doc.key);
      else if (message.key === 'save') dispatchEvent(new Event('astromeleon:publish'));
    }
  };

  const form = (exclude: boolean) => (
    <FieldsFormContext value={context}>
      <FieldsForm
        fields={exclude ? otherFields : fields}
        data={doc.draft.data}
        onChange={(key, value) => setField(key, value)}
      />
    </FieldsFormContext>
  );

  return (
    <div className="flex h-full flex-col">
      <EditorBar
        title={docTitle(doc)}
        doc={doc}
        backTo={`#/collection/${doc.id}`}
        {...(showPage ? { viewport, onViewport: setViewport } : {})}
      >
        {doc.previewPath && (
          <button type="button" className="ap-button mr-1" aria-pressed={showPage} onClick={() => setShowPage(!showPage)}>
            {showPage ? 'Volver a escribir' : 'Ver en la página'}
          </button>
        )}
      </EditorBar>
      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
        <main className="min-w-0 flex-1 overflow-y-auto max-lg:flex-none">
          {showPage && doc.previewPath ? (
            <div className="h-full max-lg:h-[70vh]">
              <Canvas
                ref={canvas}
                path={doc.previewPath}
                isLive={deployedContent(doc) !== null}
                state={previewState}
                drafts={drafts}
                viewport={viewport}
                onMessage={onMessage}
              />
            </div>
          ) : (
            <div className="mx-auto max-w-[780px] px-8 py-9 max-md:px-4">
              {hasBody ? (
                <>
                  <textarea
                    aria-label={titleSchema?.label ?? 'Título'}
                    placeholder={titleSchema?.label ?? 'Título'}
                    rows={1}
                    className="mb-6 block w-full resize-none overflow-hidden bg-transparent font-heading text-[32px] leading-tight font-semibold outline-none field-sizing-content placeholder:text-muted"
                    value={title}
                    onChange={(event) => setField(titleField, event.target.value.replace(/\n/g, ' '))}
                  />
                  <RichText format="markdown" label="Contenido" value={doc.draft.body} onChange={setBody} />
                </>
              ) : (
                form(false)
              )}
            </div>
          )}
        </main>
        {(hasBody || showPage) && (
          <aside aria-label="Datos" className="w-[340px] flex-none overflow-y-auto border-l border-line bg-surface p-4 max-lg:w-full max-lg:border-t max-lg:border-l-0">
            {form(hasBody && !showPage)}
          </aside>
        )}
      </div>
    </div>
  );
}
