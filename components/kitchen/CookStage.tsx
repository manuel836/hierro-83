import { stillCooking, type Started } from '../../lib/kitchen/phone';
import { listText, thawText } from '../../lib/kitchen/text';
import { againId, repeatState, restOfWeek } from '../../lib/kitchen/week';
import { addDays } from '../../lib/stats/calendar';
import { SECONDARY } from '../technique/styles';
import { useAwake } from '../useAwake';
import Advice, { EAT, KEEP, Sources } from './Advice';
import Again from './Again';
import PackList from './PackList';
import Soak from './Soak';
import StepList, { StepPreview } from './StepList';
import { CARD, HEADING, SUMMARY } from './styles';
import WeekList from './WeekList';

interface CookStageProps {
  started: Started;
  today: string;
  onToggle: (id: string) => void;
  /** Regresar a planear, el mismo día. */
  onDiscard: () => void;
  /** Ver la de la semana que sigue. */
  onNext: () => void;
}

/** Ya empezó: ese día, los pasos con su casilla; después, qué pasar al refri y qué ponerle a cada plato. */
export default function CookStage({ started: { kitchen, done }, today, onToggle, onDiscard, onNext }: CookStageProps) {
  const { day, steps, soak } = kitchen;
  const cooking = stillCooking(day, today, new Date().getHours());
  const repeat = repeatState(kitchen, done, today);
  useAwake(cooking || repeat === 'due');

  const again = repeat && (
    <Again kitchen={kitchen} today={today}>
      {(again) => (repeat === 'due' ? <StepList steps={again} idOf={againId} done={done} onToggle={onToggle} /> : <StepPreview steps={again} />)}
    </Again>
  );

  if (!cooking) {
    return (
      <>
        {repeat === 'due' && again}
        <section aria-label="Lo que tienes listo" className={`${CARD} flex flex-col gap-3`}>
          <h2 className={HEADING}>Lo que tienes listo</h2>
          <WeekList kitchen={kitchen} today={today} />
        </section>
        {repeat === 'later' && again}
        <Advice title="Al recalentar" tips={EAT} />
        <details className={`${CARD} py-1`}>
          <summary className={SUMMARY}>Qué lleva cada recipiente</summary>
          <div className="pb-3 pt-1">
            <PackList kitchen={kitchen} />
          </div>
        </details>
        <Sources />
        <button type="button" onClick={onNext} className={SECONDARY}>
          Planear la siguiente
        </button>
      </>
    );
  }

  const ready = steps.filter(({ id }) => done[id]).length;
  // El arroz de mañana se congela hoy y se saca hoy mismo.
  const tonight = restOfWeek(kitchen, day).days.find(({ date }) => date === addDays(day, 1))?.thaw ?? [];
  return (
    <>
      {soak.some(({ id }) => !done[id]) && <Soak kitchen={kitchen} today={day} />}
      <section aria-label="Cuece en este orden" className={CARD}>
        <h2 className={HEADING}>Cuece en este orden</h2>
        <p role="status" className="text-sm text-muted">
          {ready === steps.length ? 'Todo puesto. Ahora, a repartir.' : `Llevas ${ready} de ${steps.length}. Marca cada cosa al ponerla.`}
        </p>
        <StepList steps={steps} done={done} onToggle={onToggle} />
      </section>
      <section aria-label="Reparte en recipientes" className={`${CARD} flex flex-col gap-3`}>
        <h2 className={HEADING}>Reparte en recipientes</h2>
        {tonight.length > 0 && (
          <p className="text-base font-semibold text-text">
            {thawText(addDays(day, 1), day)}, para mañana: {listText(tonight)}.
          </p>
        )}
        <PackList kitchen={kitchen} done={done} onToggle={onToggle} />
      </section>
      <Advice title="Para que aguante" tips={KEEP} />
      {again}
      <Sources />
      <button type="button" onClick={onDiscard} className={SECONDARY}>
        Volver a planearla
      </button>
    </>
  );
}
