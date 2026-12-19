import { defineCmsConfig, fields } from '../src/config.js';
import type {
  BlockInstance,
  CmsConfig,
  FileChangeOperation,
  StorageAdapter,
  StoredFile,
} from '../src/types.js';

export const config: CmsConfig = defineCmsConfig({
  siteName: 'Prueba',
  mediaDir: 'public/uploads',
  mediaPublicPath: '/uploads',
  globals: {
    settings: {
      label: 'Ajustes',
      path: 'src/data/settings.json',
      fields: {
        siteName: fields.text({ label: 'Nombre', defaultValue: 'Sin nombre' }),
        contact: fields.link({ label: 'Contacto', required: false }),
      },
    },
  },
  blocks: {
    text: { label: 'Texto', fields: { content: fields.text({ label: 'Texto' }) } },
    columns: {
      label: 'Columnas',
      fields: {
        columns: fields.list({
          label: 'Columnas',
          fields: { content: fields.blocks({ label: 'Columna' }) },
        }),
      },
    },
  },
  pages: {
    home: {
      label: 'Inicio',
      path: 'src/data/home.json',
      previewPath: '/',
      allowedBlocks: ['text', 'columns'],
    },
  },
  dynamicPages: { directory: 'src/data/pages' },
  collections: {
    blog: {
      label: 'Blog',
      directory: 'src/content/blog',
      format: 'mdx',
      slugField: 'title',
      fields: { title: fields.text({ label: 'Título' }) },
    },
  },
});

export const text = (id: string, content = id): BlockInstance => ({
  _id: id,
  _type: 'text',
  _visible: true,
  data: { content },
});

export const columns = (id: string, ...content: BlockInstance[][]): BlockInstance => ({
  _id: id,
  _type: 'columns',
  _visible: true,
  data: { columns: content.map((blocks) => ({ content: blocks })) },
});

/** Repositorio en memoria. */
export class MemoryAdapter implements StorageAdapter {
  public published: FileChangeOperation[] = [];
  constructor(
    public readonly mode: 'local' | 'github',
    private readonly files: Record<string, string>
  ) {}
  async readFile(path: string): Promise<StoredFile | null> {
    const content = this.files[path];
    return content === undefined
      ? null
      : { path, content, encoding: 'utf-8', sha: `sha-${content.length}` };
  }
  async listFiles(directory: string) {
    return Object.keys(this.files).filter((path) => path.startsWith(`${directory}/`));
  }
  async listMedia() {
    return [];
  }
  async publishBatch(operations: FileChangeOperation[]) {
    this.published = operations;
    return {
      commitSha: 'abc',
      filesUpdated: operations.length,
      timestamp: new Date(0).toISOString(),
      mode: this.mode,
    };
  }
}
