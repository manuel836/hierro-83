'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import DiscStep, { NO_MARKING, type Still } from '../../../../components/technique/DiscStep';
import PickStep, { readKg } from '../../../../components/technique/PickStep';
import ResultStep from '../../../../components/technique/ResultStep';
import TrimStep from '../../../../components/technique/TrimStep';
import { useAthlete } from '../../../../components/technique/useAthlete';
import { asTechniqueError, useTechnique } from '../../../../components/technique/useTechnique';
import WorkStep from '../../../../components/technique/WorkStep';
import { TechniqueClient, TechniqueError } from '../../../../lib/technique/client';
import type { Athlete, Box, Lift, Progress, RunResult } from '../../../../lib/technique/types';
import { errorText, trim, workTitle } from '../../../../lib/technique/view';

type Step = 'pick' | 'trim' | 'disc' | 'work' | 'result';

const PREVIOUS = { trim: 'pick', disc: 'trim', result: 'disc' } as const;
const TITLES = {
  pick: 'Tu técnica',
  trim: 'Recorta tu serie',
  disc: 'Marca el disco',
  result: 'Tu serie',
} as const;
/** El resultado, con lo que se usó para medirlo: cambiarlo después no lo altera. */
interface Done {
  run: RunResult;
  from: number;
  athlete: Athlete;
  kg: number | null;
}
const START: Progress = { stage: 'track', done: 0 };

/** Lo elegido, para seguir donde iba si se sale de la pantalla sin querer. */
const kept = { lift: 'squat' as Lift, kg: '', range: { from: 0, to: 0 }, marking: NO_MARKING };

// Estable: un ref nuevo en cada render volvería a desplazar la pantalla.
function reveal(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'nearest' });
}

/** Análisis de la barra por video. Todo pasa en el teléfono y nada se guarda. */
export default function TecnicaPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('pick');
  const [supported, setSupported] = useState<boolean | null>(null);
  const [lift, setLift] = useState(kept.lift);
  const [kg, setKg] = useState(kept.kg);
  const [athlete, setAthlete] = useAthlete();
  const [range, setRange] = useState(kept.range);
  const [marking, setMarking] = useState(kept.marking);
  const [still, setStill] = useState<Still | null>(null);
  const [progress, setProgress] = useState(START);
  const [result, setResult] = useState<Done | null>(null);
  const [error, setError] = useState<TechniqueError | null>(null);

  useEffect(() => {
    Object.assign(kept, { lift, kg, range, marking });
  }, [lift, kg, range, marking]);

  const fail = useCallback((cause: unknown) => {
    const next = asTechniqueError(cause);
    // «stopped» es lo que la propia pantalla detuvo: no hay nada que avisar.
    if (next.code !== 'stopped') setError(next);
  }, []);
  const { info, opening, open, frame, still: getStill, run, close, reset } = useTechnique(fail);

  // En un efecto: la página es estática y debe hidratar igual en todos lados.
  useEffect(() => setSupported(TechniqueClient.supported()), []);

  const go = useCallback((next: Step) => {
    setError(null);
    setStep(next);
  }, []);

  const stale = step === 'disc' && still?.t !== range.from;
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<Step>('pick');
  useEffect(() => {
    if (focused.current === step) return;
    focused.current = step;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => () => still?.bitmap.close(), [still]);

  useEffect(() => {
    if (!stale) return;
    let done = false;
    getStill(range.from).then(
      (next) => {
        if (done) next.bitmap.close();
        else setStill({ t: range.from, ...next });
      },
      (cause) => {
        if (!done) fail(cause);
      },
    );
    return () => {
      done = true;
    };
  }, [stale, range.from, getStill, fail]);

  async function choose(file: File) {
    setError(null);
    const opened = await open(file);
    if (!opened) return;
    setRange(trim({ from: 0, to: opened.duration }, 'from', 0, opened.duration));
    setMarking(NO_MARKING);
    setStill(null);
    setResult(null);
    go('trim');
  }

  async function analyze(box: Box, discCm: number) {
    setProgress(START);
    go('work');
    const used = { from: range.from, athlete, kg: readKg(kg) };
    const done = await run(
      { lift, kg: used.kg, from: used.from, to: range.to, box, discCm, athlete },
      setProgress,
    );
    if (done) {
      setResult({ run: done, ...used });
      setStep('result');
    } else {
      // Falló (cancelar ya cambió de paso y no deja error): se vuelve con todo marcado.
      setStep((current) => (current === 'work' ? 'disc' : current));
    }
  }

  function cancel() {
    close();
    go('disc');
  }

  function again() {
    reset();
    setStill(null);
    setResult(null);
    setMarking(NO_MARKING);
    go('pick');
  }

  function back() {
    if (step === 'pick') router.push('/entreno');
    else if (step === 'work') cancel();
    else go(PREVIOUS[step]);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-3 bg-bg p-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Regresar"
          onClick={back}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h1
          ref={heading}
          tabIndex={-1}
          className="min-w-0 text-2xl font-extrabold text-text outline-none"
        >
          {step === 'work' ? workTitle(progress.stage) : TITLES[step]}
        </h1>
      </div>

      {step === 'pick' && (
        <PickStep
          lift={lift}
          kg={kg}
          athlete={athlete}
          supported={supported}
          opening={opening}
          canResume={info !== null}
          onLift={setLift}
          onKg={setKg}
          onAthlete={setAthlete}
          onFile={(file) => void choose(file)}
          onResume={() => go('trim')}
        />
      )}
      {step === 'trim' && info && (
        <TrimStep
          info={info}
          from={range.from}
          to={range.to}
          getFrame={frame}
          onChange={setRange}
          onError={fail}
          onNext={() => go('disc')}
        />
      )}
      {step === 'disc' &&
        info &&
        (still && !stale ? (
          <DiscStep
            info={info}
            still={still}
            marking={marking}
            onChange={setMarking}
            onAnalyze={(box, discCm) => void analyze(box, discCm)}
          />
        ) : (
          !error && (
            <p role="status" className="text-base text-muted">
              Cargando el cuadro…
            </p>
          )
        ))}
      {step === 'work' && <WorkStep progress={progress} onCancel={cancel} />}
      {step === 'result' && result && (
        <ResultStep
          result={result.run}
          lift={lift}
          from={result.from}
          athlete={result.athlete}
          kg={result.kg}
          source={info ? `${info.codec} de ${info.width} × ${info.height}` : ''}
          onRemark={() => go('disc')}
          onAgain={again}
        />
      )}

      {error && (
        <div ref={reveal} role="alert" className="scroll-mb-32">
          <p className="text-base text-danger">{errorText(error.code)}</p>
          {error.code === 'failed' && error.detail && (
            <p className="mt-1 select-all break-all text-xs text-muted">{error.detail}</p>
          )}
        </div>
      )}
    </main>
  );
}
