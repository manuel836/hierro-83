'use client';

import { Camera } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { hand } from '../../lib/ai/handoff';

/** Manda una foto a Nutrición: allá se sabe si es comida, etiqueta o ticket. */
export default function PhotoButton({ label }: { label: string }) {
  const router = useRouter();
  return (
    <label className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface-muted text-text has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
      <Camera aria-hidden="true" className="h-5 w-5" />
      <span className="sr-only">{label}</span>
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(event) => {
          const photo = event.target.files?.[0];
          // Vacío, se puede elegir otra vez la misma foto.
          event.target.value = '';
          if (!photo) return;
          hand({ to: 'comida', photo });
          router.push('/nutricion');
        }}
      />
    </label>
  );
}
