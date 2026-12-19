import { Plus, SlidersHorizontal, SquareStack } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPageDefinition } from '../../config.js';
import {
  cloneBlock,
  findBlock,
  insertBlock,
  moveBlock,
  removeBlock,
  setAtPath,
  updateBlock,
} from '../../content/block-tree.js';
import type {
  BlockAction,
  BlockInstance,
  BlockTarget,
  PageData,
  PreviewClientMessage,
  PreviewDropTarget,
} from '../../types.js';
import { api, basePath } from '../lib/api.js';
import { allowedIn, createBlock, createId, resolveDropTarget } from '../lib/blocks.js';
import { asPage, buildPreviewState } from '../lib/preview-state.js';
import { go } from '../lib/router.js';
import {
  docKey,
  docTitle,
  deployedContent,
  draftFiles,
  editDoc,
  getState,
  loadDoc,
  redo,
  serializeDoc,
  undo,
  useConfig,
  useStore,
  type Doc,
} from '../lib/store.js';
import { EmptyState, Loading, Tabs, cx, useAsync } from '../ui/primitives.js';
import { AddPanel, type StartDrag } from './AddPanel.js';
import { Canvas, type CanvasHandle, initialViewport, type Viewport } from './Canvas.js';
import { EditorBar } from './EditorBar.js';
import { BlockInspector, GlobalInspector, PageInspector } from './Inspector.js';
import { StructurePanel } from './StructurePanel.js';

/** Siguiente posición visible, saltando los bloques ocultos que no se ven en la página. */
function neighbourIndex(siblings: BlockInstance[], index: number, step: 1 | -1): number | null {
  for (let i = index + step; i >= 0 && i < siblings.length; i += step) {
    if (siblings[i]?._visible !== false) return step === 1 ? i + 1 : i;
  }
  return null;
}

export function VisualEditor({ kind, id }: { kind: 'page' | 'global'; id: string }) {
  const key = docKey(kind, id);
  const { error } = useAsync(
    // Los globales se cargan siempre: la cabecera y el pie también se editan desde la página.
    () =>
      Promise.all([
        loadDoc(kind, id),
        ...Object.keys(getState().config.globals).map((global) => loadDoc('global', global)),
      ]),
    [key]
  );
  const doc = useStore((state) => state.docs[key]);
  if (error && !doc) {
    return (
      <div className="p-8">
        <EmptyState title="No se pudo abrir">{error}</EmptyState>
      </div>
    );
  }
  return doc ? <Editor key={key} doc={doc} /> : <Loading />;
}

interface Selection {
  scope: string;
  field: string | null;
  nonce: number;
}

const mobileButton = 'flex flex-1 items-center justify-center gap-2 py-3 text-[13px]';

