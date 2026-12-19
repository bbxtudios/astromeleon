export type {
  FileChangeOperation,
  MediaAsset,
  PublishResult,
  StorageAdapter,
  StoredFile,
} from './server/adapters/types.js';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'richtext'
  | 'number'
  | 'boolean'
  | 'color'
  | 'select'
  | 'image'
  | 'gallery'
  | 'link'
  | 'date'
  | 'icon'
  | 'tags'
  | 'reference'
  | 'group'
  | 'list'
  | 'blocks'
  | 'custom';

/** Condición para mostrar un campo en el panel según el valor de otro campo hermano. */
export interface FieldCondition {
  field: string;
  equals?: string | number | boolean | ReadonlyArray<string | number | boolean>;
  notEmpty?: boolean;
}

export interface BaseField {
  label: string;
  description?: string;
  required?: boolean;
  defaultValue?: unknown;
  /** Pestaña del inspector donde aparece. Por defecto 'content'. */
  tab?: 'content' | 'style' | 'advanced';
  /** Ancho en el formulario: dos campos 'half' seguidos comparten fila. */
  width?: 'full' | 'half';
  /** Solo se muestra si otro campo hermano cumple la condición. */
  showIf?: FieldCondition;
  cssVar?: string; // Si existe, el Live Preview inyecta --var en document.documentElement
}

export interface TextField extends BaseField {
  type: 'text' | 'textarea' | 'richtext';
  placeholder?: string;
  maxLength?: number;
}

export interface NumberField extends BaseField {
  type: 'number';
  min?: number;
  max?: number;
  step?: number;
  /** 'slider' requiere min y max. */
  display?: 'input' | 'slider';
  unit?: string;
}

export interface BooleanField extends BaseField {
  type: 'boolean';
}

export interface ColorField extends BaseField {
  type: 'color';
}

export interface SelectOption<TValue extends string = string> {
  label: string;
  value: TValue;
}

export interface SelectField<TValue extends string = string> extends BaseField {
  type: 'select';
  options: ReadonlyArray<SelectOption<TValue>> | Array<SelectOption<TValue>>;
  display?: 'dropdown' | 'buttons';
}

export interface ImageField extends BaseField {
  type: 'image';
  accept?: string[];
}

export interface LinkValue {
  label: string;
  url: string;
  newTab?: boolean;
}

export interface LinkField extends BaseField {
  type: 'link';
}

export interface GroupField<
  TFields extends Record<string, FieldSchema> = Record<string, FieldSchema>,
> extends BaseField {
  type: 'group';
  fields: TFields;
}

export interface ListField<
  TFields extends Record<string, FieldSchema> = Record<string, FieldSchema>,
> extends BaseField {
  type: 'list';
  itemLabelField?: string;
  fields: TFields;
}

export interface GalleryImage {
  src: string;
  alt?: string;
}

export interface GalleryField extends BaseField {
  type: 'gallery';
}

export interface DateField extends BaseField {
  type: 'date';
}

export interface IconField extends BaseField {
  type: 'icon';
  /** Iconos ofrecidos en el selector (texto, emoji o id que tu componente entienda). */
  options?: ReadonlyArray<string>;
}

export interface TagsField extends BaseField {
  type: 'tags';
  suggestions?: ReadonlyArray<string>;
}

/** Guarda el slug de una entrada de otra colección. */
export interface ReferenceField extends BaseField {
  type: 'reference';
  collection: string;
}

/** Hueco anidado: convierte el bloque en un contenedor donde se arrastran otros bloques. */
export interface BlocksField extends BaseField {
  type: 'blocks';
  allowedBlocks?: ReadonlyArray<string>;
  max?: number;
}

/**
 * Campo con editor propio. `widget` es el nombre de un archivo de `src/cms/widgets/`.
 * El valor puede ser cualquier JSON; su tipo se infiere de `defaultValue`.
 */
export interface CustomField extends BaseField {
  type: 'custom';
  widget: string;
  options?: Readonly<Record<string, unknown>>;
}

export type FieldSchema =
  | GalleryField
  | DateField
  | IconField
  | TagsField
  | ReferenceField
  | BlocksField
  | CustomField
  | TextField
  | NumberField
  | BooleanField
  | ColorField
  | SelectField
  | ImageField
  | LinkField
  | GroupField
  | ListField;

export interface BlockSchema<
  TFields extends Record<string, FieldSchema> = Record<string, FieldSchema>,
