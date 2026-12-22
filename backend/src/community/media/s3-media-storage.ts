import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  MediaStorage,
  assertValidMediaKey,
  mediaPublicBaseUrl,
} from './media-storage';

export interface S3MediaStorageOptions {
  bucket: string;
  /** Bucket sans domaine public où attendent les images d'un contenu masqué (facultatif). */
  privateBucket?: string;
  endpoint?: string;
  region: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle: boolean;
}

/** Options lues dans l'environnement (validées par Joi quand MEDIA_DRIVER=s3). */
export function s3OptionsFromEnv(): S3MediaStorageOptions {
  const bucket = process.env.MEDIA_BUCKET?.trim();
  if (!bucket) throw new Error('MEDIA_BUCKET is required when MEDIA_DRIVER=s3');
  return {
    bucket,
    privateBucket: process.env.MEDIA_PRIVATE_BUCKET?.trim() || undefined,
    endpoint: process.env.S3_ENDPOINT?.trim() || undefined,
    // Cloudflare R2 attend « auto ».
    region: process.env.S3_REGION?.trim() || 'auto',
    accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim() || undefined,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim() || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  };
}

/**
 * Pilote S3 (Cloudflare R2, AWS S3, MinIO…). Les objets sont publics en lecture via le domaine
 * public du bucket (`MEDIA_PUBLIC_BASE_URL`, ex. domaine personnalisé R2) ; l'API n'expose jamais
 * les identifiants. Cache de 24 h au plus (`public, max-age=86400`).
 *
 * Avec `MEDIA_PRIVATE_BUCKET`, l'image d'un contenu masqué quitte le bucket public pour ce bucket
 * sans domaine : son URL cesse de répondre dès que le cache du CDN expire ou est purgé
 * (docs/RUNBOOK.md) ; l'auteur et les opérateurs la lisent par l'API. Sans lui, seule la
 * suppression du contenu retire l'objet.
 */
export class S3MediaStorage implements MediaStorage {
  readonly driver = 's3' as const;
  private readonly client: S3Client;

  constructor(
    private readonly options: S3MediaStorageOptions = s3OptionsFromEnv(),
    client?: S3Client,
  ) {
    this.client =
      client ??
      new S3Client({
        region: options.region,
        endpoint: options.endpoint,
        forcePathStyle: options.forcePathStyle,
        credentials:
          options.accessKeyId && options.secretAccessKey
            ? {
                accessKeyId: options.accessKeyId,
                secretAccessKey: options.secretAccessKey,
              }
            : undefined,
      });
  }

  put(key: string, body: Buffer, contentType: string): Promise<void> {
    return this.write(this.options.bucket, key, body, contentType);
  }

  private async write(
    bucket: string,
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    assertValidMediaKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // 24 h au plus : un contenu masqué ou supprimé ne reste pas des mois dans les caches
        // (navigateurs, CDN). Purge immédiate du CDN : docs/RUNBOOK.md, « Modération ».
        CacheControl:
          bucket === this.options.privateBucket
            ? 'private, no-store'
            : 'public, max-age=86400',
      }),
    );
  }

  async delete(key: string): Promise<void> {
    assertValidMediaKey(key);
    // S3 / R2 : supprimer une clé absente réussit (204), l'opération est idempotente.
    for (const bucket of this.buckets()) await this.erase(bucket, key);
  }

  private async erase(bucket: string, key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key }),
    );
  }

  async read(key: string): Promise<Buffer | null> {
    assertValidMediaKey(key);
    for (const bucket of this.buckets()) {
      const data = await this.fetch(bucket, key);
      if (data) return data;
    }
    return null;
  }

  private async fetch(bucket: string, key: string): Promise<Buffer | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if (!res.Body) return null;
      return Buffer.from(await res.Body.transformToByteArray());
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async hide(key: string): Promise<void> {
    await this.move(key, this.options.bucket, this.options.privateBucket);
  }

  async publish(key: string): Promise<void> {
    await this.move(key, this.options.privateBucket, this.options.bucket);
  }

  /** Copie puis efface l'original : une panne entre les deux laisse l'image lisible, jamais perdue. */
  private async move(
    key: string,
    from: string | undefined,
    to: string | undefined,
  ): Promise<void> {
    assertValidMediaKey(key);
    if (!from || !to || from === to) return;
    const data = await this.fetch(from, key);
    if (!data) return;
    await this.write(to, key, data, 'image/webp');
    await this.erase(from, key);
  }

  /** Bucket privé d'abord : c'est là qu'on lit l'image d'un contenu masqué. */
  private buckets(): string[] {
    const { bucket, privateBucket } = this.options;
    return privateBucket ? [privateBucket, bucket] : [bucket];
  }

  publicUrl(key: string): string {
    return `${mediaPublicBaseUrl()}/${key}`;
  }
}
