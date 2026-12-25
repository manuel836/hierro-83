'use client';

import { useParams } from 'next/navigation';
import SessionScreen from '../../../../components/session/SessionScreen';

/** Un entreno por su dirección de siempre; el que está en curso se abre en /entreno/sesion. */
export default function SessionPage() {
  return <SessionScreen sessionId={String(useParams().id)} />;
}
