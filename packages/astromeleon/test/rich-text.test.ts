// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { toCleanHtml, toMarkdown } from '../src/content/rich-text.js';

const dom = (html: string) => {
  const root = document.createElement('div');
  // Con nodos, no con innerHTML: el analizador de HTML sacaría él solo la lista del párrafo.
  const build = (parent: Element, source: string) => {
    parent.innerHTML = source;
    for (const slot of parent.querySelectorAll('x-p')) {
      const paragraph = document.createElement('p');
      paragraph.append(...slot.childNodes);
      slot.replaceWith(paragraph);
    }
  };
  build(root, html);
  return root;
};

describe('texto enriquecido', () => {
  const nested = '<p>Uno</p><x-p><ul><li><b>Dos</b></li></ul></x-p>';

  it('saca del párrafo la lista que el navegador metió dentro', () => {
    expect(toCleanHtml(dom(nested))).toBe('<p>Uno</p><ul><li><strong>Dos</strong></li></ul>');
    expect(toMarkdown(dom(nested))).toBe('Uno\n\n- **Dos**');
  });

  it('convierte los div en párrafos y descarta los vacíos', () => {
    expect(toCleanHtml(dom('<div>Uno</div><div><br></div><div>Dos</div>'))).toBe('<p>Uno</p><p>Dos</p>');
  });

  it('quita scripts, estilos y enlaces peligrosos', () => {
    expect(
      toCleanHtml(dom('<p style="color:red">Hola<script>x()</script> <a href="javascript:x()">aquí</a></p>'))
    ).toBe('<p>Hola aquí</p>');
  });
});
