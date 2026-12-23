export const EXERCISE_IMAGES_BUCKET = 'exercise-images';

/**
 * URL de una ilustración de la biblioteca, o null si no hay. Solo en el
 * servidor. El bucket es de lectura pública: son dibujos, no datos de
 * nadie, y así el navegador los guarda en caché.
 */
export function exerciseImageUrl(key: string | null | undefined): string | null {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  if (!key || !endpoint) return null;
  return `${endpoint.replace(/\/+$/, '')}/${EXERCISE_IMAGES_BUCKET}/${key}`;
}
