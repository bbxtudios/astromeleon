import type { BlockInstance, BlockSchema, BlockTarget, FieldSchema } from '../types.js';

type BlockSchemas = Readonly<Record<string, BlockSchema>>;
type Data = Record<string, unknown>;

export interface BlockSlot {
  /** Ruta del campo dentro de los datos del bloque: 'content', 'columns.0.content'. */
  path: string;
  label: string;
  blocks: BlockInstance[];
  allowedBlocks?: ReadonlyArray<string>;
  max?: number;
}

/** Huecos anidados de un bloque según su esquema, atravesando grupos y listas. */
export function getBlockSlots(schema: BlockSchema | undefined, data: Data): BlockSlot[] {
  const slots: BlockSlot[] = [];
  const visit = (fields: Record<string, FieldSchema>, source: Data, base: string, suffix: string) => {
    for (const [key, field] of Object.entries(fields)) {
      const value = source[key];
      const path = `${base}${key}`;
      if (field.type === 'blocks') {
        slots.push({
          path,
          label: `${field.label}${suffix}`,
          blocks: Array.isArray(value) ? (value as BlockInstance[]) : [],
          allowedBlocks: field.allowedBlocks,
          max: field.max,
        });
      } else if (field.type === 'group' && value && typeof value === 'object') {
        visit(field.fields, value as Data, `${path}.`, suffix);
      } else if (field.type === 'list' && Array.isArray(value)) {
        value.forEach((item: Data, index) =>
          visit(field.fields, item, `${path}.${index}.`, ` ${index + 1}`)
        );
      }
    }
  };
  if (schema) visit(schema.fields, data, '', '');
  return slots;
}

export function getAtPath(source: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (current, segment) =>
        current !== null && typeof current === 'object'
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      source
    );
}

/** Copia inmutable con `value` en `path`, respetando arrays. */
export function setAtPath<T>(source: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split('.');
  if (head === undefined || head === '') return value as T;
  const clone = (Array.isArray(source) ? [...source] : { ...(source as object) }) as Record<
    string,
    unknown
  >;
  clone[head] = rest.length > 0 ? setAtPath(clone[head] ?? {}, rest.join('.'), value) : value;
  return clone as T;
}

export interface BlockLocation {
  block: BlockInstance;
  target: BlockTarget;
  siblings: BlockInstance[];
  /** Ids desde la raíz hasta el padre directo. */
  ancestors: string[];
}

export function findBlock(
  blocks: BlockInstance[],
  blockId: string,
  schemas: BlockSchemas,
  parent: { id: string | null; field: string; ancestors: string[] } = {
    id: null,
    field: '',
    ancestors: [],
  }
): BlockLocation | null {
  for (const [index, block] of blocks.entries()) {
    if (block._id === blockId) {
      return {
        block,
        siblings: blocks,
        target: { parentId: parent.id, field: parent.field, index },
        ancestors: parent.ancestors,
      };
    }
    for (const slot of getBlockSlots(schemas[block._type], block.data)) {
      const found = findBlock(slot.blocks, blockId, schemas, {
        id: block._id,
        field: slot.path,
        ancestors: [...parent.ancestors, block._id],
      });
      if (found) return found;
    }
  }
  return null;
}

export function walkBlocks(
  blocks: BlockInstance[],
  schemas: BlockSchemas,
  visit: (block: BlockInstance, depth: number) => void,
  depth = 0
): void {
  for (const block of blocks) {
    visit(block, depth);
    for (const slot of getBlockSlots(schemas[block._type], block.data)) {
      walkBlocks(slot.blocks, schemas, visit, depth + 1);
    }
  }
}

/** Sustituye la lista de bloques de un contenedor (la raíz si `parentId` es null). */
export function updateSiblings(
  blocks: BlockInstance[],
  parentId: string | null,
  field: string,
  update: (siblings: BlockInstance[]) => BlockInstance[],
  schemas: BlockSchemas
): BlockInstance[] {
  if (parentId === null) return update(blocks);
  return updateBlock(
    blocks,
    parentId,
    (parent) => {
      const current = getAtPath(parent.data, field);
      return {
        ...parent,
        data: setAtPath(
          parent.data,
          field,
          update(Array.isArray(current) ? (current as BlockInstance[]) : [])
        ),
      };
    },
    schemas
  );
}

export function updateBlock(
  blocks: BlockInstance[],
  blockId: string,
  update: (block: BlockInstance) => BlockInstance,
  schemas: BlockSchemas
): BlockInstance[] {
  let changed = false;
  const next = blocks.map((block) => {
    if (changed) return block;
    if (block._id === blockId) {
      changed = true;
      return update(block);
    }
    let data = block.data;
    for (const slot of getBlockSlots(schemas[block._type], block.data)) {
      const nested = updateBlock(slot.blocks, blockId, update, schemas);
      if (nested !== slot.blocks) {
        data = setAtPath(data, slot.path, nested);
        changed = true;
        break;
      }
    }
    return data === block.data ? block : { ...block, data };
  });
  return changed ? next : blocks;
}

export function insertBlock(
  blocks: BlockInstance[],
  target: BlockTarget,
  block: BlockInstance,
  schemas: BlockSchemas
): BlockInstance[] {
  return updateSiblings(
    blocks,
    target.parentId,
    target.field,
    (siblings) => [...siblings.slice(0, target.index), block, ...siblings.slice(target.index)],
    schemas
  );
}

export function removeBlock(
  blocks: BlockInstance[],
  blockId: string,
  schemas: BlockSchemas
): BlockInstance[] {
  const found = findBlock(blocks, blockId, schemas);
  if (!found) return blocks;
  return updateSiblings(
    blocks,
    found.target.parentId,
    found.target.field,
    (siblings) => siblings.filter((sibling) => sibling._id !== blockId),
    schemas
  );
}

/** Mueve un bloque. No hace nada si el destino está dentro del propio bloque. */
export function moveBlock(
  blocks: BlockInstance[],
  blockId: string,
  target: BlockTarget,
  schemas: BlockSchemas
): BlockInstance[] {
  const found = findBlock(blocks, blockId, schemas);
  if (!found || target.parentId === blockId) return blocks;
  if (target.parentId && findBlock([found.block], target.parentId, schemas)) return blocks;

  const sameList =
    found.target.parentId === target.parentId && found.target.field === target.field;
  const index = sameList && found.target.index < target.index ? target.index - 1 : target.index;
  if (sameList && index === found.target.index) return blocks;
  return insertBlock(
    removeBlock(blocks, blockId, schemas),
    { ...target, index },
    found.block,
    schemas
  );
}

/** Duplica un bloque con ids nuevos en todo su interior. */
export function cloneBlock(
  block: BlockInstance,
  schemas: BlockSchemas,
  createId: (type: string) => string
): BlockInstance {
  let data = structuredClone(block.data);
  for (const slot of getBlockSlots(schemas[block._type], data)) {
    data = setAtPath(
      data,
      slot.path,
      slot.blocks.map((child) => cloneBlock(child, schemas, createId))
    );
  }
  const { _locked: _ignored, ...rest } = block;
  return { ...structuredClone(rest), _id: createId(block._type), data };
}
