'use client';

import { useMemo } from 'react';
import { num, parseNumber } from '../../lib/format';
import { findDisc } from '../../lib/technique/disc';
import { discWidth } from '../../lib/technique/track';
import type { Box, VideoInfo } from '../../lib/technique/types';
import { markAt, ryOfZoom, zoomOfRy, type Mark, type Point } from '../../lib/technique/view';
import Choices from './Choices';
import Slider from './Slider';
import { closeKeyboard, FIELD, LABEL, PRIMARY } from './styles';
import { useDiscView } from './useDiscView';

export interface Still {
  t: number;
  bitmap: ImageBitmap;
  gray: Uint8Array;
}

/** Lo que la persona marcó; se conserva al ir y volver entre pasos. */
export interface Marking {
  mark: Mark | null;
  /** Ancho sobre alto puesto a mano; null mientras se mide solo. */
  ratio: number | null;
  zoomed: boolean;
  disc: '45' | '40' | 'other';
  otherCm: string;
}

export const NO_MARKING: Marking = { mark: null, ratio: null, zoomed: false, disc: '45', otherCm: '' };

const DISCS = [
  { value: '45', label: '45\u00a0cm', hint: '20\u00a0kg o de goma' },
  { value: '40', label: '40\u00a0cm', hint: '15\u00a0kg' },
  { value: 'other', label: 'Otro' },
] as const;

const MIN_RATIO = 0.5;
const MAX_RATIO = 1.05;

function discCm({ disc, otherCm }: Marking): number | null {
  const cm = parseNumber(disc === 'other' ? otherCm : disc);
  return cm >= 15 && cm <= 60 ? cm : null;
}

interface DiscStepProps {
  info: VideoInfo;
  still: Still;
  marking: Marking;
  onChange: (change: (marking: Marking) => Marking) => void;
  onAnalyze: (box: Box, discCm: number) => void;
}

export default function DiscStep({ info, still, marking, onChange, onAnalyze }: DiscStepProps) {
  const { mark, zoomed } = marking;
  const image = { width: info.workWidth, height: info.workHeight };
  const side = Math.max(image.width, image.height);

  const measured = useMemo(() => {
    if (!mark) return 1;
    const rx =
      mark.rx ??
      discWidth(still.gray, info.workWidth, info.workHeight, mark.cx, mark.cy, mark.ry);
    const ratio = rx / mark.ry;
    return ratio > 0 ? Math.min(Math.max(ratio, MIN_RATIO), MAX_RATIO) : 1;
  }, [still, info, mark]);
  const ratio = marking.ratio ?? measured;

  const setMark = (change: (current: Mark | null) => Mark) =>
    onChange((current) => ({ ...current, mark: change(current.mark) }));
  const setZoomed = (value: boolean) => onChange((current) => ({ ...current, zoomed: value }));

  /** El primer toque intenta ajustar el anillo al disco. */
  function tap(point: Point, firstRy: number) {
    const touched = markAt(point, mark?.ry ?? firstRy, image);
    const found = findDisc(still.gray, image.width, image.height, touched.cx, touched.cy);
    onChange((current) =>
      found
        ? {
            ...current,
            mark: { ...markAt({ x: found.cx, y: found.cy }, found.ry, image), rx: found.rx },
            ratio: null,
            zoomed: true,
          }
        : { ...current, mark: touched, zoomed: true },
    );
  }

  const { canvas, handlers, times } = useDiscView({
    bitmap: still.bitmap,
    image,
    mark,
    ratio,
    zoomed,
    onMark: setMark,
    onZoom: () => setZoomed(true),
    onTap: tap,
  });

  const cm = discCm(marking);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base text-muted">
        {zoomed ? 'Haz que el anillo rodee el disco.' : 'Toca el centro del disco.'}
      </p>
      {/* El lienzo y sus dos controles van juntos: se ven a la vez que el anillo. */}
      <div>
        <div className="relative">
          <canvas
            ref={canvas}
            tabIndex={0}
            role="application"
            aria-label="Video para marcar el disco. Las flechas mueven el video; con Mayús, más rápido."
            {...handlers}
            // Alto fijo para las dos vistas; con video ancho se le deja espacio al anillo.
            style={{ aspectRatio: `1 / ${Math.max(image.height / image.width, 0.75)}` }}
            className={`block max-h-[38dvh] [-webkit-touch-callout:none] w-full select-none rounded-md bg-surface-muted ${zoomed ? 'touch-none' : ''}`}
          />
          {zoomed && (
            <button
              type="button"
              onClick={() => {
                setZoomed(false);
                // El botón desaparece: el foco no debe perderse.
                canvas.current?.focus({ preventScroll: true });
              }}
              className="absolute right-2 top-2 h-11 rounded-md border border-border bg-surface px-3 text-sm font-semibold text-text"
            >
              Ver todo
            </button>
          )}
        </div>
        {/* Apagados sin marca, no escondidos: así nada brinca al tocar. */}
        <Slider
          label="Acercar"
          text={`×${num(times, 1)}`}
          value={mark ? zoomOfRy(mark.ry, side) : 0}
          min={0}
          max={100}
          step={1}
          disabled={!mark}
          onChange={(zoom) => {
            if (!mark) return;
            setMark(() => markAt({ x: mark.cx, y: mark.cy }, ryOfZoom(zoom, side), image));
            setZoomed(true);
          }}
        />
        <Slider
          label="Ancho"
          text={`${Math.round(ratio * 100)}\u00a0%`}
          value={Math.round(ratio * 100)}
          min={MIN_RATIO * 100}
          max={MAX_RATIO * 100}
          step={1}
          disabled={!mark}
          onChange={(percent) => onChange((current) => ({ ...current, ratio: percent / 100 }))}
        />
      </div>
      <Choices
        label="Diámetro del disco"
        options={DISCS}
        selected={marking.disc}
        onSelect={(disc) => onChange((current) => ({ ...current, disc }))}
      >
        {marking.disc === 'other' && (
          <div className="mt-2">
            <label className={LABEL}>
              Diámetro en centímetros (15 a 60)
              <input
                name="diametro"
                enterKeyHint="done"
                onKeyDown={closeKeyboard}
                aria-describedby="diametro-error"
                inputMode="decimal"
                autoComplete="off"
                maxLength={5}
                value={marking.otherCm}
                aria-invalid={marking.otherCm !== '' && cm === null}
                onChange={(event) =>
                  onChange((current) => ({ ...current, otherCm: event.target.value }))
                }
                className={FIELD}
              />
            </label>
            <p id="diametro-error" aria-live="polite" className="text-sm text-danger">
              {marking.otherCm !== '' && cm === null && 'Escribe un número de 15 a 60.'}
            </p>
          </div>
        )}
      </Choices>
      <button
        type="button"
        disabled={!mark || cm === null}
        onClick={() => {
          if (mark && cm !== null) {
            onAnalyze({ cx: mark.cx, cy: mark.cy, rx: mark.ry * ratio, ry: mark.ry }, cm);
          }
        }}
        className={PRIMARY}
      >
        Analizar
      </button>
    </div>
  );
}
