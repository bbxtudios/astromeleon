import { z } from 'zod';
import { ADMIN_PATH, DEFAULT_ADMIN_PATH, normalizeAdminPath } from './paths.js';
import type {
  AdminConfig,
  BlockInstance,
  BlocksField,
  CmsExtension,
  CustomField,
  DateField,
  GalleryField,
  IconField,
  PageData,
  ReferenceField,
  TagsField,
  BlockSchema,
  BooleanField,
  CmsConfig,
  CmsConfigInput,
  CollectionSchema,
  ColorField,
  FieldSchema,
  GlobalSchema,
  GroupField,
  ImageField,
  LinkField,
  ListField,
  NumberField,
  PageSchema,
  SelectField,
  SelectOption,
  TextField,
} from './types.js';

function isSafeRepoRelativePath(value: string): boolean {
  if (!value || value.startsWith('/') || value.startsWith('\\')) {
    return false;
  }
  if (value.includes('\0') || /^[a-zA-Z]:/.test(value)) {
    return false;
  }
  const normalized = value.replace(/\\/g, '/');
  const segments = normalized.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

const safeRepoPathSchema = z
  .string()
  .min(1)
  .refine(isSafeRepoRelativePath, {
    message: 'La ruta debe ser relativa al repositorio y no contener ".." ni comenzar con "/"',
  });

const cssVarSchema = z
  .string()
  .regex(/^--[a-zA-Z0-9-_]+$/, 'cssVar debe comenzar por "--" (ejemplo: "--color-primary")');

const baseFieldZodProperties = {
  label: z.string().min(1),
  description: z.string().optional(),
  required: z.boolean().optional(),
  defaultValue: z.unknown().optional(),
  cssVar: cssVarSchema.optional(),
  tab: z.enum(['content', 'style', 'advanced']).optional(),
  width: z.enum(['full', 'half']).optional(),
  showIf: z
    .object({
      field: z.string().min(1),
      equals: z.unknown().optional(),
      notEmpty: z.boolean().optional(),
    })
    .optional(),
};

export const fieldSchemaZod: z.ZodType = z.lazy(() =>
  z.union([
    z.object({
      ...baseFieldZodProperties,
      type: z.enum(['text', 'textarea', 'richtext']),
      placeholder: z.string().optional(),
      maxLength: z.number().int().positive().optional(),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('number'),
      min: z.number().optional(),
      max: z.number().optional(),
      step: z.number().positive().optional(),
      display: z.enum(['input', 'slider']).optional(),
      unit: z.string().optional(),
    }),
    z.object({ ...baseFieldZodProperties, type: z.enum(['gallery', 'date']) }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('icon'),
      options: z.array(z.string()).optional(),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('tags'),
      suggestions: z.array(z.string()).optional(),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('reference'),
      collection: z.string().min(1),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('blocks'),
      allowedBlocks: z.array(z.string().min(1)).optional(),
      max: z.number().int().positive().optional(),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('custom'),
      widget: z.string().min(1),
      options: z.record(z.string(), z.unknown()).optional(),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('boolean'),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('color'),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('select'),
      options: z
        .array(
          z.object({
            label: z.string().min(1),
            value: z.string(),
          })
        )
        .min(1),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('image'),
      accept: z.array(z.string().min(1)).optional(),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('link'),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('group'),
      fields: z.record(z.string(), fieldSchemaZod),
    }),
    z.object({
      ...baseFieldZodProperties,
      type: z.literal('list'),
      itemLabelField: z.string().optional(),
      fields: z.record(z.string(), fieldSchemaZod),
    }),
  ])
);

export const blockSchemaZod: z.ZodType = z.object({
  label: z.string().min(1),
  icon: z.string().optional(),
  description: z.string().optional(),
  fields: z.record(z.string(), fieldSchemaZod),
  category: z.string().optional(),
  presets: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        data: z.record(z.string(), z.unknown()),
      })
    )
    .optional(),
});

export const globalSchemaZod: z.ZodType = z.object({
  label: z.string().min(1),
  path: safeRepoPathSchema,
  fields: z.record(z.string(), fieldSchemaZod),
});

export const pageSchemaZod: z.ZodType = z.object({
  label: z.string().min(1),
  path: safeRepoPathSchema,
  previewPath: z.string().startsWith('/'),
  allowedBlocks: z.array(z.string().min(1)).optional(),
});

