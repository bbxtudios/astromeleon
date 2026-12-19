import { extractCssVarsFromFields, getPageDefinition } from '../../config.js';
import { walkBlocks } from '../../content/block-tree.js';
import { renderMarkdownToHtml } from '../../content/markdown.js';
import type { BlockInstance, CmsConfig, PageData, PreviewScope, PreviewState } from '../../types.js';
import { basePath } from './api.js';
import { fieldTypesOf, listContainers } from './blocks.js';
import { pendingMediaUrls } from './media.js';
import { deployedContent, docKey, type Doc, type PendingMedia } from './store.js';

export const asPage = (doc: Doc) => doc.draft.data as unknown as PageData;

function pageScopes(config: CmsConfig, doc: Doc): PreviewScope[] {
  const page = asPage(doc);
  const published = deployedContent(doc)?.data as unknown as PageData | undefined;
  const scopes: PreviewScope[] = [];
  const fields = getPageDefinition(config, doc.id)?.fields;
  if (fields) {
    scopes.push({
      key: 'page',
      label: 'Página',
      data: page.fields ?? {},
      published: published?.fields ?? page.fields ?? {},
      fieldTypes: fieldTypesOf(fields),
    });
  }
  const before = new Map<string, BlockInstance>();
  if (published) {
    walkBlocks(published.blocks, config.blocks, (block) => before.set(block._id, block));
  }
  walkBlocks(page.blocks, config.blocks, (block) => {
    const schema = config.blocks[block._type];
    scopes.push({
      key: `block:${block._id}`,
      label: schema?.label ?? block._type,
      data: block.data,
      published: before.get(block._id)?.data ?? block.data,
      fieldTypes: fieldTypesOf(schema?.fields ?? {}),
    });
  });
  return scopes;
}

/** Todo lo que la página necesita saber para dejarse editar. */
export function buildPreviewState(
  config: CmsConfig,
  docs: Record<string, Doc>,
  media: Record<string, PendingMedia>,
  doc: Doc,
  lockStructure: boolean
): Omit<PreviewState, 'rendered'> {
  const page = doc.kind === 'page' ? asPage(doc) : null;
  const blocks: PreviewState['blocks'] = [];
  if (page) {
    walkBlocks(page.blocks, config.blocks, (block) =>
      blocks.push({
        id: block._id,
        type: block._type,
        label: config.blocks[block._type]?.label ?? block._type,
        locked: block._locked ?? false,
      })
    );
  }

  const scopes: PreviewScope[] = page ? pageScopes(config, doc) : [];
  if (doc.kind === 'entry') {
    scopes.push({
      key: 'entry',
      label: config.collections[doc.id]?.singular ?? 'Entrada',
      data: doc.draft.data,
      published: deployedContent(doc)?.data ?? doc.draft.data,
      fieldTypes: fieldTypesOf(config.collections[doc.id]?.fields ?? {}),
    });
  }
  const cssVars: Record<string, string> = {};
  for (const [id, schema] of Object.entries(config.globals)) {
    const global = docs[docKey('global', id)];
    if (!global) continue;
    Object.assign(cssVars, extractCssVarsFromFields(schema.fields, global.draft.data));
    scopes.push({
      key: `global:${id}`,
      label: schema.label,
      data: global.draft.data,
      published: deployedContent(global)?.data ?? global.draft.data,
      fieldTypes: fieldTypesOf(schema.fields),
    });
  }

  const hasBody = doc.kind === 'entry' && !doc.path.endsWith('.json');
  return {
    ...(hasBody && doc.draft.body !== deployedContent(doc)?.body
      ? { bodyHtml: renderMarkdownToHtml(doc.draft.body) }
      : {}),
    scopes,
    blocks,
    containers: page ? listContainers(config, doc.id, page) : [],
    lockStructure,
    cssVars,
    media: pendingMediaUrls(media),
    base: basePath,
  };
}
