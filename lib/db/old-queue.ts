/**
 * Lo que dejaron sin subir las versiones anteriores (lib/db/dexie.ts), mirado sin cargar Dexie:
 * pesa 31 KB y casi ningún teléfono trae algo. Nada nuevo se guarda ahí. Solo si hay pendientes
 * se carga lo que los sube.
 */
const NAME = 'hierro83';

/** null si este teléfono no la tiene; mirar no la crea. */
function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME);
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onsuccess = () => {
      const database = request.result;
      // Quien la borre o la actualice no debe esperar a esta lectura.
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = (event) => {
      event.preventDefault();
      if (missing) resolve(null);
      else reject(request.error);
    };
  });
}

type Wanted = { table: string; conflict?: true };

async function count(wanted: Wanted[]): Promise<number> {
  const database = await open();
  if (!database) return 0;
  try {
    const tables = wanted.filter(({ table }) => database.objectStoreNames.contains(table));
    if (tables.length === 0) return 0;
    const transaction = database.transaction(tables.map(({ table }) => table));
    const counts = await Promise.all(
      tables.map(
        ({ table, conflict }) =>
          new Promise<number>((resolve, reject) => {
            const store = transaction.objectStore(table);
            const request = conflict ? store.index('syncState').count('conflict') : store.count();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          }),
      ),
    );
    return counts.reduce((sum, n) => sum + n, 0);
  } finally {
    database.close();
  }
}

/** Cambios viejos por subir. */
export const oldPending = (): Promise<number> => count([{ table: 'syncQueue' }]);

/** Cambios que solo existen aquí: en cola o en conflicto. */
export const oldOnlyLocal = (): Promise<number> =>
  count([
    { table: 'syncQueue' },
    { table: 'sets', conflict: true },
    { table: 'foodLogs', conflict: true },
    { table: 'weightLogs', conflict: true },
  ]);

/** Dexie llegó a cargarse: para borrar, hay que pedírselo a ella. */
let awake = false;

/** Sube lo viejo, si hay; devuelve lo que queda. */
export async function pushOld(): Promise<number> {
  if ((await oldPending()) === 0) return 0;
  const { syncNowViaApi } = await import('../sync/queue');
  awake = true;
  await syncNowViaApi();
  return oldPending();
}

/** Nada de la persona se queda en este teléfono. */
export async function deleteOld(): Promise<void> {
  if (awake) {
    // Con el borrado directo volvería a abrirla, vacía, si iba a media subida.
    const { db } = await import('./dexie');
    return db.delete();
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