export const collectionSchemaZod: z.ZodType = z.object({
  label: z.string().min(1),
  directory: safeRepoPathSchema,
  format: z.enum(['md', 'mdx', 'json']),
  slugField: z.string().min(1),
  previewPathPrefix: z.string().startsWith('/').optional(),
  fields: z.record(z.string(), fieldSchemaZod),
});

/** Recorre todos los campos de un esquema, incluidos los de grupos y listas. */
export function walkFields(
  fieldsRecord: Record<string, FieldSchema>,
  visit: (field: FieldSchema, path: string[]) => void,
  base: string[] = []
): void {
  for (const [key, field] of Object.entries(fieldsRecord)) {
    const path = [...base, key];
    visit(field, path);
    if (field.type === 'group') {
      walkFields(field.fields, visit, path);
    } else if (field.type === 'list') {
      walkFields(field.fields, visit, [...path, '*']);
    }
  }
}

export const cmsConfigZodSchema = z
  .object({
    siteName: z.string().min(1),
    mediaDir: safeRepoPathSchema,
    mediaPublicPath: z.string().startsWith('/'),
    adminPath: z
      .string()
      .regex(ADMIN_PATH, 'Usa una dirección como "/gestion": letras, números, guiones o puntos, y no la raíz.')
      .optional(),
    apiBaseUrl: z.string().url().optional(),
    globals: z.record(z.string(), globalSchemaZod),
    blocks: z.record(z.string(), blockSchemaZod),
    pages: z.record(z.string(), pageSchemaZod),
    collections: z.record(z.string(), collectionSchemaZod),
    dynamicPages: z
      .object({
        directory: safeRepoPathSchema,
        routePrefix: z.string().startsWith('/').optional(),
        allowedBlocks: z.array(z.string()).optional(),
      })
      .optional(),
    admin: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((rawCfg, ctx) => {
    const cfg = rawCfg as unknown as CmsConfig;
    const blockNames = new Set(Object.keys(cfg.blocks));
    const widgets = new Set(Object.keys(cfg.admin?.widgets ?? {}));
    const issue = (path: string[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });

    const checkAllowed = (path: string[], allowed?: ReadonlyArray<string>) => {
      for (const name of allowed ?? []) {
        if (!blockNames.has(name)) {
          issue(path, `El bloque "${name}" no existe en config.blocks.`);
        }
      }
    };

    const checkFields = (base: string[], record: Record<string, FieldSchema>) =>
      walkFields(record, (field, path) => {
        const at = [...base, ...path.filter((segment) => segment !== '*')];
        if (field.type === 'custom' && !widgets.has(field.widget)) {
          issue(at, `El widget "${field.widget}" no está registrado en admin.widgets.`);
        }
        if (field.type === 'reference' && !cfg.collections[field.collection]) {
          issue(at, `La colección "${field.collection}" no existe.`);
        }
        if (field.type === 'blocks') {
          checkAllowed(at, field.allowedBlocks);
        }
        if (
          field.type === 'number' &&
          field.display === 'slider' &&
          (field.min === undefined || field.max === undefined)
        ) {
          issue(at, 'Un número con display "slider" necesita min y max.');
        }
      });

    for (const [id, block] of Object.entries(cfg.blocks)) checkFields(['blocks', id], block.fields);
    for (const [id, item] of Object.entries(cfg.globals)) checkFields(['globals', id], item.fields);
    for (const [id, col] of Object.entries(cfg.collections)) {
      checkFields(['collections', id], col.fields);
    }
    for (const [id, page] of Object.entries(cfg.pages)) {
      checkFields(['pages', id], page.fields ?? {});
      checkAllowed(['pages', id, 'allowedBlocks'], page.allowedBlocks);
    }
    checkAllowed(['dynamicPages', 'allowedBlocks'], cfg.dynamicPages?.allowedBlocks);
  });

/** Valor inicial de un campo: el `defaultValue` declarado o uno vacío coherente con su tipo. */
export function buildDefaultFieldValue(field: FieldSchema): unknown {
  if (field.defaultValue !== undefined) {
    return structuredClone(field.defaultValue);
  }
  switch (field.type) {
    case 'number':
      return field.min ?? 0;
    case 'boolean':
      return false;
    case 'color':
      return '#000000';
    case 'select':
      return field.options[0]?.value ?? '';
    case 'link':
      return { label: '', url: '', newTab: false };
    case 'group':
      return buildDefaultFieldsRecord(field.fields);
    case 'list':
    case 'gallery':
    case 'tags':
    case 'blocks':
      return [];
    case 'custom':
      return null;
    default:
      return '';
  }
}

export function buildDefaultFieldsRecord(
  fieldsRecord: Record<string, FieldSchema>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fieldsRecord).map(([key, field]) => [key, buildDefaultFieldValue(field)])
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeFieldValue(field: FieldSchema, value: unknown, config: CmsConfig): unknown {
  if (value === undefined || value === null) {
    return field.required === false && field.defaultValue === undefined
      ? undefined
      : buildDefaultFieldValue(field);
  }
  switch (field.type) {
    case 'group':
      return normalizeFieldsData(field.fields, value, config);
    case 'list':
      return Array.isArray(value)
        ? value.filter(isRecord).map((item) => normalizeFieldsData(field.fields, item, config))
        : buildDefaultFieldValue(field);
    case 'blocks':
      return Array.isArray(value)
        ? (value as BlockInstance[]).map((block) => normalizeBlock(block, config))
        : [];
    case 'number':
      return typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))
        ? Number(value)
        : value;
    case 'select':
      return field.options.some((option) => option.value === value)
        ? value
        : buildDefaultFieldValue(field);
    case 'link':
      return typeof value === 'string' ? { label: '', url: value, newTab: false } : value;
    case 'date':
      // YAML convierte las fechas sin comillas en objetos Date.
      return value instanceof Date ? value.toISOString().slice(0, 10) : value;
    case 'gallery':
      return Array.isArray(value)
        ? value.map((image: unknown) =>
            typeof image === 'string' ? { src: image, alt: '' } : image
          )
        : [];
    default:
      return value;
  }
}

