/** Lo común de las rutas de copias. */
import { NutritionError } from '../nutrition/errors';
import { backupDaySchema } from '../validation/backup';
import { MAX_FILE_BYTES, openCopy } from './file';
import type { Copy } from './plan';
import { backupReady, userShelf, type Shelf } from './shelf';

export function shelfFor(userId: string): Shelf {
  if (!backupReady()) throw new NutritionError(503, 'backup_off');
  return userShelf(userId);
}

/** La copia de un día, o la del archivo que manda: esa no necesita el almacén. */
export async function requestedCopy(request: Request, userId: string): Promise<Copy> {
  if (request.headers.get('content-type')?.startsWith('application/gzip')) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE_BYTES) {
      throw new NutritionError(400, 'invalid_input');
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_FILE_BYTES) throw new NutritionError(400, 'invalid_input');
    return openCopy(bytes);
  }
  const body = backupDaySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) throw new NutritionError(400, 'invalid_input');
  const bytes = await shelfFor(userId).read(body.data.day);
  if (!bytes) throw new NutritionError(404, 'backup_missing');
  return openCopy(bytes, true);
}
