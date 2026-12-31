'use client';

import { useEffect, useMemo } from 'react';
import { num, parseNumber } from '../../lib/format';
import { discWidth } from '../../lib/technique/track';
import type { Box, VideoInfo } from '../../lib/technique/types';
import {
  clock,
  markAt,
  momentEnd,
  ryOfZoom,
  zoomOfRy,
  type Mark,
  type Point,
} from '../../lib/technique/view';
import AiDisc from './AiDisc';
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
  /** Segundo del video donde se marca; null: el inicio del recorte. */
  t: number | null;
  mark: Mark | null;
  /** Dónde se tocó, de 0 a 1 sobre el cuadro; el anillo ya pudo moverse. */
  tap: Point | null;
  /**
   * `search`: buscando el disco; `lost`: no se halló; `unset`: puesto con el teclado. Solo
   * `ready` se puede medir: se halló o la persona lo ajustó.
   */
  ring: 'search' | 'lost' | 'unset' | 'ready';
  /** Ancho sobre alto puesto a mano; null mientras se mide solo. */
  ratio: number | null;
  zoomed: boolean;
  disc: '45' | '40' | 'other';
  otherCm: string;
}

export const NO_MARKING: Marking = {
  t: null,
  mark: null,
  tap: null,
  ring: 'unset',
  ratio: null,
  zoomed: false,
  disc: '45',
  otherCm: '',
};

const DISCS = [
  { value: '45', label: '45\u00a0cm', hint: '20\u00a0kg o de goma' },
  { value: '40', label: '40\u00a0cm', hint: '15\u00a0kg' },
  { value: 'other', label: 'Otro' },
] as const;

const MIN_RATIO = 0.12;
const MAX_RATIO = 1.05;

function discCm({ disc, otherCm }: Marking): number | null {
  const cm = parseNumber(disc === 'other' ? otherCm : disc);
  return cm >= 15 && cm <= 60 ? cm : null;
}

interface DiscStepProps {
  info: VideoInfo;
  still: Still;
  range: { from: number; to: number };
  /** El segundo elegido; mientras llega su cuadro, `still` es el anterior. */
  moment: number;
  marking: Marking;
  onFind: (x: number, y: number) => Promise<Box | null>;
  onChange: (change: (marking: Marking) => Marking) => void;
  onAnalyze: (box: Box, discCm: number) => void;
}

export default function DiscStep(props: DiscStepProps) {
  const { info, still, range, moment, marking, onFind, onChange, onAnalyze } = props;
  const { mark, ring, zoomed } = marking;
  const loading = still.t !== moment;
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

  /** Mover o cambiar de tamaño el anillo es ajustarlo, y detiene la búsqueda. */
  const setMark = (change: (current: Mark | null) => Mark) => {
    if (loading) return;
    onChange((current) => {
      const before = current.mark;
      const next = change(before);
      const moved = before && (next.cx !== before.cx || next.cy !== before.cy || next.ry !== before.ry);
      if (before && !moved) return current;
      return { ...current, t: still.t, mark: next, ring: moved ? 'ready' : 'unset' };
    });
  };
  const setZoomed = (value: boolean) => onChange((current) => ({ ...current, zoomed: value }));

  /** El toque deja el anillo ahí y pide buscar el disco. */
  function tap(point: Point, firstRy: number) {
    if (loading) return;
    // El toque va sobre la imagen; solo el anillo puede salirse de ella.
    const inside = {
      x: Math.min(Math.max(point.x, 0), image.width),
      y: Math.min(Math.max(point.y, 0), image.height),
    };
    const touched = markAt(inside, mark?.ry ?? firstRy, image);
    onChange((current) => ({
      ...current,
      t: still.t,
      mark: touched,
      tap: { x: inside.x / image.width, y: inside.y / image.height },
      ring: 'search',
      ratio: null,
      zoomed: true,
    }));
  }

  // En un efecto: si se sale del paso a media búsqueda, al volver se busca de nuevo.
  const seek = ring === 'search' && !loading ? mark : null;
  useEffect(() => {
    if (!seek) return;
    let done = false;
    const settle = (found: Box | null) => {
      if (done) return;
      onChange((current) => {
        if (!found) return { ...current, ring: 'lost' };
        const narrow = found.rx / found.ry;
        return {
          ...current,
          mark: { ...markAt({ x: found.cx, y: found.cy }, found.ry, image), rx: found.rx },
          ring: 'ready',
          // Angosto, el ancho no se vuelve a medir al mover: solo sabe medir discos casi de lado.
          ratio: narrow < 0.5 ? narrow : null,
        };
      });
    };
    onFind(seek.cx, seek.cy).then(settle, (cause) => {
      console.error('No se pudo buscar el disco', cause);
      settle(null);
    });
    return () => {
      done = true;
    };
    // Solo otro punto u otro cuadro piden buscar otra vez.
  }, [seek?.cx, seek?.cy]);

  const { canvas, handlers, times } = useDiscView({
    bitmap: still.bitmap,
    image,
    mark,
    ratio,
    zoomed,
    unset: ring !== 'ready',
    onMark: setMark,
    onZoom: () => setZoomed(true),
    onTap: tap,
  });

  const cm = discCm(marking);
  return (
    <div className="flex flex-col gap-2">
      {/* Alto fijo: cambiar de mensaje no mueve el video bajo el dedo. */}
      <div className="min-h-[3.75rem]">
        {loading || seek ? (
          <p role="status" className="text-base text-muted">
            {loading ? 'Cargando el cuadro…' : 'Buscando el disco…'}
          </p>
        ) : mark && ring === 'lost' ? (
          <p role="alert" className="text-sm text-danger">
            No distingo el disco. Pon el anillo tú: arrástralo y acércalo hasta que rodee la orilla
            de afuera.
          </p>
        ) : (
          <p className="text-base text-muted">
            {zoomed ? 'Haz que el anillo rodee la orilla de afuera del disco.' : 'Toca el centro del disco.'}
          </p>
        )}
      </div>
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
          onChange={(percent) =>
            onChange((current) => ({ ...current, ratio: percent / 100 }))
          }
        />
        <Slider
          label="Momento"
          text={clock(moment)}
          value={moment}
          min={range.from}
          max={momentEnd(range)}
          step={0.1}
          onChange={(value) =>
            // En otro cuadro el disco está en otro lado: la marca ya no sirve.
            onChange((current) => ({
              ...current,
              t: Math.round(value * 10) / 10,
              mark: null,
              tap: null,
              ring: 'unset',
              ratio: null,
              zoomed: false,
            }))
          }
        />
        <p className="text-sm text-muted">
          Si el disco sale cortado, busca un momento donde se vea completo.
        </p>
      </div>
      {mark && (
        <AiDisc
          image={image}
          still={still}
          moment={moment}
          tap={marking.tap}
          mark={mark}
          ratio={marking.ratio}
          waiting={loading || ring === 'search'}
          onChange={onChange}
        />
      )}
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
        disabled={!mark || ring !== 'ready' || loading || cm === null}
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