/**
 * Completa lo que falte según el esquema sin descartar claves desconocidas. Así, cuando el
 * esquema evoluciona, el contenido antiguo sigue funcionando en la web y en el panel.
 */
export function normalizeFieldsData(
  fieldsRecord: Record<string, FieldSchema>,
  data: unknown,
  config: CmsConfig
): Record<string, unknown> {
  const source = isRecord(data) ? data : {};
  const result: Record<string, unknown> = { ...source };
  for (const [key, field] of Object.entries(fieldsRecord)) {
    const next = normalizeFieldValue(field, source[key], config);
    if (next === undefined) {
      delete result[key];
    } else {
      result[key] = next;
    }
  }
  return result;
}

function normalizeBlock(block: BlockInstance, config: CmsConfig): BlockInstance {
  const schema = config.blocks[block._type];
  return {
    ...block,
    _visible: block._visible !== false,
    data: schema
      ? normalizeFieldsData(schema.fields, block.data, config)
      : isRecord(block.data)
        ? block.data
        : {},
  };
}

/** Campos fijos y bloques permitidos de una página, sea declarada o creada desde el panel. */
export function getPageDefinition(
  config: CmsConfig,
  pageId: string
): { fields?: Record<string, FieldSchema>; allowedBlocks?: string[] } | undefined {
  return config.pages[pageId] ?? config.dynamicPages;
}

export function normalizePageData(config: CmsConfig, pageId: string, raw: unknown): PageData {
  if (!isRecord(raw)) {
    throw new Error(`Los datos de la página "${pageId}" deben ser un objeto JSON.`);
  }
  const page = raw as unknown as PageData;
  const fieldsRecord = getPageDefinition(config, pageId)?.fields;
  return {
    ...page,
    slug: page.slug || pageId,
    title: page.title || config.pages[pageId]?.label || pageId,
    blocks: (Array.isArray(page.blocks) ? page.blocks : [])
      .filter((block) => isRecord(block) && typeof block._type === 'string')
      .map((block, index) =>
        normalizeBlock({ ...block, _id: block._id || `${block._type}-${index + 1}` }, config)
      ),
    ...(fieldsRecord ? { fields: normalizeFieldsData(fieldsRecord, page.fields, config) } : {}),
  };
}

