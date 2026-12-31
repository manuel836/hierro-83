'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import DiscStep, { NO_MARKING, type Still } from '../../../../components/technique/DiscStep';
import PickStep, { readKg } from '../../../../components/technique/PickStep';
import ResultStep from '../../../../components/technique/ResultStep';
import TodaySection from '../../../../components/technique/TodaySection';
import TrimStep from '../../../../components/technique/TrimStep';
import { useAthlete } from '../../../../components/technique/useAthlete';
import { useShelf } from '../../../../components/technique/useShelf';
import { asTechniqueError, useTechnique } from '../../../../components/technique/useTechnique';
import WorkStep from '../../../../components/technique/WorkStep';
import { sessionHref } from '../../../../lib/sessions/link';
import { toLocalDate } from '../../../../lib/stats/calendar';
import { TechniqueClient, TechniqueError } from '../../../../lib/technique/client';
import { readSetLink, type SetLink } from '../../../../lib/technique/link';
import { toLogged, type LoggedSet } from '../../../../lib/technique/log';
import type { Athlete, Box, Lift, Progress, RunResult } from '../../../../lib/technique/types';
import { errorText, momentIn, trim, workTitle } from '../../../../lib/technique/view';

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
  /** Lo que se guarda; aquí sí se corrigen el día y los kilos. */
  logged: LoggedSet;
  removed: boolean;
}
const START: Progress = { stage: 'track', done: 0 };

/** Lo elegido, para seguir donde iba si se sale de la pantalla sin querer. */
const kept = {
  lift: 'squat' as Lift,
  kg: '',
  range: { from: 0, to: 0 },
  marking: NO_MARKING,
  /**
   * Del video abierto: con la misma identidad, analizarlo otra vez reemplaza lo guardado.
   * `link`: la serie para la que se eligió, aunque después se entre por otro lado.
   */
  video: { clientId: '', day: '', link: null as SetLink | null },
};

/** El día en que se grabó. El teléfono puede dar una fecha imposible: entonces, hoy. */
function dayOf(recorded: string | null, file: File): string {
  const today = toLocalDate(new Date());
  const day = recorded ?? toLocalDate(new Date(file.lastModified));
  return day > '2000-01-01' && day <= today ? day : today;
}

// Estable: un ref nuevo en cada render volvería a desplazar la pantalla.
function reveal(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'nearest' });
}