> {
  label: string;
  icon?: string;
  description?: string;
  fields: TFields;
  /** Grupo en el que aparece dentro de la paleta de bloques. */
  category?: string;
  /** Miniatura opcional para la paleta ('/cms/hero.webp'). */
  thumbnail?: string;
  /** Datos con los que nace el bloque al insertarlo, para que se vea bien desde el principio. */
  initialData?: Readonly<Record<string, unknown>>;
  /** Puntos de partida alternativos que se muestran en la paleta. */
  presets?: ReadonlyArray<BlockPreset>;
  /** `false` oculta los controles genéricos de espaciado, fondo y visibilidad. */
  styleControls?: boolean;
  /** `true` lo saca de la paleta: solo existe donde lo puso el desarrollador. */
  hidden?: boolean;
  /** Máximo de instancias por página. */
  maxPerPage?: number;
}

export interface BlockPreset {
  id: string;
  label: string;
  description?: string;
  data: Readonly<Record<string, unknown>>;
}

/** Ajustes de estilo genéricos que el cliente aplica a cualquier bloque. Medidas en px. */
export interface BlockStyle {
  paddingTop?: number;
  paddingBottom?: number;
  marginTop?: number;
  marginBottom?: number;
  maxWidth?: number;
  background?: string;
  backgroundImage?: string;
  textColor?: string;
  align?: 'left' | 'center' | 'right';
  radius?: number;
  hideOn?: Array<'mobile' | 'tablet' | 'desktop'>;
  anchor?: string;
  className?: string;
}

export interface GlobalSchema<
  TFields extends Record<string, FieldSchema> = Record<string, FieldSchema>,
> {
  label: string;
  path: string; // ej: 'src/data/cms/globals/settings.json'
  fields: TFields;
  icon?: string;
  description?: string;
  /** Ruta de la web que se enseña al editarlo. Por defecto, la primera página. */
  previewPath?: string;
}

export interface PageSchema {
  label: string;
  path: string; // ej: 'src/data/cms/pages/home.json'
  previewPath: string; // ej: '/'
  allowedBlocks?: string[]; // si se omite, permite todos los bloques registrados
  icon?: string;
  description?: string;
  /** Contenido fijo de la página, para diseños que no se componen por bloques. */
  fields?: Record<string, FieldSchema>;
  /** El cliente edita el contenido de los bloques, pero no puede añadir, mover ni borrar. */
  lockStructure?: boolean;
  /** Archivo .astro que la pinta. Solo hace falta si no se deduce de `previewPath`. */
  source?: string;
}

/** Permite que el cliente cree páginas nuevas desde el panel (una por archivo JSON). */
export interface DynamicPagesSchema {
  label?: string;
  directory: string; // ej: 'src/data/cms/pages/custom'
  routePrefix?: string; // por defecto '/'
  allowedBlocks?: string[];
  fields?: Record<string, FieldSchema>;
  /** Bloques con los que nace cada página nueva. */
  initialBlocks?: ReadonlyArray<{ type: string; data?: Readonly<Record<string, unknown>> }>;
}

export interface AdminThemeTokens {
  accent?: string;
  accentText?: string;
  background?: string;
  surface?: string;
  surfaceRaised?: string;
  text?: string;
  textMuted?: string;
  border?: string;
}

export interface AdminShortcut {
  label: string;
  description?: string;
  icon?: string;
  /** Destino: 'page:home', 'global:settings', 'collection:blog', 'panel:reservas', 'media'. */
  target: string;
}

/** Todo lo que hace que el panel de cada cliente sea distinto. */
export interface AdminConfig {
  brand?: { name?: string; logo?: string; tagline?: string };
  appearance?: 'dark' | 'light' | 'auto';
  theme?: {
    /** Familia CSS para el panel. */
    font?: string;
    headingFont?: string;
    /** Radio base en px. */
    radius?: number;
    dark?: AdminThemeTokens;
    light?: AdminThemeTokens;
  };
  /** Hoja de estilos extra del panel. Se descubre sola en `src/cms/admin.css`. */
  css?: string;
  /** Agrupa y ordena el menú. Lo que no se nombre aparece al final. */
  nav?: ReadonlyArray<{ label?: string; items: ReadonlyArray<string> }>;
  dashboard?: { title?: string; message?: string; shortcuts?: ReadonlyArray<AdminShortcut> };
  /** Colores sugeridos en todos los selectores de color. */
  palette?: ReadonlyArray<string>;
  /** Editores de campo propios: id → módulo. Se descubren solos en `src/cms/widgets/`. */
  widgets?: Readonly<Record<string, string>>;
  /** Pantallas propias del panel: id → módulo. Se descubren solas en `src/cms/panels/`. */
  panels?: Readonly<Record<string, string>>;
}

