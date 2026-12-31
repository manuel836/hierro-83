/**
 * Acceso a datos de progreso — Hierro 83 (T7, S16, F05).
 *
 * El cliente de datos es inyectable (patrón T0/T1/T5/T6): las
 * rutas pasan getServerClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos
 * (body_weight_logs.user_id = auth.uid()); el store nunca
 * amplía lo que RLS permite.
 *
 * Reglas duras:
 * - Un peso por usuario y día (índice único
 *   `weight_one_per_user_day` en schema.sql): un segundo
 *   pesaje el mismo día ACTUALIZA el registro, no duplica.
 * - Las fotos viven en Storage (bucket `progress-photos`) y
 *   se leen con URLs firmadas de 15 min (900 s), nunca con
 *   URLs públicas permanentes.
 */
import type { DbClient } from '../db/client';
import { PHOTOS_BUCKET, type FileStorage } from '../storage/s3';
import type {
  MeasurementInput,
  PhotoInput,
  WeightLogInput,
  WeightQueryInput,
} from '../validation/weight';
import type { WeightPoint } from './weight';

/** Mínimo que el store necesita del cliente de datos. */
export type WeightStoreClient = DbClient & { storage: FileStorage };

/** Las URLs firmadas de fotos duran 15 minutos. */
export const PHOTO_SIGNED_URL_TTL_S = 900;

export interface MeasurementPoint {
  id?: string;
  logDate: string;
  metric: MeasurementInput['metric'];
  valueCm: number;
}

export interface ProgressPhoto {
  id?: string;
  logDate: string;
  side: PhotoInput['side'];
  storagePath: string;
  signedUrl: string;
}

interface WeightRow {
  id?: string;
  user_id: string;
  log_date: string;
  weight_kg: number;
  source?: string;
  created_at?: string;
  updated_at?: string;
}

interface MeasurementRow {
  id?: string;
  user_id: string;
  log_date: string;
  metric: string;
  value_cm: number;
  created_at?: string;
}

interface PhotoRow {
  id?: string;
  user_id: string;
  log_date: string;
  storage_path: string;
  side: string;
  created_at?: string;
}

const WEIGHT_COLUMNS = 'id,user_id,log_date,weight_kg,source,created_at,updated_at';
const MEASUREMENT_COLUMNS = 'id,user_id,log_date,metric,value_cm,created_at';
const PHOTO_COLUMNS = 'id,user_id,log_date,storage_path,side,created_at';

function toPoint(row: WeightRow): WeightPoint {
  return { logDate: row.log_date, weightKg: Number(row.weight_kg) };
}

function toMeasurement(row: MeasurementRow): MeasurementPoint {
  return {
    id: row.id,
    logDate: row.log_date,
    metric: row.metric as MeasurementInput['metric'],
    valueCm: Number(row.value_cm),
  };
}

/**
 * Registra un peso. Si ya hay un pesaje ese día, lo actualiza
 * (mismo día = mismo registro, nunca dos filas).
 */
