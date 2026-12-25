'use client';

import { useRouter } from 'next/navigation';
import { sessionHref } from '../../lib/sessions/link';
import { todayFor, todayText, type Choice } from '../../lib/sessions/today-load';
import { getWorkbook } from '../../lib/sessions/workbook';
import { TECHNIQUE_EVIDENCE } from '../../lib/technique/evidence';
import type { LoggedSet } from '../../lib/technique/log';
import ReasonList from '../planner/ReasonList';
import { useTodayLoad } from '../session/useTodayLoad';
import { PRIMARY, SECONDARY } from './styles';

/**
 * Cómo viene hoy y qué hacer con lo que falta, al analizar una serie del entreno en curso. Va
 * primero: se lee entre series. Se contesta aquí y se regresa con el peso ya puesto.
 */
export default function TodaySection({
  sessionId,
  setClientId,
  log,
}: {
  sessionId: string;
  setClientId: string;
  log: LoggedSet[];
}) {
  const router = useRouter();
  const { choices, choose } = useTodayLoad(sessionId);
  const session = getWorkbook().get(sessionId)?.session;
  const open = session?.status === 'active' || session?.status === 'paused';
  const exerciseId = session?.sets.find((set) => set.client_id === setClientId)?.exercise_id;
  const today = session && open && exerciseId ? todayFor(session, exerciseId, log, choices[exerciseId]) : null;
  const said = today && todayText(today);
  if (!exerciseId || !said) return null;

  const { offer } = today;
  const answer = (choice: Choice) => {
    choose(exerciseId, choice);
    router.push(sessionHref(sessionId));
  };
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-text">Cómo vienes hoy</h2>
      <ReasonList reasons={[said]} studies={TECHNIQUE_EVIDENCE} />
      {offer && (
        <>
          <button type="button" onClick={() => answer(offer.take)} className={PRIMARY}>
            {offer.label} y seguir
          </button>
          <button type="button" onClick={() => answer(offer.leave)} className={SECONDARY}>
            Dejarlo igual y seguir
          </button>
        </>
      )}
    </section>
  );
}