/** Pieza reutilizable que aporta bloques, contenidos y personalización del panel. */
export interface CmsExtension {
  name: string;
  globals?: Record<string, GlobalSchema>;
  blocks?: Record<string, BlockSchema>;
  pages?: Record<string, PageSchema>;
  collections?: Record<string, CollectionSchema>;
  admin?: AdminConfig;
}

export interface CollectionSchema<
  TFields extends Record<string, FieldSchema> = Record<string, FieldSchema>,
> {
  label: string;
  directory: string; // ej: 'src/content/blog'
  format: 'md' | 'mdx' | 'json';
  slugField: string;
  previewPathPrefix?: string; // ej: '/blog'
  fields: TFields;
  icon?: string;
  description?: string;
  /** Nombre de una entrada suelta: 'Artículo', 'Vía', 'Plato'... */
  singular?: string;
  /** Oculta el editor de cuerpo cuando la entrada son solo campos. */
  hideBody?: boolean;
}

export interface CmsConfig<
  TGlobals extends Record<string, GlobalSchema> = Record<string, GlobalSchema>,
  TBlocks extends Record<string, BlockSchema> = Record<string, BlockSchema>,
  TPages extends Record<string, PageSchema> = Record<string, PageSchema>,
  TCollections extends Record<string, CollectionSchema> = Record<string, CollectionSchema>,
> {
  siteName: string;
  mediaDir: string; // por defecto 'public/uploads'
  mediaPublicPath: string; // por defecto '/uploads'
  adminPath?: string; // por defecto '/admin'
  apiBaseUrl?: string; // opcional: permite apuntar a un Cloudflare Worker externo en webs 100% static
  globals: TGlobals;
  blocks: TBlocks;
  pages: TPages;
  collections: TCollections;
  dynamicPages?: DynamicPagesSchema;
  admin?: AdminConfig;
}

export interface CmsConfigInput<
  TGlobals extends Record<string, GlobalSchema> = Record<string, GlobalSchema>,
  TBlocks extends Record<string, BlockSchema> = Record<string, BlockSchema>,
  TPages extends Record<string, PageSchema> = Record<string, PageSchema>,
  TCollections extends Record<string, CollectionSchema> = Record<string, CollectionSchema>,
> {
  siteName: string;
  mediaDir?: string;
  mediaPublicPath?: string;
  adminPath?: string;
  apiBaseUrl?: string;
  globals?: TGlobals;
  blocks?: TBlocks;
  pages?: TPages;
  collections?: TCollections;
  dynamicPages?: DynamicPagesSchema;
  admin?: AdminConfig;
  /** Se fusionan en orden; lo declarado directamente en la config gana. */
  extensions?: ReadonlyArray<CmsExtension>;
}

export interface PageSeo {
  title?: string;
  description?: string;
  ogImage?: string;
}

export interface BlockInstance<
  TType extends string = string,
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  _id: string;
  _type: TType;
  _visible: boolean;
  data: TData;
  _style?: BlockStyle;
  /** Bloque fijado por el desarrollador: se edita, pero no se mueve ni se borra. */
  _locked?: boolean;
}

export interface PageData<TBlock extends BlockInstance = BlockInstance> {
  slug: string;
  title: string;
  seo?: PageSeo;
  blocks: TBlock[];
  /** Contenido fijo declarado en `PageSchema.fields`. */
  fields?: Record<string, unknown>;
  /** `false` la quita de la web. Solo en páginas creadas desde el panel. */
  published?: boolean;
}

export interface CollectionEntry<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  slug: string;
  collection: string;
  filePath: string;
  data: TData;
  body: string;
}

/** Dónde se inserta un bloque: `parentId` null es la raíz de la página. */
export interface BlockTarget {
  parentId: string | null;
  /** Ruta del campo `blocks` dentro de los datos del padre ('content', 'columns.0.content'). */
  field: string;
  index: number;
}

/** Algo editable que aparece en la página: un bloque, la propia página, una entrada o un global. */
export interface PreviewScope {
  /** 'block:<id>', 'page', 'entry' o 'global:<id>'. */
  key: string;
  label: string;
  data: Record<string, unknown>;
  /** Datos publicados: lo que pinta la web antes de aplicar borradores. */
  published: Record<string, unknown>;
  /** Ruta de campo (con `*` en las listas) → tipo. */
  fieldTypes: Record<string, FieldType>;
}

export interface PreviewContainer {
  /** Valor de `data-cms-blocks`: id de la página o '<id de bloque>:<campo>'. */
  key: string;
  /** Tipos de bloque admitidos; null es cualquiera. */
  allowed: ReadonlyArray<string> | null;
  /** Ids visibles en orden. */
  order: string[];
}

