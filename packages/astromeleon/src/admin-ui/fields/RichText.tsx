import { Bold, Code, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Pilcrow, Quote } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { renderMarkdownToHtml } from '../../content/markdown.js';
import { isSimpleHtml, isSimpleMarkdown, toCleanHtml, toMarkdown } from '../../content/rich-text.js';
import { IconButton, cx } from '../ui/primitives.js';
import { openMediaPicker } from './MediaDialog.js';

type Format = 'html' | 'markdown';

const toHtml = (value: string, format: Format) =>
  format === 'markdown' ? renderMarkdownToHtml(value) : value;

function isVisualSafe(value: string, format: Format): boolean {
  if (value.trim() === '') return true;
  const body = new DOMParser().parseFromString(toHtml(value, format), 'text/html').body;
  return format === 'markdown' ? isSimpleMarkdown(value, body) : isSimpleHtml(value, body);
}

const exec = (command: string, value?: string) => document.execCommand(command, false, value);

export function RichText({
  value,
  format,
  onChange,
  label,
  placeholder = 'Escribe aquí…',
}: {
  value: string;
  format: Format;
  onChange(value: string): void;
  label: string;
  placeholder?: string;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const lastValue = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const [safe, setSafe] = useState(() => isVisualSafe(value, format));
  const [asCode, setAsCode] = useState(!safe);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);

  useEffect(() => {
    if (value !== lastValue.current) setSafe(isVisualSafe(value, format));
  }, [value, format]);

  const visual = !asCode && safe;
  useLayoutEffect(() => {
    const element = editor.current;
    if (!visual || !element || value === lastValue.current) return;
    element.innerHTML = toHtml(value, format);
    lastValue.current = value;
  }, [visual, value, format]);

  const emit = () => {
    const element = editor.current;
    if (!element) return;
    const next = format === 'markdown' ? toMarkdown(element) : toCleanHtml(element);
    if (next === lastValue.current) return;
    lastValue.current = next;
    onChange(next);
  };

  const run = (command: string, argument?: string) => {
    editor.current?.focus();
    exec(command, argument);
    emit();
  };
  const toggleBlock = (tag: string) => {
    const current = document.queryCommandValue('formatBlock').toLowerCase();
    run('formatBlock', current === tag ? 'p' : tag);
  };
  const keepRange = () => {
    const selection = getSelection();
    savedRange.current = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  };
  const restoreRange = () => {
    editor.current?.focus();
    if (!savedRange.current) return;
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(savedRange.current);
  };

  const tools = [
    { label: 'Párrafo', icon: Pilcrow, run: () => run('formatBlock', 'p') },
    { label: 'Título', icon: Heading2, run: () => toggleBlock('h2') },
    { label: 'Subtítulo', icon: Heading3, run: () => toggleBlock('h3') },
    { label: 'Negrita', icon: Bold, run: () => run('bold') },
    { label: 'Cursiva', icon: Italic, run: () => run('italic') },
    { label: 'Lista', icon: List, run: () => run('insertUnorderedList') },
    { label: 'Lista numerada', icon: ListOrdered, run: () => run('insertOrderedList') },
    { label: 'Cita', icon: Quote, run: () => toggleBlock('blockquote') },
    {
      label: 'Enlace',
      icon: Link2,
      run: () => {
        keepRange();
        const node = getSelection()?.anchorNode;
        const anchor = (node instanceof Element ? node : node?.parentElement)?.closest('a');
        setLinkUrl(anchor?.getAttribute('href') ?? '');
      },
    },
    {
      label: 'Imagen',
      icon: ImagePlus,
      run: async () => {
        keepRange();
        const url = await openMediaPicker();
        if (!url) return;
        restoreRange();
        exec('insertHTML', `<img src="${url.replace(/"/g, '&quot;')}" alt="">`);
        emit();
      },
    },
  ];

  return (
    <div className="overflow-clip rounded-ap border border-line bg-bg focus-within:border-accent">
      <div
        role="toolbar"
        aria-label={`Formato de ${label}`}
        className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-line bg-surface p-1"
      >
        {visual &&
          tools.map((tool) => (
            <IconButton
              key={tool.label}
              label={tool.label}
              className="size-8!"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void tool.run()}
            >
              <tool.icon size={16} />
            </IconButton>
          ))}
        <IconButton
          label={visual ? 'Ver el código' : 'Editor visual'}
          className={cx('size-8!', 'ml-auto')}
          pressed={!visual}
          disabled={!visual && !safe}
          onClick={() => {
            lastValue.current = null;
            setAsCode(visual);
          }}
        >
          <Code size={16} />
        </IconButton>
      </div>

      {linkUrl !== null && (
        <form
          className="flex gap-2 border-b border-line bg-surface p-2"
          onSubmit={(event) => {
            event.preventDefault();
            restoreRange();
            if (linkUrl.trim() === '') exec('unlink');
            else exec('createLink', linkUrl.trim());
            emit();
            setLinkUrl(null);
          }}
        >
          <input
            autoFocus
            aria-label="Dirección del enlace"
            className="ap-input"
            placeholder="/contacto o https://…"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setLinkUrl(null)}
          />
          <button type="submit" className="ap-button">
            {linkUrl.trim() === '' ? 'Quitar' : 'Aplicar'}
          </button>
        </form>
      )}

      {visual ? (
        <div className="relative px-4 py-3">
          {value.trim() === '' && (
            <span aria-hidden className="pointer-events-none absolute text-[15px] leading-[1.65] text-muted">
              {placeholder}
            </span>
          )}
          <div
            ref={editor}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline
            aria-label={label}
            className="ap-prose"
            onFocus={() => exec('defaultParagraphSeparator', 'p')}
            onInput={emit}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                tools.find((tool) => tool.label === 'Enlace')?.run();
              }
            }}
            onPaste={(event) => {
              // Lo pegado de Word o de otra web entra sin estilos ajenos.
              const html = event.clipboardData.getData('text/html');
              if (!html) return;
              event.preventDefault();
              exec('insertHTML', toCleanHtml(new DOMParser().parseFromString(html, 'text/html').body));
            }}
          />
        </div>
      ) : (
        <>
          <textarea
            aria-label={label}
            spellCheck={false}
            className="block min-h-56 w-full resize-y bg-transparent px-4 py-3 font-mono text-[13px] leading-relaxed outline-none field-sizing-content"
            value={value}
            onChange={(event) => {
              lastValue.current = event.target.value;
              setSafe(isVisualSafe(event.target.value, format));
              onChange(event.target.value);
            }}
          />
          {!safe && (
            <p className="ap-hint border-t border-line px-4 py-2">
              Este texto lleva código que el editor visual no conservaría, así que se edita tal cual.
            </p>
          )}
        </>
      )}
    </div>
  );
}
