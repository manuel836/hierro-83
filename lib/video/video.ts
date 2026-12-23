/**
 * Vídeos de series — Hierro 83 (T12).
 *
 * La serie guarda solo la ruta (`sets.video_url`); el archivo vive
 * en el bucket privado `set-videos`. El navegador lo sube con un
 * formulario firmado que limita tipo (MP4) y tamaño (100 MB), y se
 * lee con una URL firmada de 15 minutos, como las fotos (T7).
 */
import type { DbClient } from '../db/client';
import { VIDEOS_BUCKET, type FileStorage } from '../storage/s3';
import { z } from 'zod';

/** Solo MP4, 100 MB como máximo. */
export const VIDEO_MIME = 'video/mp4';
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const VIDEO_BUCKET = VIDEOS_BUCKET;
/** Las URLs firmadas de vídeo duran 15 minutos. */
export const VIDEO_SIGNED_URL_TTL_S = 900;

export const videoUploadSchema = z.object({
  mimeType: z.string(),
  sizeBytes: z.number().int().min(1),
});

export type VideoUploadInput = z.infer<typeof videoUploadSchema>;

/** ¿Pasa el archivo el filtro de formato y tamaño? */
export function validateVideoUpload(input: VideoUploadInput): {
  valid: boolean;
  reason?: string;
} {
  if (input.mimeType !== VIDEO_MIME) {
    return { valid: false, reason: 'only_mp4' };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { valid: false, reason: 'empty_file' };
  }
  if (input.sizeBytes > MAX_VIDEO_BYTES) {
    return { valid: false, reason: 'too_large' };
  }
  return { valid: true };
}

/** Ruta en Storage: un vídeo por serie, por usuario. */
export function videoStoragePath(
  userId: string,
  setId: string,
  ext = 'mp4',
): string {
  return `${userId}/${setId}.${ext}`;
}

/** Consultas y archivos del usuario. */
export type VideoStoreClient = DbClient & { storage: FileStorage };

/**
 * Pide la subida de un vídeo para una serie propia: valida el
 * archivo, genera la URL firmada de subida y registra la ruta
 * en `sets.video_url`. La serie de otro usuario se rechaza.
 */
export async function requestSetVideoUpload(
  client: VideoStoreClient,
  userId: string,
  setId: string,
  input: VideoUploadInput,
): Promise<{
  uploadUrl: string;
  uploadFields: Record<string, string>;
  path: string;
}> {
  const check = validateVideoUpload(input);
  if (!check.valid) throw new Error('invalid_video');
  const { data: set, error: setError } = await client
    .from('sets')
    .select('id,user_id,video_url')
    .eq('id', setId)
    .eq('user_id', userId)
    .single();
  if (setError || !set) throw new Error('set_not_found');
  const path = videoStoragePath(userId, setId);
  const { data, error } = await client.storage
    .from(VIDEO_BUCKET)
    .createSignedUpload(path, {
      contentType: VIDEO_MIME,
      maxBytes: MAX_VIDEO_BYTES,
    });
  if (error || !data) throw new Error('video_upload_url_failed');
  const { error: updateError } = await client
    .from('sets')
    .update({ video_url: path, updated_at: new Date().toISOString() })
    .eq('id', setId)
    .eq('user_id', userId)
    .select('id')
    .single();
  if (updateError) throw new Error('video_register_failed');
  return { uploadUrl: data.signedUrl, uploadFields: data.fields, path };
}

/**
 * URL firmada de LECTURA de un vídeo propio (15 min), como
 * las fotos de progreso (T7). Nunca una URL pública permanente.
 */
export async function getSignedVideoUrl(
  client: VideoStoreClient,
  userId: string,
  setId: string,
): Promise<{ signedUrl: string; expiresInSeconds: number }> {
  const path = videoStoragePath(userId, setId);
  const { data, error } = await client.storage
    .from(VIDEO_BUCKET)
    .createSignedUrl(path, VIDEO_SIGNED_URL_TTL_S);
  if (error || !data) throw new Error('video_signed_url_failed');
  return { signedUrl: data.signedUrl, expiresInSeconds: VIDEO_SIGNED_URL_TTL_S };
}
