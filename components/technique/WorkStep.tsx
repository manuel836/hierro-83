'use client';

import { useState } from 'react';
import type { Progress } from '../../lib/technique/types';
import { workTitle } from '../../lib/technique/view';
import { useAwake } from '../useAwake';
import { SECONDARY } from './styles';

export default function WorkStep({ progress, onCancel }: { progress: Progress; onCancel: () => void }) {
  useAwake();
  const model = progress.stage === 'model';
  const [downloads, setDownloads] = useState(model);
  if (model && !downloads) setDownloads(true);
  // Una sola barra para todas las partes: nunca regresa. La descarga, si la hay, va primero.
  const stages: Progress['stage'][] = downloads ? ['model', 'track', 'render'] : ['track', 'render'];
  const done = (stages.indexOf(progress.stage) + Math.min(Math.max(progress.done, 0), 1)) / stages.length;
  const percent = Math.round(done * 100);
  return (
    <>
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-label={workTitle(progress.stage)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-muted"
        >
          <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
        </div>
        <span className="numeric w-14 shrink-0 text-right text-lg text-text">{`${percent}\u00a0%`}</span>
      </div>
      {/* Los dos textos ocupan el mismo lugar: el botón no brinca al cambiar de etapa. */}
      <p className="grid text-base text-muted">
        <span className={`[grid-area:1/1] ${model ? 'invisible' : ''}`}>
          Deja la app abierta hasta que termine.
        </span>
        <span className={`[grid-area:1/1] ${model ? '' : 'invisible'}`}>
          La primera vez tarda más: baja lo que reconoce tu cuerpo.
        </span>
      </p>
      <button type="button" onClick={onCancel} className={SECONDARY}>
        Cancelar
      </button>
    </>
  );
}