/** Construye el esquema Zod que valida datos reales contra un FieldSchema. */
export function buildFieldValueZodSchema(field: FieldSchema, config?: CmsConfig): z.ZodType {
  let schema: z.ZodType;
  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'richtext':
      schema =
        typeof field.maxLength === 'number'
          ? z.string().max(field.maxLength, `Máximo ${field.maxLength} caracteres.`)
          : z.string();
      break;
    case 'number': {
      let num = z.number('Debe ser un número.');
      if (typeof field.min === 'number') num = num.min(field.min, `El mínimo es ${field.min}.`);
      if (typeof field.max === 'number') num = num.max(field.max, `El máximo es ${field.max}.`);
      schema = num;
      break;
    }
    case 'boolean':
      schema = z.boolean();
      break;
    case 'select': {
      const allowed = field.options.map((option) => option.value);
      schema = z.string().refine((value) => allowed.includes(value), {
        message: `Valor no permitido. Opciones: ${allowed.join(', ')}.`,
      });
      break;
    }
    case 'link':
      schema = z.object({
        label: z.string(),
        url: z.string().refine((value) => !/^\s*(javascript|vbscript|data):/i.test(value), {
          message: 'Enlace no permitido.',
        }),
        newTab: z.boolean().optional(),
      });
      break;
    case 'gallery':
      schema = z.array(z.object({ src: z.string(), alt: z.string().optional() }));
      break;
    case 'tags':
      schema = z.array(z.string());
      break;
    case 'group':
      schema = buildFieldsRecordZodSchema(field.fields, config);
      break;
    case 'list':
      schema = z.array(buildFieldsRecordZodSchema(field.fields, config));
      break;
    case 'blocks': {
      let list = z.array(buildBlockInstanceZodSchema(config, field.allowedBlocks));
      if (field.max) list = list.max(field.max, `Máximo ${field.max} bloques.`);
      schema = list;
      break;
    }
    case 'custom':
      schema = z.unknown();
      break;
    default:
      schema = z.string();
  }

  if (field.defaultValue !== undefined) {
    schema = schema.default(field.defaultValue as never);
  } else if (field.required === false) {
    schema = schema.optional();
  }
  return schema;
}

export function buildFieldsRecordZodSchema(
  fieldsRecord: Record<string, FieldSchema>,
  config?: CmsConfig
): z.ZodObject<Record<string, z.ZodType>> {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(fieldsRecord)) {
    shape[key] = buildFieldValueZodSchema(field, config);
  }
  return z.object(shape);
}

const pixels = z.number().min(-400).max(4000).optional();
const blockStyleZodSchema = z.object({
  paddingTop: pixels,
  paddingBottom: pixels,
  marginTop: pixels,
  marginBottom: pixels,
  maxWidth: pixels,
  radius: pixels,
  background: z.string().optional(),
  backgroundImage: z.string().optional(),
  textColor: z.string().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  hideOn: z.array(z.enum(['mobile', 'tablet', 'desktop'])).optional(),
  anchor: z
    .string()
    .regex(/^[a-zA-Z0-9_-]*$/, 'El ancla solo admite letras, números y guiones.')
    .optional(),
  className: z.string().optional(),
});

function buildBlockInstanceZodSchema(
  config: CmsConfig | undefined,
  allowedBlocks?: ReadonlyArray<string>
): z.ZodType {
  return z
    .object({
      _id: z.string().min(1),
      _type: z.string().min(1),
      _visible: z.boolean().default(true),
      _style: blockStyleZodSchema.optional(),
      _locked: z.boolean().optional(),
      data: z.record(z.string(), z.unknown()),
    })
    .superRefine((block, ctx) => {
      if (!config) return;
      const schema = config.blocks[block._type];
      if (!schema) {
        ctx.addIssue({
          code: 'custom',
          path: ['_type'],
          message: `Tipo de bloque desconocido: "${block._type}".`,
        });
        return;
      }
      if (allowedBlocks && !allowedBlocks.includes(block._type)) {
        ctx.addIssue({
          code: 'custom',
          path: ['_type'],
          message: `El bloque "${block._type}" no está permitido aquí.`,
        });
      }
      const parsed = buildFieldsRecordZodSchema(schema.fields, config).safeParse(block.data);
      for (const issue of parsed.success ? [] : parsed.error.issues) {
        ctx.addIssue({ code: 'custom', path: ['data', ...issue.path], message: issue.message });
      }
    });
}