/** Análisis por video. Todo pasa en el teléfono; solo se guardan las medidas. */
export default function TecnicaPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('pick');
  const [supported, setSupported] = useState<boolean | null>(null);
  const [lift, setLift] = useState(kept.lift);
  const [kg, setKg] = useState(kept.kg);
  const [athlete, setAthlete] = useAthlete();
  const shelf = useShelf();
  /** La serie del entreno de la que viene. */
  const [link, setLink] = useState<SetLink | null>(null);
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
  const { info, opening, open, frame, still: getStill, disc, run, close, reset } = useTechnique(fail);

  // En un efecto: la página es estática y debe hidratar igual en todos lados.
  useEffect(() => setSupported(TechniqueClient.supported()), []);
  const follow = useCallback(
    (next: SetLink) => {
      setLink(next);
      setLift(next.lift);
      setKg(String(next.kg));
      if (next.style) setAthlete({ style: next.style });
    },
    [setAthlete],
  );
  useEffect(() => {
    const next = readSetLink(window.location.search);
    if (next) follow(next);
  }, [follow]);

  const go = useCallback((next: Step) => {
    setError(null);
    setStep(next);
  }, []);

  const moment = momentIn(range, marking.t);
  const stale = step === 'disc' && still?.t !== moment;
  const shown = still !== null;
  // Si el recorte dejó fuera el momento donde se marcó, esa marca ya no sirve.
  useEffect(() => {
    if (step !== 'disc' || marking.t === null || marking.t === moment) return;
    setMarking((now) => ({ ...now, t: null, mark: null, tap: null, ring: 'unset', ratio: null, zoomed: false }));
  }, [step, marking.t, moment]);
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
    // Al deslizar el momento solo se pide el cuadro donde se detiene.
    const timer = setTimeout(
      () =>
        getStill(moment).then(
          (next) => {
            if (done) next.bitmap.close();
            else setStill({ t: moment, ...next });
          },
          (cause) => {
            if (!done) fail(cause);
          },
        ),
      shown ? 200 : 0,
    );
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [stale, shown, moment, getStill, fail]);

  async function choose(file: File) {
    setError(null);
    const opened = await open(file);
    if (!opened) return;
    kept.video = {
      // Una serie tiene un solo análisis, con su misma identidad: el nuevo reemplaza al que hubiera.
      clientId: link?.setClientId ?? crypto.randomUUID(),
      day: link ? toLocalDate(new Date()) : dayOf(opened.day, file),
      link,
    };
    setRange(trim({ from: 0, to: opened.duration }, 'from', 0, opened.duration));
    setMarking(NO_MARKING);
    setStill(null);
    setResult(null);
    go('trim');
  }

  async function analyze(box: Box, discCm: number) {
    setProgress(START);
    go('work');
    const used = { athlete, kg: readKg(kg) };
    const { clientId, day, link: source } = kept.video;
    const thighs = shelf.sets.flatMap((set) => (set.clientId === clientId ? [] : (set.thigh ?? [])));
    const done = await run(
      { lift, kg: used.kg, from: range.from, to: range.to, box, markedAt: moment, discCm, athlete, thighs },
      setProgress,
    );
    if (done) {
      const logged = toLogged(done, { clientId, day, kg: used.kg, setClientId: source?.setClientId ?? null });
      setResult({ run: done, from: done.from, ...used, logged, removed: false });
      setStep('result');
      if (logged.reps.length) void shelf.save(logged);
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
    // El siguiente video ya no es de esa serie.
    if (link) router.replace('/entreno/tecnica');
    setLink(null);
    go('pick');
  }

  function saveAgain(logged: LoggedSet) {
    setResult((now) => now && { ...now, logged });
    // Si analiza otra vez el mismo video, lo corregido se queda. En `kept` también: al salir de la
    // pantalla sin dejar el campo, esto corre cuando ya no hay estado que cambiar.
    kept.video.day = logged.day;
    kept.kg = logged.kg === null ? '' : String(logged.kg);
    setKg(kept.kg);
    void shelf.save(logged);
  }

  function takeAway({ clientId }: LoggedSet) {
    setResult((now) => now && { ...now, removed: true });
    void shelf.remove(clientId);
  }

  function back() {
    if (step === 'pick') router.push(link ? sessionHref(link.sessionId) : '/entreno');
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
          // El video abierto es de otra serie: seguir con él le daría a esta sus medidas.
          canResume={info !== null && (!link || link.setClientId === kept.video.link?.setClientId)}
          linked={link !== null}
          saved={shelf.sets.length}
          onLift={setLift}
          onKg={setKg}
          onAthlete={setAthlete}
          onFile={(file) => void choose(file)}
          onResume={() => {
            const { clientId, link: source } = kept.video;
            // El peso pudo corregirse después, en el análisis o en la serie: vale el guardado.
            const kilos = shelf.sets.find((set) => set.clientId === clientId)?.kg;
            if (source) follow({ ...source, kg: kilos ?? source.kg });
            go('trim');
          }}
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
        (still && !(stale && error) ? (
          <DiscStep
            info={info}
            still={still}
            range={range}
            moment={moment}
            marking={marking}
            onFind={(x, y) => disc({ ...range, t: moment, x, y })}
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
      {step === 'result' && result && link && result.logged.setClientId && (
        <TodaySection
          sessionId={link.sessionId}
          setClientId={result.logged.setClientId}
          log={shelf.sets}
        />
      )}
      {step === 'result' && result && (
        <ResultStep
          result={result.run}
          frame={frame}
          lift={lift}
          from={result.from}
          athlete={result.athlete}
          kg={result.kg}
          source={info ? `${info.codec} de ${info.width} × ${info.height}` : ''}
          logged={result.logged}
          removed={result.removed}
          log={shelf.sets}
          saving={shelf.state}
          backTo={link && sessionHref(link.sessionId)}
          onSave={saveAgain}
          onRemove={() => takeAway(result.logged)}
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
