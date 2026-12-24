'use client';

import { useEffect, useRef, useState } from 'react';
import type { VideoInfo } from '../../lib/technique/types';
import { clock, trim, trimEnd } from '../../lib/technique/view';
import Slider from './Slider';
import { PRIMARY } from './styles';

interface TrimStepProps {
  info: VideoInfo;
  from: number;
  to: number;
  getFrame: (t: number) => Promise<ImageBitmap | null>;
  onChange: (range: { from: number; to: number }) => void;
  onError: (error: unknown) => void;
  onNext: () => void;
}

export default function TrimStep(props: TrimStepProps) {
  const { info, from, to, getFrame, onChange, onError, onNext } = props;
  const [shown, setShown] = useState(from);
  const canvas = useRef<HTMLCanvasElement>(null);
  const end = trimEnd(info.duration);

  // Llegan en orden y se pintan todos: al arrastrar se ve pasar el video.
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    getFrame(shown).then(
      (bitmap) => {
        const el = canvas.current;
        if (bitmap && el && alive.current) {
          el.width = bitmap.width;
          el.height = bitmap.height;
          el.getContext('2d')?.drawImage(bitmap, 0, 0);
        }
        bitmap?.close();
      },
      (error) => {
        if (alive.current) onError(error);
      },
    );
  }, [shown, getFrame, onError]);

  function move(edge: 'from' | 'to', value: number) {
    const next = trim({ from, to }, edge, value, info.duration);
    onChange(next);
    setShown(next[edge]);
  }

  return (
    <>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Tu video en ${clock(shown)}`}
        style={{ aspectRatio: `${info.width} / ${info.height}` }}
        className="max-h-[44dvh] w-full rounded-md bg-surface-muted object-contain"
      />
      <div>
        <Slider
          label="Empieza"
          text={clock(from)}
          value={from}
          min={0}
          max={end}
          step={0.1}
          onChange={(value) => move('from', value)}
        />
        <Slider
          label="Termina"
          text={clock(to)}
          value={to}
          min={0}
          max={end}
          step={0.1}
          onChange={(value) => move('to', value)}
        />
      </div>
      <button type="button" onClick={onNext} className={PRIMARY}>
        Siguiente
      </button>
    </>
  );
}
