'use client';

import { useState } from 'react';

interface GoodPhotoProps {
  /** `Good.id`: el nombre del archivo en `public/super/`. */
  id: string;
  /** El tamaño del cuadro. */
  className: string;
}

/** Foto de referencia de un producto. Sin alt: el nombre va siempre junto. */
export default function GoodPhoto({ id, className }: GoodPhotoProps) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`block overflow-hidden rounded-md bg-surface-muted ${className}`}>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element -- ya viene chica y del tamaño justo
        <img
          src={`/super/${id}.webp`}
          alt=""
          width={320}
          height={320}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </span>
  );
}
