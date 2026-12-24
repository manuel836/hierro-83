'use client';

import { Dumbbell } from 'lucide-react';
import { useState } from 'react';

/** Miniatura de un ejercicio; sin imagen o sin red muestra un icono. */
export default function ExerciseThumb({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-muted text-muted">
      {src && failed !== src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(src)}
          className="h-14 w-14 object-contain"
        />
      ) : (
        <Dumbbell aria-hidden="true" className="h-6 w-6" />
      )}
    </span>
  );
}