export async function logWeight(
  client: WeightStoreClient,
  userId: string,
  input: WeightLogInput,
): Promise<WeightPoint> {
  // Sin fila ese día, .single() devuelve error (PGRST116 en
  // PostgREST real, 'not found' en el cliente falso de tests):
  // no es un fallo, es el caso "primera vez hoy" → insertar.
  // Un fallo real de lectura se revela en el insert/update.
  const { data: existing } = await client
    .from('body_weight_logs')
    .select(WEIGHT_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', input.logDate)
    .single();
  if (existing) {
    const { data, error } = await client
      .from('body_weight_logs')
      .update({
        weight_kg: input.weightKg,
        source: input.source,
        updated_at: new Date().toISOString(),
      })
      .eq('id', (existing as WeightRow).id)
      .eq('user_id', userId)
      .select(WEIGHT_COLUMNS)
      .single();
    if (error || !data) throw new Error('weight_log_failed');
    return toPoint(data as WeightRow);
  }
  const { data, error } = await client
    .from('body_weight_logs')
    .insert({
      user_id: userId,
      log_date: input.logDate,
      weight_kg: input.weightKg,
      source: input.source,
    })
    .select(WEIGHT_COLUMNS)
    .single();
  if (error || !data) throw new Error('weight_log_failed');
  return toPoint(data as WeightRow);
}

/** Puntos de peso del usuario, en orden por fecha, con rango opcional. */
export async function listWeightPoints(
  client: DbClient,
  userId: string,
  range?: WeightQueryInput,
): Promise<WeightPoint[]> {
  let query = client
    .from('body_weight_logs')
    .select(WEIGHT_COLUMNS)
    .eq('user_id', userId);
  if (range?.from) query = query.gte('log_date', range.from);
  if (range?.to) query = query.lte('log_date', range.to);
  const { data, error } = await query.order('log_date', { ascending: true });
  if (error) throw new Error('weight_list_failed');
  return ((data ?? []) as WeightRow[]).map(toPoint);
}

/** Su pesaje más reciente; null si no tiene. */
export async function latestWeightKg(client: DbClient, userId: string): Promise<number | null> {
  const { data, error } = await client
    .from('body_weight_logs')
    .select(WEIGHT_COLUMNS)
    .eq('user_id', userId)
    .order('log_date', { ascending: false })
    .limit(1);
  if (error) throw new Error('weight_list_failed');
  const row = (data as WeightRow[] | null)?.[0];
  return row ? Number(row.weight_kg) : null;
}

/** Cuántos pesajes hay un día (0 o 1 por el índice único). */
export async function countWeightLogs(
  client: WeightStoreClient,
  userId: string,
  logDate: string,
): Promise<number> {
  const { data, error } = await client
    .from('body_weight_logs')
    .select('id')
    .eq('user_id', userId)
    .eq('log_date', logDate);
  if (error) throw new Error('weight_list_failed');
  return (data ?? []).length;
}

/** Registra una medida (cintura, pecho…). Sin índice único: cada registro es una fila. */
export async function logMeasurement(
  client: WeightStoreClient,
  userId: string,
  input: MeasurementInput,
): Promise<MeasurementPoint> {
  const { data, error } = await client
    .from('body_measurements')
    .insert({
      user_id: userId,
      log_date: input.logDate,
      metric: input.metric,
      value_cm: input.valueCm,
    })
    .select(MEASUREMENT_COLUMNS)
    .single();
  if (error || !data) throw new Error('measurement_create_failed');
  return toMeasurement(data as MeasurementRow);
}

/** Medidas del usuario, en orden por fecha, con rango opcional. */
export async function listMeasurements(
  client: WeightStoreClient,
  userId: string,
  range?: WeightQueryInput,
): Promise<MeasurementPoint[]> {
  let query = client
    .from('body_measurements')
    .select(MEASUREMENT_COLUMNS)
    .eq('user_id', userId);
  if (range?.from) query = query.gte('log_date', range.from);
  if (range?.to) query = query.lte('log_date', range.to);
  const { data, error } = await query.order('log_date', { ascending: true });
  if (error) throw new Error('measurement_list_failed');
  return ((data ?? []) as MeasurementRow[]).map(toMeasurement);
}

/** URL firmada de 15 min para una foto de progreso. */
export async function signedPhotoUrl(
  client: WeightStoreClient,
  storagePath: string,
): Promise<string> {
  const { data, error } = await client.storage
    .from(PHOTOS_BUCKET)
    .createSignedUrl(storagePath, PHOTO_SIGNED_URL_TTL_S);
  if (error || !data?.signedUrl) throw new Error('photo_url_failed');
  return data.signedUrl;
}

/** Guarda los metadatos de una foto ya subida a Storage. */
export async function addPhoto(
  client: WeightStoreClient,
  userId: string,
  input: PhotoInput,
): Promise<Omit<ProgressPhoto, 'signedUrl'>> {
  const { data, error } = await client
    .from('progress_photos')
    .insert({
      user_id: userId,
      log_date: input.logDate,
      storage_path: input.storagePath,
      side: input.side,
    })
    .select(PHOTO_COLUMNS)
    .single();
  if (error || !data) throw new Error('photo_create_failed');
  const row = data as PhotoRow;
  return {
    id: row.id,
    logDate: row.log_date,
    side: row.side as PhotoInput['side'],
    storagePath: row.storage_path,
  };
}

/** Fotos del usuario con su URL firmada de 15 min, en orden por fecha. */
export async function listPhotos(
  client: WeightStoreClient,
  userId: string,
): Promise<ProgressPhoto[]> {
  const { data, error } = await client
    .from('progress_photos')
    .select(PHOTO_COLUMNS)
    .eq('user_id', userId)
    .order('log_date', { ascending: true });
  if (error) throw new Error('photo_list_failed');
  const rows = (data ?? []) as PhotoRow[];
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      logDate: row.log_date,
      side: row.side as PhotoInput['side'],
      storagePath: row.storage_path,
      signedUrl: await signedPhotoUrl(client, row.storage_path),
    })),
  );
}
