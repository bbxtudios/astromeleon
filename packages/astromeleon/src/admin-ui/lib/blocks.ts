import {
  buildDefaultFieldsRecord,
  getPageDefinition,
  normalizeFieldsData,
  walkFields,
} from '../../config.js';
import { findBlock, getBlockSlots } from '../../content/block-tree.js';
import type {
  BlockInstance,
  BlockTarget,
  CmsConfig,
  FieldSchema,
  FieldType,
  PageData,
  PreviewContainer,
  PreviewDropTarget,
} from '../../types.js';

export const createId = (type: string) => `${type}-${crypto.randomUUID().slice(0, 8)}`;

/** Da ids a los bloques que vengan dentro de `initialData` o de un preset. */
function withIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withIds);
  if (value === null || typeof value !== 'object') return value;
  const record = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, withIds(item)])
  ) as Record<string, unknown>;
  return typeof record._type === 'string'
    ? { _visible: true, ...record, _id: createId(record._type), data: record.data ?? {} }
    : record;
}

/**
 * Un bloque recién puesto tiene que verse y poderse pulsar: los textos obligatorios sin valor
 * nacen con el nombre de su campo, y las listas vacías, con un elemento.
 */
function withSampleText(
  fields: Record<string, FieldSchema>,
  data: Record<string, unknown>
): Record<string, unknown> {
  const result = { ...data };
  for (const [key, field] of Object.entries(fields)) {
    if (field.required === false) continue;
    const value = result[key];
    if ((field.type === 'text' || field.type === 'textarea') && value === '') {
      if (!/ur[li]|href|link|enlace|slug|icon/i.test(key)) result[key] = field.label;
    } else if (field.type === 'group') {
      result[key] = withSampleText(field.fields, (value ?? {}) as Record<string, unknown>);
    } else if (field.type === 'list' && Array.isArray(value) && value.length === 0) {
      result[key] = [withSampleText(field.fields, buildDefaultFieldsRecord(field.fields))];
    }
  }
  return result;
}

export function createBlock(
  config: CmsConfig,
  type: string,
  data?: Readonly<Record<string, unknown>>
): BlockInstance {
  const schema = config.blocks[type];
  const fields = schema?.fields ?? {};
  const defaults = buildDefaultFieldsRecord(fields);
  return {
    _id: createId(type),
    _type: type,
    _visible: true,
    data: normalizeFieldsData(
      fields,
      {
        ...(schema?.initialData || data ? defaults : withSampleText(fields, defaults)),
        ...(withIds(schema?.initialData ?? {}) as object),
        ...(withIds(data ?? {}) as object),
      },
      config
    ),
  };
}

export function fieldTypesOf(fields: Record<string, FieldSchema>): Record<string, FieldType> {
  const types: Record<string, FieldType> = {};
  walkFields(fields, (field, path) => {
    types[path.join('.')] = field.type;
  });
  return types;
}

function findSlot(config: CmsConfig, page: PageData, parentId: string, field: string) {
  const parent = findBlock(page.blocks, parentId, config.blocks)?.block;
  return (
    parent &&
    getBlockSlots(config.blocks[parent._type], parent.data).find((slot) => slot.path === field)
  );
}

/** Qué bloques caben en un contenedor. `null` es cualquiera. */
export function allowedIn(
  config: CmsConfig,
  pageId: string,
  page: PageData,
  target: Pick<BlockTarget, 'parentId' | 'field'>
): ReadonlyArray<string> | null {
  return (
    (target.parentId === null
      ? getPageDefinition(config, pageId)?.allowedBlocks
      : findSlot(config, page, target.parentId, target.field)?.allowedBlocks) ?? null
  );
}

export function listContainers(
  config: CmsConfig,
  pageId: string,
  page: PageData
): PreviewContainer[] {
  const visible = (blocks: BlockInstance[]) =>
    blocks.filter((block) => block._visible !== false).map((block) => block._id);
  const containers: PreviewContainer[] = [
    {
      key: pageId,
      allowed: getPageDefinition(config, pageId)?.allowedBlocks ?? null,
      order: visible(page.blocks),
    },
  ];
  const visit = (blocks: BlockInstance[]) => {
    for (const block of blocks) {
      for (const slot of getBlockSlots(config.blocks[block._type], block.data)) {
        containers.push({
          key: `${block._id}:${slot.path}`,
          allowed: slot.allowedBlocks ?? null,
          order: visible(slot.blocks),
        });
        visit(slot.blocks);
      }
    }
  };
  visit(page.blocks);
  return containers;
}

/** Traduce una posición vista en la página a un índice real, contando los bloques ocultos. */
export function resolveDropTarget(
  config: CmsConfig,
  page: PageData,
  drop: PreviewDropTarget
): BlockTarget | null {
  if (drop.refId) {
    const reference = findBlock(page.blocks, drop.refId, config.blocks);
    return (
      reference && {
        ...reference.target,
        index: reference.target.index + (drop.after ? 1 : 0),
      }
    );
  }
  const colon = drop.container.indexOf(':');
  if (colon === -1) return { parentId: null, field: '', index: page.blocks.length };
  const parentId = drop.container.slice(0, colon);
  const field = drop.container.slice(colon + 1);
  const slot = findSlot(config, page, parentId, field);
  return slot ? { parentId, field, index: slot.blocks.length } : null;
}

const SUMMARY_FIELDS = ['title', 'headline', 'heading', 'label', 'name', 'text', 'quote'];

/** Texto corto que distingue un bloque de otro del mismo tipo en la estructura. */
export function blockSummary(block: BlockInstance): string {
  const text = [
    ...SUMMARY_FIELDS.map((key) => block.data[key]),
    ...Object.values(block.data).filter((value) => typeof value === 'string' && /\s/.test(value)),
  ].find((value): value is string => typeof value === 'string' && value.trim() !== '');
  return text ? text.replace(/<[^>]+>/g, ' ').replace(/[*_#`>]/g, '').trim().slice(0, 60) : '';
}
