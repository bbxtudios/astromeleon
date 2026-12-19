export interface StoredFile {
  path: string;
  content: string; // UTF-8 para texto/json/md, base64 si encoding === 'base64'
  encoding: 'utf-8' | 'base64';
  sha?: string;
}

export interface FileChangeOperation {
  action: 'upsert' | 'delete';
  path: string;
  content?: string;
  encoding?: 'utf-8' | 'base64';
  /** Revisión del archivo cuando se empezó a editar; si ya no coincide, hay conflicto. */
  expectedRev?: string;
}

export interface PublishResult {
  commitSha?: string;
  commitUrl?: string;
  filesUpdated: number;
  timestamp: string;
  mode: 'local' | 'github';
}

export interface MediaAsset {
  name: string;
  path: string; // ej: 'public/uploads/hero.jpg'
  publicUrl: string; // ej: '/uploads/hero.jpg'
  /** URL alternativa mientras la web desplegada aún no la sirve. */
  previewUrl?: string;
  size?: number;
  sha?: string;
}

export interface StorageAdapter {
  readonly mode: 'local' | 'github';
  readFile(path: string): Promise<StoredFile | null>;
  listFiles(directory: string): Promise<string[]>;
  listMedia(mediaDir: string, publicPrefix: string): Promise<MediaAsset[]>;
  publishBatch(
    operations: FileChangeOperation[],
    commitMessage: string
  ): Promise<PublishResult>;
}