/** Posición expresada con lo que se ve en la página; el panel la traduce a un índice. */
export interface PreviewDropTarget {
  container: string;
  refId: string | null;
  after: boolean;
}

export interface PreviewState {
  scopes: PreviewScope[];
  blocks: Array<{ id: string; type: string; label: string; locked: boolean }>;
  containers: PreviewContainer[];
  lockStructure: boolean;
  cssVars: Record<string, string>;
  /** Imágenes aún sin publicar: URL pública → URL temporal. */
  media: Record<string, string>;
  base: string;
  /** El servidor puede pintar la página. Si no, la web se actualiza campo a campo. */
  rendered: boolean;
  /** Cuerpo en borrador de una entrada Markdown, para `[data-cms-body]`. */
  bodyHtml?: string;
}

/** Panel → web. */
export type PreviewMessage =
  | { type: 'CMS_STATE'; state: PreviewState }
  | { type: 'CMS_HTML'; html: string }
  | { type: 'CMS_SELECT'; scope: string | null; field?: string; scroll: boolean }
  | { type: 'CMS_DRAG'; x: number; y: number; blockType: string }
  | { type: 'CMS_DRAG_END' };

export type BlockAction = 'up' | 'down' | 'duplicate' | 'delete' | 'hide' | 'parent';

/** Web → panel. */
export type PreviewClientMessage =
  | { type: 'CMS_READY'; pathname: string }
  /** La plantilla de la web aplica `_style` a sus bloques (`data-cms-styles`). */
  | { type: 'CMS_STYLES'; supported: boolean }
  | { type: 'CMS_PICK'; scope: string | null; field: string | null }
  | { type: 'CMS_INLINE'; scope: string; field: string; value: string }
  | { type: 'CMS_ACTION'; blockId: string; action: BlockAction }
  | { type: 'CMS_INSERT'; target: PreviewDropTarget }
  | { type: 'CMS_MOVE'; blockId: string; target: PreviewDropTarget }
  | { type: 'CMS_DROP_TARGET'; target: PreviewDropTarget | null }
  | { type: 'CMS_NAVIGATE'; pathname: string }
  | { type: 'CMS_SHORTCUT'; key: 'undo' | 'redo' | 'save' | 'escape' };

export interface CmsEnv {
  CMS_ADMIN_EMAIL?: string;
  CMS_ADMIN_PASSWORD?: string;
  CMS_SESSION_SECRET?: string;
  CMS_GITHUB_TOKEN?: string;
  CMS_GITHUB_OWNER?: string;
  CMS_GITHUB_REPO?: string;
  CMS_GITHUB_BRANCH?: string;
  /** Subcarpeta del proyecto Astro dentro del repositorio, si es un monorepo. */
  CMS_GITHUB_ROOT?: string;
  DEV?: boolean | string;
}

/** Quita `readonly` y literales para que el valor por defecto describa la forma y no el valor. */
export type WidenJson<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends ReadonlyArray<infer U>
        ? WidenJson<U>[]
        : T extends object
          ? { -readonly [K in keyof T]: WidenJson<T[K]> }
          : T;

/** Utilidades de inferencia estática de valores a partir de FieldSchema. */
export type InferFieldBaseValue<TField extends FieldSchema> =
  TField extends TextField
    ? string
    : TField extends NumberField
      ? number
      : TField extends BooleanField
        ? boolean
        : TField extends ColorField
          ? string
          : TField extends SelectField<infer TOpt>
            ? TOpt
            : TField extends ImageField
              ? string
              : TField extends LinkField
                ? LinkValue
                : TField extends GalleryField
                  ? GalleryImage[]
                : TField extends TagsField
                  ? string[]
                : TField extends DateField | IconField | ReferenceField
                  ? string
                : TField extends BlocksField
                  ? BlockInstance[]
                : TField extends CustomField
                  ? (TField extends { defaultValue: infer TCustom } ? WidenJson<TCustom> : unknown)
                : TField extends GroupField<infer TGroupFields>
                  ? InferFieldsRecord<TGroupFields>
                  : TField extends ListField<infer TListFields>
                    ? Array<InferFieldsRecord<TListFields>>
                    : unknown;

export type InferFieldValue<TField extends FieldSchema> =
  TField['required'] extends false
    ? InferFieldBaseValue<TField> | undefined
    : InferFieldBaseValue<TField>;

export type InferFieldsRecord<TFields extends Record<string, FieldSchema>> = {
  [K in keyof TFields]: InferFieldValue<TFields[K]>;
};
