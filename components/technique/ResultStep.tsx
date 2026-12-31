'use client';

import { CircleCheck, Download, Info, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { num } from '../../lib/format';
import { advice } from '../../lib/technique/advice';
import { TECHNIQUE_EVIDENCE } from '../../lib/technique/evidence';
import { notes } from '../../lib/technique/notes';
import type { LoggedSet } from '../../lib/technique/log';
import type { ShelfState } from '../../lib/technique/shelf';
import type { Athlete, Lift, RunResult } from '../../lib/technique/types';
import { videoName } from '../../lib/technique/view';
import ReasonList from '../planner/ReasonList';
import { useToday } from '../useToday';
import BodyResult from './BodyResult';
import Compare from './Compare';
import AiLook from './AiLook';
import MeasureHelp from './MeasureHelp';
import RepTable, { extraColumns } from './RepTable';
import SavedSet from './SavedSet';
import { PRIMARY, SECONDARY } from './styles';

const TONES = {
  good: { Icon: CircleCheck, color: 'text-success', label: 'Bien: ' },
  warn: { Icon: TriangleAlert, color: 'text-warning', label: 'Ojo: ' },
  info: { Icon: Info, color: 'text-muted', label: 'Dato: ' },
};

function ResultVideo({ video, lift, ratio }: { video: Blob; lift: Lift; ratio: string }) {
  const today = useToday();
  const [url, setUrl] = useState('');
  const [auto, setAuto] = useState(false);
  const [unplayable, setUnplayable] = useState(false);

  useEffect(() => {
    const next = URL.createObjectURL(video);
    setUrl(next);
    setAuto(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    return () => URL.revokeObjectURL(next);
  }, [video]);

  function download(name: string) {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
  }

  // Sin ningún `await` antes de compartir: el iPhone solo lo permite en el toque mismo.
  async function save() {
    const name = videoName(lift, today, video.type);
    const file = new File([video], name, { type: video.type || 'video/mp4' });
    if (!navigator.canShare?.({ files: [file] })) return download(name);
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // Cerrar la hoja no es un fallo; un segundo toque con ella abierta, tampoco.
      const { name: reason } = error as Error;
      if (reason !== 'AbortError' && reason !== 'InvalidStateError') download(name);
    }
  }

  return (
    <>
      <video
        aria-label="Tu video con el trazo de la barra"
        src={url || undefined}
        controls
        playsInline
        autoPlay={auto}
        muted={auto}
        onError={() => setUnplayable(true)}
        style={{ aspectRatio: ratio }}
        className="max-h-[52dvh] w-full rounded-md bg-surface-muted"
      />
      {unplayable && (
        <p role="status" className="text-sm text-muted">
          Aquí no se puede reproducir, pero el video está completo: guárdalo para verlo.
        </p>
      )}
      <button type="button" disabled={!url} onClick={() => void save()} className={PRIMARY}>
        <Download aria-hidden="true" className="h-5 w-5 shrink-0" />
        Guardar video
      </button>
    </>
  );
}

interface ResultStepProps {
  result: RunResult;
  /** Un cuadro del video abierto, para la segunda mirada. */
  frame: (t: number) => Promise<ImageBitmap | null>;
  lift: Lift;
  /** Donde empezaba el recorte: los tiempos se dicen como en el video. */
  from: number;
  /** Formato y tamaño del video original. */
  source: string;
  /** Lo que se usó al analizar. */
  athlete: Athlete;
  kg: number | null;
  /** Sus medidas, como se guardan. */
  logged: LoggedSet;
  /** La persona las quitó de sus análisis. */
  removed: boolean;
  log: LoggedSet[];
  saving: ShelfState | null;
  /** Dirección del entreno del que viene, si viene de uno. */
  backTo: string | null;
  onSave: (set: LoggedSet) => void;
  onRemove: () => void;
  onRemark: () => void;
  onAgain: () => void;
}

export default function ResultStep(props: ResultStepProps) {
  const { result, lift, from, source, athlete, kg, logged, removed, log, saving, backTo } = props;
  const { frame, onSave, onRemove, onRemark, onAgain } = props;
  const { analysis, body, video, videoWidth, videoHeight, videoError, ms } = result;
  const seconds = (value: number) => `${num(value / 1000, 1)} s`;
  const detail = `Video ${source}. Medirlo tardó ${seconds(ms.track)}; armarlo, ${seconds(ms.render)}.`;
  const found = analysis.reps.length > 0;
  const tips = found ? advice(analysis, body, athlete, kg) : [];
  return (
    <>
      {result.late && (
        <p role="alert" className="text-base text-warning">
          Medí desde el segundo{'\u00a0'}
          {Math.ceil(result.from)}: antes algo tapó el disco o salió del cuadro.
        </p>
      )}
      {analysis.lostAt !== null && (
        <p role="alert" className="text-base text-warning">
          Perdí el disco en el segundo{'\u00a0'}
          {Math.floor(from + analysis.lostAt)}: algo lo tapó o salió del
          cuadro. Medí lo que se vio antes.
        </p>
      )}
      {video && (
        <ResultVideo video={video} lift={lift} ratio={`${videoWidth} / ${videoHeight}`} />
      )}
      {found ? (
        <>
          {!video && (
            <div role="alert">
              <p className="text-base text-text">
                Tu teléfono no pudo armar el video, pero aquí están tus medidas.
              </p>
              {videoError && (
                <p className="select-all break-all text-xs text-muted">{videoError}</p>
              )}
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {notes(analysis).map((note) => {
              const { Icon, color, label } = TONES[note.tone];
              return (
                <li key={note.text} className="flex items-start gap-2 text-base text-text">
                  <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${color}`} />
                  <span>
                    <span className="sr-only">{label}</span>
                    {note.text}
                  </span>
                </li>
              );
            })}
          </ul>
          {tips.length > 0 && (
            <section>
              <h2 className="text-base font-semibold text-text">Qué mejorar</h2>
              <ReasonList reasons={tips} studies={TECHNIQUE_EVIDENCE} />
            </section>
          )}
          <AiLook run={result} frame={frame} />
          <RepTable lift={lift} reps={logged.reps} />
          <BodyResult result={result} athlete={athlete} kg={kg} />
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-text">Contra ti mismo</h2>
            {removed ? (
              <p role="status" className="text-base text-muted">
                Quitado de tus análisis.
              </p>
            ) : (
              <>
                <Compare now={logged} log={log} />
                <SavedSet set={logged} state={saving} onChange={onSave} onRemove={onRemove} />
              </>
            )}
          </section>
          <MeasureHelp detail={detail} columns={extraColumns(lift, logged.reps)} />
        </>
      ) : (
        <>
          <p className="text-base text-text">
            No encontré repeticiones. Revisa que el círculo quede sobre el disco y que el recorte
            incluya la serie.
          </p>
          <button type="button" onClick={onRemark} className={PRIMARY}>
            Volver a marcar
          </button>
        </>
      )}
      {backTo && (
        <Link href={backTo} className={SECONDARY}>
          Volver a tu entreno
        </Link>
      )}
      <button type="button" onClick={onAgain} className={SECONDARY}>
        Analizar otro video
      </button>
    </>
  );
}
