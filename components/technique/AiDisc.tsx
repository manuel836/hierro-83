'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { jpegOf } from '../../lib/ai/photo';
import type { Box } from '../../lib/technique/types';
import { aim, markAt, type Mark, type Point, type Size } from '../../lib/technique/view';
import AiGate from '../ai/AiGate';
import { useAi } from '../ai/useAi';
import type { Marking, Still } from './DiscStep';
import { SECONDARY } from './styles';

/** Lado mayor de las imágenes del video que se mandan. */
const SIDE = 768;

/** Un cuadro, dibujado de nuevo en chico. */
export function frameJpeg(bitmap: ImageBitmap): string {
  const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no_canvas');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return jpegOf(canvas);
}

/** Lo que la persona puede cambiar mientras la IA contesta: si cambia, la respuesta ya no sirve. */
const keyOf = (moment: number, tap: Point | null, mark: Mark, ratio: number | null) =>
  JSON.stringify([moment, tap?.x, tap?.y, mark.cx, mark.cy, mark.ry, ratio]);

interface AiDiscProps {
  image: Size;
  still: Still;
  moment: number;
  /** null si puso el anillo con el teclado. */
  tap: Point | null;
  mark: Mark;
  ratio: number | null;
  /** Aún carga el cuadro o la app sigue buscando. */
  waiting: boolean;
  onChange: (change: (marking: Marking) => Marking) => void;
}

/** «Que la IA busque el disco»: un cuadro y el toque van a Google, solo si se pide. */
export default function AiDisc({ image, still, moment, tap, mark, ratio, waiting, onChange }: AiDiscProps) {
  const ai = useAi('disc');
  /** Tocó el botón: si falta el permiso u otra cosa, aquí se dice. */
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [answered, setAnswered] = useState<{ key: string; found: boolean | null } | null>(null);
  /** No se pudo sacar la imagen. */
  const [broken, setBroken] = useState(false);
  const key = keyOf(moment, tap, mark, ratio);
  const latest = useRef(key);
  latest.current = key;

  useEffect(() => {
    setBroken(false);
    if (sent === null || sent === key) return;
    ai.cancel();
    setSent(null);
  }, [key]);

  async function send() {
    const asked = key;
    setAnswered(null);
    setBroken(false);
    let photo: string;
    try {
      photo = frameJpeg(still.bitmap);
    } catch (error) {
      console.error('No se pudo sacar la imagen', error);
      setBroken(true);
      return;
    }
    setSent(asked);
    const answer = await ai.ask<{ box: Box | null }>({
      photo,
      ...aim(tap, mark, image),
      width: image.width,
      height: image.height,
    });
    if (latest.current !== asked) return;
    setSent(null);
    const box = answer?.box;
    if (!box) {
      setAnswered({ key: asked, found: answer ? false : null });
      return;
    }
    const found: Mark = { ...markAt({ x: box.cx, y: box.cy }, box.ry, image), rx: box.rx };
    const narrow = box.rx / box.ry;
    // Igual que cuando lo halla la app: angosto, el ancho no se vuelve a medir al mover.
    const fixed = narrow < 0.5 ? narrow : null;
    setAnswered({ key: keyOf(moment, tap, found, fixed), found: true });
    onChange((current) => ({ ...current, t: still.t, mark: found, ratio: fixed, ring: 'ready', zoomed: true }));
  }

  // Al aceptar el aviso se sigue con lo que pidió.
  useEffect(() => {
    if (!wanted || ai.state !== 'ready' || waiting) return;
    setWanted(false);
    void send();
  }, [wanted, ai.state, waiting]);

  if (open && ai.state !== 'ready') {
    return (
      <AiGate
        ai={ai}
        focus
        onDecline={() => {
          setOpen(false);
          setWanted(false);
        }}
      >
        {null}
      </AiGate>
    );
  }

  const busy = sent === key;
  const result = answered?.key === key ? answered : null;
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={waiting || busy || wanted}
        onClick={() => {
          setOpen(true);
          setWanted(true);
        }}
        className={`${SECONDARY} disabled:opacity-50`}
      >
        <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0" />
        Que la IA busque el disco
      </button>
      <p className="text-sm text-muted">Manda esta imagen a Google.</p>
      {busy && (
        <p role="status" className="text-base text-muted">
          La IA lo está buscando…
        </p>
      )}
      {result?.found != null && (
        <p role="status" className="text-base text-text">
          {result.found ? 'Revisa que rodee la orilla de afuera.' : 'La IA tampoco lo distingue. Pon el anillo tú.'}
        </p>
      )}
      {(broken || (result?.found === null && ai.problem)) && (
        <p role="alert" className="text-sm text-danger">
          {broken ? 'No pude sacar la imagen. Inténtalo otra vez.' : ai.problem}
        </p>
      )}
    </div>
  );
}
