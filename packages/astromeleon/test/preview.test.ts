// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { renderMarkdownToHtml } from '../src/content/markdown.js';
import { isSimpleMarkdown, toCleanHtml, toMarkdown } from '../src/content/rich-text.js';
import { computeBindings } from '../src/preview/bindings.js';
import { morphNode } from '../src/preview/morph.js';
import type { PreviewScope } from '../src/types.js';

const element = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};
const hooks = { skip: () => false, inserted: () => undefined };

describe('qué campo pinta cada elemento', () => {
  const data = {
    title: 'Escala conmigo',
    image: '/uploads/a.webp',
    items: [{ name: 'Uno' }, { name: 'Dos' }],
  };
  const scope = {
    key: 'block:hero',
    fieldTypes: { title: 'text', image: 'image', 'items.*.name': 'text' },
    data,
    published: data,
  } as unknown as PreviewScope;
  const fieldsOf = (html: string) =>
    Object.fromEntries(
      [...computeBindings(element(`<section data-cms-block="hero">${html}</section>`), [scope], false)].map(
        ([node, binding]) => [binding.field, node.tagName]
      )
    );

  it('lo deduce en una web sin marcas', () => {
    expect(
      fieldsOf(
        '<h1>Escala <em>conmigo</em></h1><img src="/uploads/a.webp"><ul><li>Uno</li><li>Dos</li></ul>'
      )
    ).toMatchObject({ title: 'H1', image: 'IMG', 'items.0.name': 'LI', 'items.1.name': 'LI' });
  });

  it('da prioridad a data-cms-field', () => {
    expect(
      fieldsOf('<p>Escala conmigo</p><h2 data-cms-field="title">Otra cosa</h2>').title
    ).toBe('H2');
  });
});

describe('actualizar la página viva', () => {
  it('cambia el texto y respeta lo que añadieron los scripts de la web', () => {
    const root = element('<h1 class="title visible" style="opacity: 1">Hola</h1>');
    morphNode(
      root,
      element('<h1 class="title">Hola</h1>'),
      element('<h1 class="title big">Adiós</h1>'),
      hooks
    );
    const title = root.querySelector('h1');
    expect(title?.textContent).toBe('Adiós');
    expect([...(title?.classList ?? [])].sort()).toEqual(['big', 'title', 'visible']);
    expect(title?.getAttribute('style')).toContain('opacity');
  });

  it('reordena los bloques conservando sus elementos', () => {
    const block = (id: string) => `<div data-cms-block="${id}">${id}</div>`;
    const root = element(block('a') + block('b'));
    const first = root.firstElementChild;
    morphNode(
      root,
      element(block('a') + block('b')),
      element(block('b') + block('n') + block('a')),
      hooks
    );
    expect(root.textContent).toBe('bna');
    expect(root.lastElementChild).toBe(first);
  });
});

describe('texto enriquecido', () => {
  it('limpia lo pegado desde otros sitios', () => {
    const html = toCleanHtml(
      element(
        '<p style="color:red" class="x" onclick="a()">Hola <b>tú</b><script>1</script></p><a href="javascript:a()">x</a>'
      )
    );
    expect(html).not.toMatch(/style|class|onclick|<script|javascript:/i);
    expect(html).toContain('Hola');
  });

  it('Markdown → visual → Markdown no pierde nada', () => {
    const source = '## Título\n\nUn **texto** con [enlace](https://a.test).\n\n- uno\n- dos';
    const root = element(renderMarkdownToHtml(source));
    expect(toMarkdown(root).trim()).toBe(source);
    expect(isSimpleMarkdown(source, root)).toBe(true);
    expect(isSimpleMarkdown('import X from "./x"\n\n<X />', root)).toBe(false);
  });
});
