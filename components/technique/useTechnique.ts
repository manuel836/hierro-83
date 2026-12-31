'use client';

import { useCallback, useEffect, useState } from 'react';
import { TechniqueClient, TechniqueError } from '../../lib/technique/client';
import type { DiscSearch, Progress, RunOptions, VideoInfo } from '../../lib/technique/types';

// Fuera del componente: el gesto de regresar del iPhone saca de la pantalla, y al
// volver se puede seguir con el mismo video.
const client = new TechniqueClient();
let opened: VideoInfo | null = null;

/** Detiene lo que esté haciendo. */
const close = () => client.close();

/**
 * El video abierto en el trabajador. Después de `close()` el siguiente pedido
 * vuelve a abrir solo el mismo archivo.
 */
export function useTechnique(onError: (error: unknown) => void) {
  const [info, setInfo] = useState(opened);
  const [opening, setOpening] = useState(false);

  useEffect(() => close, []);
  useEffect(() => {
    opened = info;
  }, [info]);

  /** null si no se pudo abrir. */
  const open = useCallback(
    async (file: File) => {
      setInfo(null);
      setOpening(true);
      try {
        const next = await client.open(file);
        setInfo(next);
        return next;
      } catch (error) {
        onError(error);
        return null;
      } finally {
        setOpening(false);
      }
    },
    [onError],
  );

  const frame = useCallback((t: number) => client.frame(t), []);
  const still = useCallback((t: number) => client.still(t), []);
  const disc = useCallback((search: DiscSearch) => client.disc(search), []);

  /** null si se canceló o falló. */
  const run = useCallback(
    async (options: RunOptions, onProgress: (p: Progress) => void) => {
      try {
        return await client.run(options, onProgress);
      } catch (error) {
        onError(error);
        return null;
      }
    },
    [onError],
  );

  const reset = useCallback(() => {
    close();
    setInfo(null);
  }, []);

  return { info, opening, open, frame, still, disc, run, close, reset };
}

export function asTechniqueError(error: unknown): TechniqueError {
  return error instanceof TechniqueError ? error : new TechniqueError('failed', String(error));
}
