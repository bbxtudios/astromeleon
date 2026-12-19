/**
 * `astromeleon/admin`: lo que usan los widgets y pantallas propios de cada web. Sin dependencias:
 * el contrato es "te doy un elemento, píntalo", así que sirve con DOM puro, React, Svelte...
 */

export interface AdminApi {
  /** Lee un archivo de la web: borrador si lo hay, publicado si no. */
  getGlobal(id: string): Promise<Record<string, unknown>>;
  /** Guarda en borrador. Se publica con el resto de cambios. */
  setGlobal(id: string, data: Record<string, unknown>): Promise<void>;
  listEntries(
    collectionId: string
  ): Promise<Array<{ slug: string; data: Record<string, unknown>; body: string }>>;
  saveEntry(
    collectionId: string,
    slug: string,
    data: Record<string, unknown>,
    body?: string
  ): Promise<void>;
  deleteEntry(collectionId: string, slug: string): Promise<void>;
  /** Abre la biblioteca y devuelve la URL elegida, o `null` si se cancela. */
  pickMedia(): Promise<string | null>;
  /** Va a otra sección: 'page:home', 'global:ajustes', 'collection:blog', 'entry:blog/mi-entrada', 'panel:x', 'media'. */
  navigate(target: string): void;
  notify(message: string, kind?: 'success' | 'error'): void;
  /** Avisa de cualquier cambio en los borradores. Devuelve la función para dejar de escuchar. */
  onChange(listener: () => void): () => void;
}

export interface WidgetContext<T = unknown, TOptions = Record<string, unknown>> {
  value: T;
  /** `options` declaradas en `fields.custom({ widget, options })`. */
  options: TOptions;
  /** Datos completos del bloque o documento al que pertenece el campo. */
  data: Record<string, unknown>;
  onChange(value: T): void;
  api: AdminApi;
}

export interface WidgetInstance<T = unknown> {
  /** El valor cambió desde fuera (deshacer, otro campo). Sin él, el widget se vuelve a montar. */
  update?(value: T, data: Record<string, unknown>): void;
  destroy?(): void;
}

export interface WidgetDefinition<T = unknown, TOptions = Record<string, unknown>> {
  mount(element: HTMLElement, context: WidgetContext<T, TOptions>): WidgetInstance<T> | void;
}

export interface PanelDefinition {
  label: string;
  icon?: string;
  description?: string;
  mount(element: HTMLElement, context: { api: AdminApi }): { destroy?(): void } | void;
}

/** Editor de campo propio. Se exporta por defecto desde `src/cms/widgets/<id>.ts`. */
export function defineWidget<T = unknown, TOptions = Record<string, unknown>>(
  definition: WidgetDefinition<T, TOptions>
): WidgetDefinition<T, TOptions> {
  return definition;
}

/** Pantalla propia del panel. Se exporta por defecto desde `src/cms/panels/<id>.ts`. */
export function definePanel(definition: PanelDefinition): PanelDefinition {
  return definition;
}

export interface AdminExtensions {
  widgets: Record<string, WidgetDefinition<never, never>>;
  panels: Record<string, PanelDefinition>;
}
