import { describe, expect, it } from 'vitest';
import { normalizePageData } from '../src/config.js';
import {
  cloneBlock,
  findBlock,
  insertBlock,
  moveBlock,
  removeBlock,
  updateBlock,
  walkBlocks,
} from '../src/content/block-tree.js';
import { liveJson, runWithDrafts } from '../src/content/live-json.js';
import {
  parseFrontmatter,
  renderMarkdownToHtml,
  stringifyFrontmatter,
} from '../src/content/markdown.js';
import type { BlockInstance } from '../src/types.js';
import { columns, config, text } from './fixture.js';

const { blocks: schemas } = config;
const ids = (blocks: BlockInstance[]) => {
  const result: string[] = [];
  walkBlocks(blocks, schemas, (block, depth) => result.push(`${'-'.repeat(depth)}${block._id}`));
  return result.join(' ');
};
const tree = () => [text('a'), columns('c', [text('x'), text('y')], [text('z')]), text('b')];
const inColumn = (column: number, index: number) => ({
  parentId: 'c',
  field: `columns.${column}.content`,
  index,
});

describe('árbol de bloques', () => {
  it('encuentra un bloque anidado y sabe dónde está', () => {
    expect(findBlock(tree(), 'z', schemas)).toMatchObject({
      target: inColumn(1, 0),
      ancestors: ['c'],
    });
    expect(findBlock(tree(), 'nada', schemas)).toBeNull();
  });

  it('inserta, quita y edita sin tocar el original', () => {
    const original = tree();
    expect(ids(insertBlock(original, inColumn(1, 1), text('n'), schemas))).toBe('a c -x -y -z -n b');
    expect(ids(removeBlock(original, 'x', schemas))).toBe('a c -y -z b');
    const edited = updateBlock(
      original,
      'y',
      (block) => ({ ...block, data: { content: 'nuevo' } }),
      schemas
    );
    expect(findBlock(edited, 'y', schemas)?.block.data.content).toBe('nuevo');
    expect(edited[0]).toBe(original[0]);
    expect(original).toEqual(tree());
  });

  it('mueve dentro de la lista, entre columnas y nunca dentro de sí mismo', () => {
    const root = (index: number) => ({ parentId: null, field: '', index });
    expect(ids(moveBlock(tree(), 'a', root(3), schemas))).toBe('c -x -y -z b a');
    expect(ids(moveBlock(tree(), 'b', root(0), schemas))).toBe('b a c -x -y -z');
    expect(ids(moveBlock(tree(), 'x', inColumn(1, 1), schemas))).toBe('a c -y -z -x b');
    const before = tree();
    expect(moveBlock(before, 'c', inColumn(0, 0), schemas)).toBe(before);
  });

  it('duplica con ids nuevos por dentro', () => {
    let next = 0;
    const copy = cloneBlock(columns('c', [text('x')]), schemas, () => `n${next++}`);
    expect(ids([copy]).split(' ').sort()).toEqual(['-n0', 'n1']);
  });
});

describe('datos de una página', () => {
  it('completa lo que falta en páginas escritas a mano', () => {
    const page = normalizePageData(config, 'home', {
      blocks: [{ _type: 'text', data: {} }, 'basura'],
    });
    expect(page.title).toBe('Inicio');
    expect(page.blocks).toHaveLength(1);
    expect(page.blocks[0]).toMatchObject({ _id: 'text-1', _visible: true });
  });
});

describe('borradores', () => {
  const data = liveJson('src/data/home.json', { title: 'Publicado', items: [1] });
  const read = () => `${data.title}:${data.items.length}:${Object.keys(data).join()}`;

  it('solo se ven en su vista previa, aunque haya otras a la vez', async () => {
    const preview = (title: string) =>
      runWithDrafts(
        new Map([['src/data/home.json', JSON.stringify({ title, items: [] })]]),
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return read();
        }
      );
    expect(await Promise.all([preview('Uno'), preview('Dos')])).toEqual([
      'Uno:0:title,items',
      'Dos:0:title,items',
    ]);
    expect(read()).toBe('Publicado:1:title,items');
    expect(JSON.parse(JSON.stringify(data))).toEqual({ title: 'Publicado', items: [1] });
  });
});

describe('Markdown', () => {
  it('conserva los datos y el cuerpo', () => {
    const frontmatter = { title: 'Dos: puntos', tags: ['a', 'ñ'] };
    const parsed = parseFrontmatter(stringifyFrontmatter(frontmatter, '# Hola\n\nTexto'));
    expect(parsed.frontmatter).toEqual(frontmatter);
    expect(parsed.body.trim()).toBe('# Hola\n\nTexto');
    expect(parseFrontmatter('Sin datos').body).toBe('Sin datos');
  });

  it('no deja pasar scripts a la vista previa', () => {
    const html = renderMarkdownToHtml(
      '<script>alert(1)</script>\n\n[x](javascript:alert(1)) **negrita**'
    );
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).toContain('<strong>negrita</strong>');
  });
});
