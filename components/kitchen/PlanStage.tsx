import Link from 'next/link';
import type { Fewer } from '../../lib/kitchen/fewer';
import { containersText, dayName, duration } from '../../lib/kitchen/text';
import type { Gear, Kitchen } from '../../lib/kitchen/types';
import { count } from '../../lib/format';
import Switch from '../Switch';
import { PRIMARY, SECONDARY } from '../technique/styles';
import { Sources } from './Advice';
import FewerCard from './FewerCard';
import PackList from './PackList';
import Again from './Again';
import Soak from './Soak';
import { StepPreview } from './StepList';
import { CARD, HEADING, SUMMARY } from './styles';

interface PlanStageProps {
  kitchen: Kitchen;
  /** Cómo quedaría con menos cosas; null si no vale la pena. */
  fewer: Fewer | null;
  gear: Gear;
  today: string;
  /** Acaba de cambiar su menú: se puede deshacer. */
  changed: boolean;
  /** Hasta qué día tiene ya comida hecha, si esta la encima. */
  stocked: string | null;
  onGear: (gear: Gear) => void;
  onFewer: () => void;
  onUndo: () => void;
  onStart: () => void;
}

/** Antes de cocinar: cuánto tarda, qué lleva y cómo queda repartido. */
export default function PlanStage({ kitchen, fewer, gear, today, changed, stocked, onGear, onFewer, onUndo, onStart }: PlanStageProps) {
  const { day, steps, fish, boxes, minutes } = kitchen;
  if (!steps.length) {
    return (
      <>
        <section className={`${CARD} flex flex-col gap-1`}>
          <h2 className={HEADING}>Nada que adelantar</h2>
          <p className="text-base text-text">Lo de esos días se prepara al momento de comer.</p>
        </section>
        {fish.length > 0 && (
          <section className={CARD}>
            <PackList kitchen={kitchen} />
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <section aria-label="Resumen" className={`${CARD} flex flex-col gap-4`}>
        <div>
          <p className="numeric text-3xl font-extrabold text-text">{duration(minutes.total)}</p>
          <p className="text-base text-text">en la cocina, {duration(minutes.hands)} con las manos ocupadas</p>
        </div>
        <ul className="flex flex-col gap-1 text-base text-text">
          <li>{count(steps.length, 'cosa', 'cosas')} que cocer</li>
          <li>{containersText(boxes)}</li>
        </ul>
        <div className="border-t border-border pt-2">
          <Switch label="Tengo olla exprés" on={gear.pressure} onToggle={() => onGear({ ...gear, pressure: !gear.pressure })} />
          <Switch label="Tengo horno" on={gear.oven} onToggle={() => onGear({ ...gear, oven: !gear.oven })} />
        </div>
        {stocked && (
          <p className="text-base text-text">
            Ya tienes comida hecha hasta el {dayName(stocked).toLowerCase()}. Si empiezas esta, se borra la lista de lo que guardaste.
          </p>
        )}
        {day === today ? (
          <button type="button" onClick={onStart} className={PRIMARY}>
            Empezar a cocinar
          </button>
        ) : (
          <Link href={`/nutricion/super?desde=${day}`} className={SECONDARY}>
            Ver la lista del súper
          </Link>
        )}
      </section>

      {changed && (
        <div role="status" className={`${CARD} flex items-center justify-between gap-3`}>
          <p className="min-w-0 text-base text-text">Listo: ya cambió tu menú.</p>
          <button type="button" onClick={onUndo} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-accent">
            Deshacer
          </button>
        </div>
      )}
      {fewer && !stocked && <FewerCard swaps={fewer.swaps} now={kitchen} then={fewer.kitchen} onApply={onFewer} />}

      <Soak kitchen={kitchen} today={today} />

      <section aria-label="En este orden" className={CARD}>
        <h2 className={HEADING}>En este orden</h2>
        <StepPreview steps={steps} />
      </section>

      <Again kitchen={kitchen} today={today}>
        {(midweek) => <StepPreview steps={midweek} />}
      </Again>

      <details className={`${CARD} py-1`}>
        <summary className={SUMMARY}>Qué lleva cada recipiente</summary>
        <div className="pb-3 pt-1">
          <PackList kitchen={kitchen} />
        </div>
      </details>
      <Sources />
    </>
  );
}
