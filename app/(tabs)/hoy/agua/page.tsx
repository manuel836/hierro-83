'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PRIMARY } from '../../../../components/nutriplan/Field';
import WaterCard from '../../../../components/today/WaterCard';
import WaterQuiz, { type WaterProfile } from '../../../../components/water/WaterQuiz';

const CARD = 'flex flex-col gap-4 rounded-lg border border-border bg-surface p-4';

/** El agua de hoy y su meta: un cuestionario corto con el resultado a la vista. */
export default function AguaPage() {
  const [profile, setProfile] = useState<WaterProfile | null>(null);
  const [problem, setProblem] = useState<'' | 'failed' | 'signed-out'>('');

  const load = useCallback(async () => {
    setProblem('');
    try {
      const response = await fetch('/api/water/goal', { signal: AbortSignal.timeout(30_000) });
      if (response.status === 401) return setProblem('signed-out');
      if (!response.ok) throw new Error(`http_${response.status}`);
      setProfile((await response.json()) as WaterProfile);
    } catch {
      setProblem('failed');
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 bg-bg p-4">
      <Link
        href="/hoy"
        aria-label="Volver a Hoy"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text"
      >
        <ArrowLeft aria-hidden="true" className="h-5 w-5" />
      </Link>
      <h1 className="text-3xl font-extrabold text-text">Tu meta de agua</h1>
      <WaterCard />
      {problem === 'signed-out' ? (
        <section className={CARD}>
          <p className="text-base text-text">Entra para ver tu meta de agua.</p>
          <Link href="/entrar" className={PRIMARY}>
            Entrar con mi correo
          </Link>
        </section>
      ) : problem === 'failed' ? (
        <section role="alert" className={CARD}>
          <p className="text-base text-text">No se pudo cargar tu meta de agua.</p>
          <button type="button" onClick={() => void load()} className={PRIMARY}>
            Reintentar
          </button>
        </section>
      ) : !profile ? (
        <div role="status" className="h-64 animate-pulse rounded-lg bg-surface-muted">
          <span className="sr-only">Cargando…</span>
        </div>
      ) : (
        <WaterQuiz profile={profile} />
      )}
    </main>
  );
}