function Editor({ doc }: { doc: Doc }) {
  const config = useConfig();
  const docs = useStore((state) => state.docs);
  const pendingMedia = useStore((state) => state.media);
  const recentMedia = useStore((state) => state.recentMedia);
  const media = useMemo(() => ({ ...recentMedia, ...pendingMedia }), [recentMedia, pendingMedia]);
  const page = doc.kind === 'page' ? asPage(doc) : null;
  const rootAllowed = (page && getPageDefinition(config, doc.id)?.allowedBlocks) ?? null;
  const lockStructure = (page && config.pages[doc.id]?.lockStructure) ?? false;
  const hasBlocks =
    page !== null && Object.keys(config.blocks).length > 0 && rootAllowed?.length !== 0;

  const canvas = useRef<CanvasHandle>(null);
  const home = page ? 'page' : `global:${doc.id}`;
  const [selection, setSelection] = useState<Selection>({ scope: home, field: null, nonce: 0 });
  const [viewport, setViewport] = useState<Viewport>(initialViewport);
  const [leftTab, setLeftTab] = useState<'add' | 'tree'>(page?.blocks.length ? 'tree' : 'add');
  const [insertAt, setInsertAt] = useState<BlockTarget | null>(null);
  const [supportsStyles, setSupportsStyles] = useState(false);
  // En pantallas estrechas los paneles laterales se abren de uno en uno.
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null);

  const selectedBlockId = selection.scope.startsWith('block:') ? selection.scope.slice(6) : null;
  const selected =
    page && selectedBlockId ? findBlock(page.blocks, selectedBlockId, config.blocks) : null;
  const globalKey = selection.scope.startsWith('global:') ? selection.scope : null;
  const activeKey = globalKey ?? doc.key;

  const focusScope = (scope: string, field: string | null) =>
    setSelection((current) => ({ scope, field, nonce: current.nonce + 1 }));
  const select = useCallback((scope: string, scroll = false) => {
    focusScope(scope, null);
    canvas.current?.send({ type: 'CMS_SELECT', scope: scope === 'page' ? null : scope, scroll });
  }, []);

  const currentPage = () => asPage(getState().docs[doc.key] ?? doc);
  const editBlocks = (update: (blocks: BlockInstance[]) => BlockInstance[], tag = '') =>
    editDoc(
      doc.key,
      (content) => {
        const data = content.data as unknown as PageData;
        const blocks = update(data.blocks);
        return blocks === data.blocks ? content : { ...content, data: { ...content.data, blocks } };
      },
      tag
    );

  const insert = (
    type: string,
    data: Readonly<Record<string, unknown>> | undefined,
    target: BlockTarget | null
  ) => {
    const current = currentPage();
    const reference =
      selectedBlockId === null ? null : findBlock(current.blocks, selectedBlockId, config.blocks);
    const afterSelected = reference && {
      ...reference.target,
      index: reference.target.index + 1,
    };
    const allowed = afterSelected && allowedIn(config, doc.id, current, afterSelected);
    const destination = target ??
      insertAt ??
      (afterSelected && (!allowed || allowed.includes(type)) ? afterSelected : null) ?? {
        parentId: null,
        field: '',
        index: current.blocks.length,
      };
    const block = createBlock(config, type, data);
    editBlocks((blocks) => insertBlock(blocks, destination, block, config.blocks));
    setInsertAt(null);
    setDrawer(null);
    focusScope(`block:${block._id}`, null);
    // La página tarda un momento en pintarlo; entonces se va hasta él.
    setTimeout(
      () =>
        canvas.current?.send({ type: 'CMS_SELECT', scope: `block:${block._id}`, scroll: true }),
      700
    );
  };

  const move = (blockId: string, target: BlockTarget) =>
    editBlocks((blocks) => moveBlock(blocks, blockId, target, config.blocks));

  const act = (blockId: string, action: BlockAction) => {
    const found = findBlock(currentPage().blocks, blockId, config.blocks);
    if (!found) return;
    if (action === 'parent') {
      select(found.target.parentId ? `block:${found.target.parentId}` : 'page');
      return;
    }
    if (lockStructure || found.block._locked) return;
    switch (action) {
      case 'up':
      case 'down': {
        const step = action === 'up' ? -1 : 1;
        const index = neighbourIndex(found.siblings, found.target.index, step);
        if (index !== null) move(blockId, { ...found.target, index });
        break;
      }
      case 'duplicate': {
        const copy = cloneBlock(found.block, config.blocks, createId);
        const target = { ...found.target, index: found.target.index + 1 };
        editBlocks((blocks) => insertBlock(blocks, target, copy, config.blocks));
        select(`block:${copy._id}`);
        break;
      }
      case 'delete':
        editBlocks((blocks) => removeBlock(blocks, blockId, config.blocks));
        select('page');
        break;
      case 'hide':
        editBlocks((blocks) =>
          updateBlock(
            blocks,
            blockId,
            (block) => ({ ...block, _visible: block._visible === false }),
            config.blocks
          )
        );
        break;
    }
  };

  const setField = (scope: string, path: string, value: unknown) => {
    const tag = `${scope}:${path}`;
    if (scope.startsWith('block:')) {
      editBlocks(
        (blocks) =>
          updateBlock(
            blocks,
            scope.slice(6),
            (block) => ({ ...block, data: setAtPath(block.data, path, value) }),
            config.blocks
          ),
        tag
      );
      return;
    }
    const isGlobal = scope.startsWith('global:');
    editDoc(
      isGlobal ? scope : doc.key,
      (content) => ({
        ...content,
        data: setAtPath(content.data, isGlobal ? path : `fields.${path}`, value),
      }),
      tag
    );
  };

  const openInsert = (target: BlockTarget | null) => {
    if (!target) return;
    setInsertAt(target);
    setLeftTab('add');
    setDrawer('left');
  };

  const dropTarget = useRef<PreviewDropTarget | null>(null);
  const onMessage = (message: PreviewClientMessage) => {
    switch (message.type) {
      case 'CMS_STYLES':
        setSupportsStyles(message.supported);
        break;
      case 'CMS_PICK':
        focusScope(message.scope ?? home, message.field);
        setInsertAt(null);
        break;
      case 'CMS_INLINE':
        setField(message.scope, message.field, message.value);
        break;
      case 'CMS_ACTION':
        act(message.blockId, message.action);
        break;
      case 'CMS_INSERT':
        openInsert(resolveDropTarget(config, currentPage(), message.target));
        break;
      case 'CMS_MOVE': {
        const target = resolveDropTarget(config, currentPage(), message.target);
        if (target) move(message.blockId, target);
        break;
      }
      case 'CMS_DROP_TARGET':
        dropTarget.current = message.target;
        break;
      case 'CMS_NAVIGATE': {
        const path = message.pathname.slice(basePath.length).replace(/\/$/, '') || '/';
        const match = Object.entries(config.pages).find(([, item]) => item.previewPath === path);
        if (match) go(`page:${match[0]}`);
        break;
      }
      case 'CMS_SHORTCUT':
        if (message.key === 'undo') undo(activeKey);
        else if (message.key === 'redo') redo(activeKey);
        else if (message.key === 'save') dispatchEvent(new Event('astromeleon:publish'));
        else focusScope(home, null);
        break;
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if ((event.target as Element).closest('[contenteditable], dialog')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo(activeKey);
      else undo(activeKey);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [activeKey]);

  // Arrastrar una tarjeta desde «Añadir» hasta la página.
  const [drag, setDrag] = useState<{ label: string; x: number; y: number } | null>(null);
  const startDrag: StartDrag = (event, type, label, data) => {
    // Con el dedo ese gesto es desplazar la lista; ahí se añade tocando.
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const origin = { x: event.clientX, y: event.clientY };
    let moving = false;
    const onMove = ({ clientX, clientY }: PointerEvent) => {
      if (!moving && Math.hypot(clientX - origin.x, clientY - origin.y) < 6) return;
      moving = true;
      setDrag({ label, x: clientX, y: clientY });
      const point = canvas.current?.toPage(clientX, clientY);
      if (point) {
        canvas.current?.send({ type: 'CMS_DRAG', ...point, blockType: type });
      } else {
        dropTarget.current = null;
        canvas.current?.send({ type: 'CMS_DRAG_END' });
      }
    };
    const onEnd = (end: PointerEvent) => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onEnd);
      removeEventListener('pointercancel', onEnd);
      if (!moving) return;
      setDrag(null);
      canvas.current?.send({ type: 'CMS_DRAG_END' });
      const drop = dropTarget.current;
      dropTarget.current = null;
      if (end.type !== 'pointerup' || !drop) return;
      const target = resolveDropTarget(config, currentPage(), drop);
      if (target) insert(type, data, target);
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onEnd);
    addEventListener('pointercancel', onEnd);
  };

  const previewState = useMemo(
    () => buildPreviewState(config, docs, media, doc, lockStructure || !hasBlocks),
    [config, docs, media, doc, lockStructure, hasBlocks]
  );
  // Una página que aún no existe en la web se pinta en el hueco de otra de su mismo directorio.
  const isDeployed = deployedContent(doc) !== null;
  const { data: pages } = useAsync(
    () => (page && !isDeployed ? api.pages() : Promise.resolve([])),
    [isDeployed]
  );
  const drafts = useMemo(() => {
    const files = draftFiles(docs);
    if (!page || (isDeployed && page.published !== false)) return files;
    const directory = doc.path.slice(0, doc.path.lastIndexOf('/') + 1);
    const host = isDeployed
      ? doc.path
      : pages?.find((item) => item.path.startsWith(directory) && item.path !== doc.path && !config.pages[item.id])?.path;
    const visible = { ...doc, draft: { ...doc.draft, data: { ...doc.draft.data, published: true } } };
    return host ? { ...files, [host]: serializeDoc(visible) } : files;
  }, [docs, doc, page, pages, config, isDeployed]);
  const focus = selection.field ? { path: selection.field, nonce: selection.nonce } : null;
  const globalDoc = globalKey ? docs[globalKey] : undefined;
  const onField = (path: string, value: unknown) => setField(selection.scope, path, value);

  return (
    <div className="flex h-full flex-col">
      <EditorBar
        title={docTitle(doc)}
        doc={doc}
        activeKey={activeKey}
        viewport={viewport}
        onViewport={setViewport}
      />
      <div className="relative flex min-h-0 flex-1">
        {hasBlocks && page && (
          <aside
            aria-label="Bloques"
            className={cx(
              'flex w-[290px] flex-none flex-col border-r border-line bg-surface max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-20 max-lg:shadow-2xl',
              drawer !== 'left' && 'max-lg:hidden'
            )}
          >
            <Tabs<'add' | 'tree'>
              label="Bloques"
              value={lockStructure ? 'tree' : leftTab}
              onChange={setLeftTab}
              tabs={[
                ...(lockStructure ? [] : [{ id: 'add' as const, label: 'Añadir' }]),
                { id: 'tree', label: 'Estructura' },
              ]}
            />
            <div className="min-h-0 flex-1 overflow-y-auto">
              {leftTab === 'add' && !lockStructure ? (
                <AddPanel
                  page={page}
                  allowed={insertAt ? allowedIn(config, doc.id, page, insertAt) : rootAllowed}
                  onCancelTarget={insertAt ? () => setInsertAt(null) : undefined}
                  onInsert={(type, data) => insert(type, data, null)}
                  onDragStart={startDrag}
                />
              ) : (
                <StructurePanel
                  page={page}
                  selectedId={selectedBlockId}
                  locked={lockStructure}
                  allowedFor={(target) => allowedIn(config, doc.id, page, target)}
                  onSelect={(blockId) => select(`block:${blockId}`, true)}
                  onMove={move}
                  onAction={act}
                  onAdd={openInsert}
                />
              )}
            </div>
          </aside>
        )}

        <main className="min-w-0 flex-1">
          <Canvas
            ref={canvas}
            path={doc.previewPath ?? '/'}
            isLive={isDeployed && page?.published !== false}
            state={previewState}
            drafts={drafts}
            viewport={viewport}
            onMessage={onMessage}
          />
        </main>

        <aside
          aria-label="Propiedades"
          className={cx(
            'flex w-[340px] flex-none flex-col border-l border-line bg-surface max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:max-w-[92vw] max-lg:shadow-2xl',
            drawer !== 'right' && 'max-lg:hidden'
          )}
        >
          {selected ? (
            <BlockInspector
              key={selected.block._id}
              block={selected.block}
              canRestructure={!lockStructure && !selected.block._locked}
              showStyles={supportsStyles}
              focus={focus}
              onField={onField}
              onStyle={(style) =>
                editBlocks(
                  (blocks) =>
                    updateBlock(
                      blocks,
                      selected.block._id,
                      (block) => ({ ...block, _style: style }),
                      config.blocks
                    ),
                  `style:${selected.block._id}`
                )
              }
              onAction={(action) => act(selected.block._id, action)}
              onSelectBlock={(blockId) => select(`block:${blockId}`, true)}
              onAddBlock={
                lockStructure
                  ? undefined
                  : (field) =>
                      openInsert(
                        resolveDropTarget(config, currentPage(), {
                          container: `${selected.block._id}:${field}`,
                          refId: null,
                          after: true,
                        })
                      )
              }
              onClose={() => select('page')}
            />
          ) : globalDoc ? (
            <GlobalInspector
              key={globalDoc.key}
              doc={globalDoc}
              focus={focus}
              onField={onField}
              onClose={page ? () => select('page') : undefined}
            />
          ) : (
            page && <PageInspector doc={doc} page={page} focus={focus} onField={onField} />
          )}
        </aside>

        {drawer && (
          <button
            type="button"
            aria-label="Cerrar panel"
            className="absolute inset-0 z-10 bg-black/40 lg:hidden"
            onClick={() => setDrawer(null)}
          />
        )}
      </div>

      <nav aria-label="Paneles" className="flex border-t border-line bg-surface lg:hidden">
        {hasBlocks && !lockStructure && (
          <button
            type="button"
            className={mobileButton}
            onClick={() => {
              setLeftTab('add');
              setDrawer('left');
            }}
          >
            <Plus size={17} aria-hidden /> Añadir
          </button>
        )}
        {hasBlocks && (
          <button
            type="button"
            className={mobileButton}
            onClick={() => {
              setLeftTab('tree');
              setDrawer('left');
            }}
          >
            <SquareStack size={17} aria-hidden /> Estructura
          </button>
        )}
        <button type="button" className={mobileButton} onClick={() => setDrawer('right')}>
          <SlidersHorizontal size={17} aria-hidden /> Editar
        </button>
      </nav>

      {drag && (
        <div className="fixed inset-0 z-50 cursor-grabbing">
          <span
            className="absolute rounded-ap bg-accent px-3 py-2 text-[13px] font-medium text-accent-fg shadow-xl"
            style={{ left: drag.x + 12, top: drag.y + 12 }}
          >
            {drag.label}
          </span>
        </div>
      )}
    </div>
  );
}
