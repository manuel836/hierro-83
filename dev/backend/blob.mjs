/**
 * Almacén de mentira: lo que el cliente de @vercel/blob usa para guardar,
 * listar, leer y borrar copias privadas. Vive en memoria.
 * Solo: `node dev/backend/blob.mjs`.
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const PORT = 54335;
export const BLOB_URL = `http://127.0.0.1:${PORT}`;
export const BLOB_TOKEN = 'vercel_blob_rw_local_secreto';

/** pathname → { bytes, contentType, uploadedAt, etag } */
const files = new Map();

const describe = (pathname) => {
  const { bytes, contentType, uploadedAt, etag } = files.get(pathname);
  const url = `${BLOB_URL}/${pathname}`;
  return {
    url,
    downloadUrl: `${url}?download=1`,
    pathname,
    size: bytes.length,
    contentType,
    contentDisposition: `attachment; filename="${pathname.split('/').pop()}"`,
    cacheControl: 'private, max-age=2592000',
    uploadedAt,
    etag,
  };
};

/** El cliente manda la ruta o la dirección completa. */
const toPathname = (value) =>
  value.startsWith(`${BLOB_URL}/`) ? decodeURIComponent(new URL(value).pathname.slice(1)) : value;

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function answer(request, response) {
  const json = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  const fail = (status, code, message) => json(status, { error: { code, message } });
  if (request.headers.authorization !== `Bearer ${BLOB_TOKEN}`) {
    return fail(403, 'forbidden', 'Access denied');
  }
  const { pathname, searchParams } = new URL(request.url, BLOB_URL);

  if (request.method === 'POST' && pathname === '/delete') {
    const { urls } = JSON.parse((await readBody(request)).toString());
    for (const url of urls) files.delete(toPathname(url));
    return json(200, null);
  }
  if (request.method === 'PUT' && pathname === '/') {
    const path = searchParams.get('pathname');
    const bytes = await readBody(request);
    if (request.headers['x-vercel-blob-access'] !== 'private') {
      return fail(400, 'bad_request', 'Cannot use public access on a private store');
    }
    if (files.has(path) && request.headers['x-allow-overwrite'] !== '1') {
      return fail(400, 'bad_request', 'This blob already exists, use `allowOverwrite: true`');
    }
    files.set(path, {
      bytes,
      contentType: request.headers['x-content-type'] ?? 'application/octet-stream',
      uploadedAt: new Date().toISOString(),
      etag: `"${createHash('md5').update(bytes).digest('hex')}"`,
    });
    return json(200, describe(path));
  }
  if (request.method === 'GET' && pathname === '/' && searchParams.has('url')) {
    const path = toPathname(searchParams.get('url'));
    return files.has(path) ? json(200, describe(path)) : fail(404, 'not_found', 'Not found');
  }
  if (request.method === 'GET' && pathname === '/') {
    const limit = Number(searchParams.get('limit') ?? 1000);
    const after = searchParams.get('cursor') ?? '';
    const found = [...files.keys()]
      .filter((path) => path.startsWith(searchParams.get('prefix') ?? '') && path > after)
      .sort();
    const page = found.slice(0, limit);
    const hasMore = found.length > limit;
    return json(200, {
      blobs: page.map(describe),
      hasMore,
      ...(hasMore && { cursor: page[page.length - 1] }),
    });
  }
  if (request.method === 'GET') {
    const file = files.get(decodeURIComponent(pathname.slice(1)));
    if (!file) return fail(404, 'not_found', 'Not found');
    response.writeHead(200, {
      'Content-Type': file.contentType,
      'Content-Length': file.bytes.length,
      'Last-Modified': new Date(file.uploadedAt).toUTCString(),
      ETag: file.etag,
    });
    return response.end(file.bytes);
  }
  return fail(400, 'bad_request', 'Unsupported');
}

export async function startBlob() {
  const server = createServer((request, response) => {
    answer(request, response).catch(() => {
      response.writeHead(500);
      response.end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await startBlob();
  console.log(`VERCEL_BLOB_API_URL=${BLOB_URL}\nBLOB_READ_WRITE_TOKEN=${BLOB_TOKEN}`);
}
