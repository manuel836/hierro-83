import type { S3Client } from '@aws-sdk/client-s3';

/**
 * Archivos privados en Neon Object Storage (API de S3).
 *
 * La credencial abre TODOS los archivos y no hay RLS que la limite:
 * el permiso lo da este módulo. Cada quien solo toca su carpeta, que
 * se llama como su id (`<userId>/...`), y la credencial nunca sale
 * del servidor: el navegador recibe permisos firmados y cortos.
 *
 * El SDK se carga al usarse, no al importar este módulo: casi todas las
 * rutas lo importan (lib/db/server.ts) y muy pocas tocan archivos.
 */
export const PHOTOS_BUCKET = 'progress-photos';
export const VIDEOS_BUCKET = 'set-videos';
const UPLOAD_TTL_S = 900;

export interface SignedUpload {
  signedUrl: string;
  /** Campos que el formulario debe enviar antes del archivo. */
  fields: Record<string, string>;
}

type Result<T> = Promise<{ data: T | null; error: unknown }>;

export interface BucketClient {
  createSignedUrl(path: string, ttlS: number): Result<{ signedUrl: string }>;
  createSignedUpload(
    path: string,
    limits: { contentType: string; maxBytes: number },
  ): Result<SignedUpload>;
}

export interface FileStorage {
  from(bucket: string): BucketClient;
}

const sdk = () => import('@aws-sdk/client-s3');

let s3: S3Client | null = null;
async function getS3(): Promise<S3Client> {
  if (s3) return s3;
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  if (!endpoint) throw new Error('Falta AWS_ENDPOINT_URL_S3 en el entorno.');
  const { S3Client } = await sdk();
  s3 ??= new S3Client({
    endpoint,
    // En Vercel, AWS_REGION es la región de la función, no la de Neon.
    region:
      /\.([a-z]+-[a-z]+-\d)\.aws\.neon\.tech/.exec(endpoint)?.[1] ??
      process.env.AWS_REGION ??
      'us-east-2',
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  return s3;
}

export function isOwnPath(userId: string, path: string): boolean {
  return (
    path.startsWith(`${userId}/`) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

export function userStorage(getUserId: () => string): FileStorage & {
  removeAll(): Promise<void>;
} {
  const attempt = async <T>(path: string, run: () => Promise<T>) => {
    if (!isOwnPath(getUserId(), path)) {
      return { data: null, error: new Error('forbidden_path') };
    }
    try {
      return { data: await run(), error: null };
    } catch (error) {
      return { data: null, error };
    }
  };
  return {
    from: (bucket) => ({
      createSignedUrl: (path, ttlS) =>
        attempt(path, async () => {
          const [{ GetObjectCommand }, { getSignedUrl }, client] = await Promise.all([
            sdk(),
            import('@aws-sdk/s3-request-presigner'),
            getS3(),
          ]);
          const command = new GetObjectCommand({ Bucket: bucket, Key: path });
          return { signedUrl: await getSignedUrl(client, command, { expiresIn: ttlS }) };
        }),
      createSignedUpload: (path, { contentType, maxBytes }) =>
        attempt(path, async () => {
          const [{ createPresignedPost }, client] = await Promise.all([
            import('@aws-sdk/s3-presigned-post'),
            getS3(),
          ]);
          const { url, fields } = await createPresignedPost(client, {
            Bucket: bucket,
            Key: path,
            Fields: { 'Content-Type': contentType },
            Conditions: [
              ['content-length-range', 1, maxBytes],
              ['eq', '$Content-Type', contentType],
            ],
            Expires: UPLOAD_TTL_S,
          });
          return { signedUrl: url, fields };
        }),
    }),
    /** Borra todos los archivos del usuario (al borrar su cuenta). */
    async removeAll() {
      const Prefix = `${getUserId()}/`;
      const [{ DeleteObjectsCommand, ListObjectsV2Command }, client] = await Promise.all([sdk(), getS3()]);
      for (const Bucket of [PHOTOS_BUCKET, VIDEOS_BUCKET]) {
        for (;;) {
          const page = await client.send(
            new ListObjectsV2Command({ Bucket, Prefix }),
          );
          const Objects = (page.Contents ?? []).map(({ Key }) => ({ Key: Key! }));
          if (Objects.length === 0) break;
          const result = await client.send(
            new DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } }),
          );
          if (result.Errors?.length) throw new Error('files_delete_failed');
        }
      }
    },
  };
}
