import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../lib/store.js';

export const cx = (...parts: Array<string | false | null | undefined>) =>
  parts.filter(Boolean).join(' ');

export function IconButton({
  label,
  children,
  pressed,
  className,
  ...props
}: {
  label: string;
  pressed?: boolean;
  children: ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cx('ap-icon-button', className)}
      {...props}
    >
      {children}
    </button>
  );
}

/** Diálogo nativo: atrapa el foco y se cierra con Escape sin código propio. */
export function Dialog({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // Por defecto el foco cae en «Cerrar», e Intro descartaría lo escrito.
    dialog
      .querySelector<HTMLElement>('[data-dialog-body] :is(input:not([type="file"]), textarea, select)')
      ?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === ref.current && onClose()}
      className={cx(
        'ap-card max-h-[min(860px,92dvh)] w-[calc(100vw-24px)] overflow-hidden p-0 shadow-2xl',
        wide ? 'max-w-5xl' : 'max-w-lg'
      )}
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-line py-3 pr-3 pl-5">
          <h2 id={titleId} className="text-[17px] font-semibold">
            {title}
          </h2>
          <IconButton label="Cerrar" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  title,
  children,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  action: string;
  onConfirm(): void;
  onClose(): void;
}) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ap-button ap-button-quiet" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="ap-button ap-button-danger"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {action}
          </button>
        </>
      }
    >
      <p className="max-w-[60ch] text-muted">{children}</p>
    </Dialog>
  );
}

export function Toasts() {
  const toasts = useStore((state) => state.toasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.kind === 'error' ? 'alert' : undefined}
          className="ap-toast ap-card pointer-events-auto flex max-w-xl items-center gap-3 px-4 py-3 shadow-xl"
        >
          <span
            aria-hidden
            className={cx('size-2 flex-none rounded-full', toast.kind === 'error' ? 'bg-danger' : 'bg-success')}
          />
          {toast.message}
        </div>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange(value: T): void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex border-b border-line px-2">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          onClick={() => onChange(tab.id)}
          className={cx(
            '-mb-px flex-1 border-b-2 px-2 py-3 text-[13px] font-medium transition-colors',
            tab.id === value ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange(checked: boolean): void;
  label?: string;
  id?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[22px] w-10 flex-none rounded-full border transition-colors',
        checked ? 'border-transparent bg-accent' : 'border-muted bg-bg'
      )}
    >
      <span
        className={cx(
          'absolute top-[3px] left-[3px] size-3.5 rounded-full transition-transform',
          checked ? 'translate-x-[18px] bg-accent-fg' : 'bg-muted'
        )}
      />
    </button>
  );
}

/** Menú de acciones. Usa la API popover: se cierra solo al pulsar fuera o con Escape. */
export function ActionMenu({
  label,
  trigger,
  items,
}: {
  label: string;
  trigger: ReactNode;
  items: Array<{ label: string; icon?: ReactNode; danger?: boolean; disabled?: boolean; onSelect(): void }>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  if (items.length === 0) return null;
  return (
    <>
      <IconButton
        label={label}
        onClick={(event) => {
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          const height = items.length * 36 + 12;
          setPosition({
            top: rect.bottom + height > innerHeight ? rect.top - height - 4 : rect.bottom + 4,
            left: Math.max(8, rect.right - 210),
          });
          ref.current?.showPopover();
        }}
      >
        {trigger}
      </IconButton>
      <div
        ref={ref}
        popover="auto"
        onClick={(event) => event.stopPropagation()}
        className="ap-card fixed m-0 w-[210px] p-1.5 text-fg shadow-xl"
        style={{ top: position.top, left: position.left }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              ref.current?.hidePopover();
              item.onSelect();
            }}
            className={cx(
              'flex h-9 w-full items-center gap-2.5 rounded-ap-sm px-2.5 text-left text-[13px] hover:bg-raised disabled:opacity-40',
              item.danger && 'text-danger'
            )}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-ap-lg border border-dashed border-line px-6 py-14 text-center">
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <p className="max-w-[46ch] text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <p className="grid h-full min-h-40 place-items-center text-muted">{label}</p>;
}

/** Carga datos al montar y cuando cambian las dependencias. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null } {
  const [result, setResult] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let active = true;
    load().then(
      (data) => active && setResult({ data, error: null }),
      (err: unknown) =>
        active && setResult({ data: null, error: err instanceof Error ? err.message : String(err) })
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return result;
}
