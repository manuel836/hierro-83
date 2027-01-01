/** El SDK de archivos tarda en cargar y casi ninguna ruta lo usa: solo se carga al firmar o borrar. */
import { beforeAll, expect, test, vi } from 'vitest';

const loaded = vi.hoisted(() => [] as string[]);
vi.mock('@aws-sdk/client-s3', async (original) => {
  loaded.push('client');
  return original();
});
vi.mock('@aws-sdk/s3-request-presigner', () => {
  loaded.push('presigner');
  return { getSignedUrl: async (_: unknown, command: { input: { Key: string } }) => `firmado:${command.input.Key}` };
});
vi.mock('@aws-sdk/s3-presigned-post', () => {
  loaded.push('post');
  return { createPresignedPost: async (_: unknown, { Key }: { Key: string }) => ({ url: 'subir', fields: { key: Key } }) };
});

beforeAll(() => vi.stubEnv('AWS_ENDPOINT_URL_S3', 'http://127.0.0.1:9'));

test('abrir la base no carga el SDK; la carpeta ajena se niega sin cargarlo', async () => {
  await import('../lib/db/server');
  const { userStorage } = await import('../lib/storage/s3');
  const bucket = userStorage(() => 'ana').from('progress-photos');
  for (const path of ['beto/1.jpg', 'ana/../beto/1.jpg', 'ana//1.jpg']) {
    expect((await bucket.createSignedUrl(path, 60)).error).toMatchObject({ message: 'forbidden_path' });
    expect((await bucket.createSignedUpload(path, { contentType: 'image/png', maxBytes: 1 })).error).toMatchObject({ message: 'forbidden_path' });
  }
  expect(loaded).toEqual([]);

  const [one, two] = await Promise.all([bucket.createSignedUrl('ana/1.jpg', 60), bucket.createSignedUrl('ana/2.jpg', 60)]);
  expect([one.data?.signedUrl, two.data?.signedUrl]).toEqual(['firmado:ana/1.jpg', 'firmado:ana/2.jpg']);
  expect((await bucket.createSignedUpload('ana/3.jpg', { contentType: 'image/png', maxBytes: 1 })).data).toEqual({ signedUrl: 'subir', fields: { key: 'ana/3.jpg' } });
  expect([...loaded].sort()).toEqual(['client', 'post', 'presigner']);
});

test('borrar una cuenta toca solo su carpeta, en los dos lugares, y avisa si algo no se borró', async () => {
  const { S3Client } = await import('@aws-sdk/client-s3');
  const { userStorage } = await import('../lib/storage/s3');
  type Sent = { Bucket: string; Prefix?: string; Delete?: { Objects: { Key: string }[] } };
  const sent: Sent[] = [];
  const left: Record<string, string[]> = { 'progress-photos': ['ana/1.jpg'], 'set-videos': ['ana/2.mp4'] };
  let fails = false;
  vi.spyOn(S3Client.prototype, 'send').mockImplementation((async ({ input }: { input: Sent }) => {
    sent.push(input);
    if (!input.Delete) return { Contents: left[input.Bucket].map((Key) => ({ Key })) };
    if (fails) return { Errors: [{ Key: 'ana/1.jpg' }] };
    left[input.Bucket] = [];
    return {};
  }) as never);

  await userStorage(() => 'ana').removeAll();
  const lists = sent.filter((input) => !input.Delete);
  expect(new Set(lists.map(({ Prefix }) => Prefix))).toEqual(new Set(['ana/']));
  expect(sent.filter((input) => input.Delete).map(({ Bucket, Delete }) => [Bucket, Delete!.Objects])).toEqual([
    ['progress-photos', [{ Key: 'ana/1.jpg' }]],
    ['set-videos', [{ Key: 'ana/2.mp4' }]],
  ]);

  left['progress-photos'] = ['ana/1.jpg'];
  fails = true;
  await expect(userStorage(() => 'ana').removeAll()).rejects.toThrow('files_delete_failed');
});
