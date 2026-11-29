export interface PutMediaObjectInput {
  readonly key: string;
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

export interface StoredMediaObject {
  readonly key: string;
  readonly body: ReadableStream | ArrayBuffer;
  readonly contentType: string;
  readonly etag: string;
  readonly size: number;
}

// Cổng trừu tượng thao tác đối tượng hình ảnh trên Cloudflare R2 (04-sdd.md §2).
export interface MediaStoragePort {
  putObject(input: PutMediaObjectInput): Promise<void>;
  getObject(key: string): Promise<StoredMediaObject | null>;
  deleteObject(key: string): Promise<void>;
}