export function buildPageDataZodSchema(config: CmsConfig, pageId?: string): z.ZodType {
  const definition = pageId ? getPageDefinition(config, pageId) : undefined;
  return z.object({
    slug: z.string().min(1),
    title: z.string().min(1, 'La página necesita un título.'),
    seo: z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
        ogImage: z.string().optional(),
      })
      .optional(),
    published: z.boolean().optional(),
    fields: definition?.fields
      ? buildFieldsRecordZodSchema(definition.fields, config)
      : z.record(z.string(), z.unknown()).optional(),
    blocks: z.array(buildBlockInstanceZodSchema(config, definition?.allowedBlocks)),
  });
}

/**
 * Extrae el mapa de variables CSS ({ '--var': 'valor' }) de un objeto de datos Global según su esquema.
 */
export function extractCssVarsFromFields(
  fieldsSchema: Record<string, FieldSchema>,
  data: Record<string, unknown>
): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const [key, field] of Object.entries(fieldsSchema)) {
    const rawVal = data[key] ?? field.defaultValue;
    if (field.cssVar && rawVal !== undefined && rawVal !== null && typeof rawVal !== 'object') {
      vars[field.cssVar] = String(rawVal);
    }
    if (field.type === 'group' && rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
      Object.assign(vars, extractCssVarsFromFields(field.fields, rawVal as Record<string, unknown>));
    }
  }

  return vars;
}

/**
 * Constructores ergonómicos y fuertemente tipados para definir campos en `cms.config.ts`.
 */
export const fields = {
  text<const TOpts extends Omit<TextField, 'type'>>(options: TOpts): TOpts & { type: 'text' } {
    return { ...options, type: 'text' };
  },

  textarea<const TOpts extends Omit<TextField, 'type'>>(
    options: TOpts
  ): TOpts & { type: 'textarea' } {
    return { ...options, type: 'textarea' };
  },

  richtext<const TOpts extends Omit<TextField, 'type'>>(
    options: TOpts
  ): TOpts & { type: 'richtext' } {
    return { ...options, type: 'richtext' };
  },

  number<const TOpts extends Omit<NumberField, 'type'>>(
    options: TOpts
  ): TOpts & { type: 'number' } {
    return { ...options, type: 'number' };
  },

  boolean<const TOpts extends Omit<BooleanField, 'type'>>(
    options: TOpts
  ): TOpts & { type: 'boolean' } {
    return { ...options, type: 'boolean' };
  },

  color<const TOpts extends Omit<ColorField, 'type'>>(
    options: TOpts
  ): TOpts & { type: 'color' } {
    return { ...options, type: 'color' };
  },

  select<
    const TValue extends string,
    const TOpts extends Omit<SelectField<TValue>, 'type' | 'options'> & {
      options: ReadonlyArray<SelectOption<TValue>>;
    },
  >(options: TOpts): TOpts & { type: 'select' } {
    return { ...options, type: 'select' };
  },

  image<const TOpts extends Omit<ImageField, 'type'>>(
    options: TOpts
  ): TOpts & { type: 'image' } {
    return { ...options, type: 'image' };
  },

  link<const TOpts extends Omit<LinkField, 'type'>>(options: TOpts): TOpts & { type: 'link' } {
    return { ...options, type: 'link' };
  },

  gallery<const TOpts extends Omit<GalleryField, 'type'>>(options: TOpts): TOpts & { type: 'gallery' } {
    return { ...options, type: 'gallery' };
  },

  date<const TOpts extends Omit<DateField, 'type'>>(options: TOpts): TOpts & { type: 'date' } {
    return { ...options, type: 'date' };
  },

  icon<const TOpts extends Omit<IconField, 'type'>>(options: TOpts): TOpts & { type: 'icon' } {
    return { ...options, type: 'icon' };
  },

  tags<const TOpts extends Omit<TagsField, 'type'>>(options: TOpts): TOpts & { type: 'tags' } {
    return { ...options, type: 'tags' };
  },

  reference<const TOpts extends Omit<ReferenceField, 'type'>>(options: TOpts): TOpts & { type: 'reference' } {
    return { ...options, type: 'reference' };
  },

  blocks<const TOpts extends Omit<BlocksField, 'type'>>(options: TOpts): TOpts & { type: 'blocks' } {
    return { ...options, type: 'blocks' };
  },

  custom<const TOpts extends Omit<CustomField, 'type'>>(options: TOpts): TOpts & { type: 'custom' } {
    return { ...options, type: 'custom' };
  },

  group<
    const TGroupFields extends Record<string, FieldSchema>,
    const TOpts extends Omit<GroupField<TGroupFields>, 'type' | 'fields'> & {
      fields: TGroupFields;
    },
  >(options: TOpts): TOpts & { type: 'group' } {
    return { ...options, type: 'group' };
  },

  list<
    const TListFields extends Record<string, FieldSchema>,
    const TOpts extends Omit<ListField<TListFields>, 'type' | 'fields'> & {
      fields: TListFields;
    },
  >(options: TOpts): TOpts & { type: 'list' } {
    return { ...options, type: 'list' };
  },
};

