import Dexie, { type Table } from 'dexie';

/**
 * Dexie local-first — Hierro 83 (T0).
 *
 * - Tiempos: timestamptz en UTC en concepto (createdAt/updatedAt en
 *   ISO UTC); la fecha de registro (logDate) es fecha LOCAL
 *   America/Mexico_City, guardada como `YYYY-MM-DD` local, nunca
 *   como fecha UTC.
 * - Cada tabla de datos lleva clientId (string, único en el
 *   dispositivo) para que un reintento de sync no duplique el
 *   registro, syncState ('pending' | 'synced' | 'conflict') y
 *   createdAt/updatedAt.
 * - syncQueue es la cola de cambios pendientes de subir (T8).
 */

export type SyncState = 'pending' | 'synced' | 'conflict';
export type SetSide = 'both' | 'left' | 'right';

export interface LocalSession {
  id?: number;
  clientId: string;
  templateId?: string | null;
  status: 'active' | 'paused' | 'completed';
  startedAt: string;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSet {
  id?: number;
  clientId: string;
  sessionId?: string;
  exerciseId?: string;
  /** Posición de la serie en el ejercicio (T8: la cola la necesita). */
  setIndex?: number;
  weightKg: number;
  reps: number;
  rir?: number | null;
  side?: SetSide;
  isWarmup?: boolean;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalFoodLog {
  id?: number;
  clientId: string;
  foodId?: string;
  /** Fecha local America/Mexico_City, `YYYY-MM-DD`. */
  logDate: string;
  meal: string;
  servings: number;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalWeightLog {
  id?: number;
  clientId: string;
  /** Fecha local America/Mexico_City, `YYYY-MM-DD`. */
  logDate: string;
  weightKg: number;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCheckIn {
  id?: number;
  clientId: string;
  /** Fecha local America/Mexico_City, `YYYY-MM-DD`. */
  logDate: string;
  status: 'pending' | 'completed' | 'missed';
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface SyncQueueEntry {
  id?: number;
  entity: 'sessions' | 'sets' | 'foodLogs' | 'weightLogs' | 'checkIns';
  entityClientId: string;
  operation: 'create' | 'update' | 'delete';
  /** Payload serializado en JSON. */
  payload: string;
  createdAt: string;
}

export type NewLocalSet = Omit<
  LocalSet,
  'id' | 'syncState' | 'createdAt' | 'updatedAt'
>;

class Hierro83Db extends Dexie {
  sessions!: Table<LocalSession, number>;
  sets!: Table<LocalSet, number>;
  foodLogs!: Table<LocalFoodLog, number>;
  weightLogs!: Table<LocalWeightLog, number>;
  checkIns!: Table<LocalCheckIn, number>;
  syncQueue!: Table<SyncQueueEntry, number>;

  constructor() {
    super('hierro83');
    this.version(1).stores({
      sessions: '++id, &clientId, syncState, updatedAt, createdAt',
      sets: '++id, &clientId, sessionId, syncState, updatedAt, createdAt',
      foodLogs: '++id, &clientId, logDate, syncState, updatedAt, createdAt',
      weightLogs: '++id, &clientId, logDate, syncState, updatedAt, createdAt',
      checkIns: '++id, &clientId, logDate, syncState, updatedAt, createdAt',
      syncQueue: '++id, entity, entityClientId, createdAt',
    });
  }
}

export const db = new Hierro83Db();

/** Helpers de series locales (offline-first: siempre pending al crear). */
export const localSets = {
  async add(input: NewLocalSet): Promise<number> {
    const now = new Date().toISOString();
    return db.sets.add({
      ...input,
      syncState: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  },
  async get(id: number): Promise<LocalSet | undefined> {
    return db.sets.get(id);
  },
};

/** Encola un cambio para subirlo en el sync (T8). */
export const localSyncQueue = {
  async enqueue(
    entry: Omit<SyncQueueEntry, 'id' | 'createdAt'>,
  ): Promise<number> {
    return db.syncQueue.add({
      ...entry,
      createdAt: new Date().toISOString(),
    });
  },
  async pendingCount(): Promise<number> {
    return db.syncQueue.count();
  },
  /** Cambios que solo existen aquí: en cola o en conflicto. */
  async onlyLocalCount(): Promise<number> {
    const counts = await Promise.all([
      db.syncQueue.count(),
      ...[db.sets, db.foodLogs, db.weightLogs].map((table) =>
        table.where('syncState').equals('conflict').count(),
      ),
    ]);
    return counts.reduce((sum, count) => sum + count, 0);
  },
};
