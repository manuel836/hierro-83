'use client';

import { Camera } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { Label } from '../../lib/ai/label';
import { labelPhotos } from '../../lib/ai/photo';
import BottomSheet from '../BottomSheet';
import { PRIMARY, SECONDARY } from '../technique/styles';
import AiGate from './AiGate';
import { useAi } from './useAi';

interface LabelReaderProps {
  /** Una foto que ya se tomó en otra parte: se lee sola. */
  start?: File;
  onRead: (label: Label, photo: string) => void;
  onClose: () => void;
}

const UNREADABLE = 'No pude abrir esa foto. Prueba con otra.';
const NOT_A_LABEL = 'No encontré una tabla nutrimental en la foto. Acércate hasta que la llene, sin reflejos.';

/** Foto de la tabla nutrimental → sus valores, para revisarlos en el formulario. */
export default function LabelReader({ start, onRead, onClose }: LabelReaderProps) {
  const ai = useAi('label');
  /** La completa y sus acercamientos. */
  const [photos, setPhotos] = useState<string[]>([]);
  const photo = photos[0];
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState('');

  async function read(parts: string[]) {
    setProblem('');
    const answer = await ai.ask<{ label: Label | null }>({ photos: parts });
    if (!answer) return;
    if (answer.label) onRead(answer.label, parts[0]);
    else setProblem(NOT_A_LABEL);
  }

  async function open(file: File) {
    setOpening(true);
    setProblem('');
    let parts: string[] = [];
    try {
      parts = await labelPhotos(file);
    } catch {
      setProblem(UNREADABLE);
    }
    setPhotos(parts);
    setOpening(false);
    if (parts.length > 0) await read(parts);
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    // Vacío, para poder elegir la misma foto otra vez.
    input.value = '';
    if (file) void open(file);
  }

  const ready = ai.state === 'ready';
  const started = useRef(false);
  useEffect(() => {
    if (!start || !ready || started.current) return;
    started.current = true;
    void open(start);
    // Una sola vez, en cuanto haya permiso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, ready]);

  const picker = (main: boolean, text: string) => (
    <label
      className={`${main ? PRIMARY : SECONDARY} cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
    >
      <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
      {text}
      <input type="file" accept="image/*" disabled={opening} onChange={choose} className="sr-only" />
    </label>
  );

  const failed = problem || ai.problem;
  return (
    <BottomSheet open title="Foto a la etiqueta" onClose={onClose}>
      <div className="flex flex-col gap-3 pt-3">
        <AiGate ai={ai} onDecline={onClose}>
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element -- es un data: local
            <img src={photo} alt="La foto que tomaste" className="max-h-60 w-full rounded-md border border-border object-contain" />
          )}
          {ai.sending ? (
            <>
              <p role="status" className="text-base text-text">Leyendo la etiqueta… tarda unos segundos.</p>
              <div aria-hidden="true" className="h-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
              <button type="button" onClick={ai.cancel} className={SECONDARY}>
                Cancelar
              </button>
            </>
          ) : (
            <>
              {!photo && (
                <>
                  <p className="text-base text-text">
                    Acércate hasta que la tabla nutrimental llene la foto, derecha, con buena luz y sin reflejos.
                  </p>
                  <p className="text-sm text-muted">La foto se manda a Google, que corre la IA. No entrena con ella y la borra a los 55 días.</p>
                </>
              )}
              {failed && <p role="alert" className="text-base text-danger">{failed}</p>}
              {opening && <p role="status" className="text-sm text-muted">Abriendo la foto…</p>}
              {photo && ai.problem && (
                <button type="button" onClick={() => void read(photos)} className={PRIMARY}>
                  Reintentar
                </button>
              )}
              {picker(!(photo && ai.problem), photo ? 'Usar otra foto' : 'Tomar o elegir foto')}
            </>
          )}
        </AiGate>
      </div>
    </BottomSheet>
  );
}