/** Declara un bloque. Se exporta por defecto desde `src/cms/blocks/<tipo>.cms.ts`. */
export function defineBlock<
  const TFields extends Record<string, FieldSchema>,
  const TBlock extends BlockSchema<TFields> & { fields: TFields },
>(block: TBlock): TBlock {
  return block;
}

/** Pieza reutilizable. Se exporta por defecto desde `src/cms/extensions/<nombre>.cms.ts`. */
export function defineExtension(extension: CmsExtension): CmsExtension {
  return extension;
}

export function mergeAdmin(base: AdminConfig, extra: AdminConfig | undefined): AdminConfig {
  if (!extra) return base;
  return {
    ...base,
    ...extra,
    brand: { ...base.brand, ...extra.brand },
    theme: {
      ...base.theme,
      ...extra.theme,
      dark: { ...base.theme?.dark, ...extra.theme?.dark },
      light: { ...base.theme?.light, ...extra.theme?.light },
    },
    widgets: { ...base.widgets, ...extra.widgets },
    panels: { ...base.panels, ...extra.panels },
    nav: [...(base.nav ?? []), ...(extra.nav ?? [])],
    palette: [...new Set([...(base.palette ?? []), ...(extra.palette ?? [])])],
    dashboard: {
      ...base.dashboard,
      ...extra.dashboard,
      shortcuts: [...(base.dashboard?.shortcuts ?? []), ...(extra.dashboard?.shortcuts ?? [])],
    },
  };
}

/** Comprueba la config completa, con lo descubierto en `src/cms/`, y explica cada fallo. */
export function validateCmsConfig(config: CmsConfig): void {
  const result = cmsConfigZodSchema.safeParse(config);
  if (result.success) return;
  const lines = result.error.issues.map(
    (problem) => `  - ${problem.path.join('.') || '(raíz)'}: ${problem.message}`
  );
  throw new Error(`[astromeleon] La configuración del CMS no es válida:\n${lines.join('\n')}`);
}

/** Configuración del CMS de una web. La valida el plugin al cargarla. */
export function defineCmsConfig<
  const TGlobals extends Record<string, GlobalSchema> = Record<string, never>,
  const TBlocks extends Record<string, BlockSchema> = Record<string, never>,
  const TPages extends Record<string, PageSchema> = Record<string, never>,
  const TCollections extends Record<string, CollectionSchema> = Record<string, never>,
>(
  input: CmsConfigInput<TGlobals, TBlocks, TPages, TCollections>
): CmsConfig<TGlobals, TBlocks, TPages, TCollections> {
  const extensions = input.extensions ?? [];
  const merge = <T extends object>(
    key: 'globals' | 'blocks' | 'pages' | 'collections',
    own: T | undefined
  ): T => Object.assign({}, ...extensions.map((extension) => extension[key] ?? {}), own ?? {}) as T;

  const normalized: CmsConfig<TGlobals, TBlocks, TPages, TCollections> = {
    siteName: input.siteName,
    mediaDir: (input.mediaDir ?? 'public/uploads').replace(/\\/g, '/').replace(/\/+$/, ''),
    mediaPublicPath: (input.mediaPublicPath ?? '/uploads').replace(/\/+$/, '') || '/uploads',
    adminPath: normalizeAdminPath(input.adminPath ?? DEFAULT_ADMIN_PATH),
    apiBaseUrl: input.apiBaseUrl ? input.apiBaseUrl.replace(/\/+$/, '') : undefined,
    globals: merge('globals', input.globals),
    blocks: merge('blocks', input.blocks),
    pages: merge('pages', input.pages),
    collections: merge('collections', input.collections),
    dynamicPages: input.dynamicPages,
    admin: [...extensions.map((extension) => extension.admin), input.admin].reduce<AdminConfig>(
      mergeAdmin,
      {}
    ),
  };

  return normalized;
}
