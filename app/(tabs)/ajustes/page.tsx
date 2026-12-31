'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Download, LogOut, Upload, UserCheck, UserRound, Users } from 'lucide-react';
import AiSetting from '../../../components/ai/AiSetting';
import { renewal } from '../../../components/ai/useAi';
import BackupSection from '../../../components/backup/BackupSection';
import { CHOICE_OFF, CHOICE_ON, FIELD, GROUP, ICON, ROW } from '../../../components/backup/styles';
import RestAlertSettings from '../../../components/rest/RestAlertSettings';
import ThemePicker from '../../../components/ThemePicker';
import { db, localSyncQueue } from '../../../lib/db/dexie';
import { forgetPerson } from '../../../lib/device';
import { limitText } from '../../../lib/limits/kinds';
import { hasUnsavedResult } from '../../../lib/meet/phone';
import { syncNowViaApi } from '../../../lib/sync/queue';
import { getWorkbook } from '../../../lib/sessions/workbook';
import { getCardioShelf } from '../../../lib/cardio/shelf';
import { getShelf } from '../../../lib/technique/shelf';
import { count, num } from '../../../lib/format';

/**
 * Página de ajustes (S21, T9): perfil (unidades, idioma),
 * importar historial de Strong (CSV), exportar todos los
 * datos y borrar la cuenta. Estilos solo con tokens de
 * DESIGN.md; sin hex crudo.
 *
 * Importar Strong: el CSV de la app Strong (Date, Workout
 * Name, Exercise Name, Set Order, Weight, Weight Unit, Reps…
 * con fecha ISO). La unidad (kg/lb) se confirma ANTES de
 * importar: sin archivo, sin unidad elegida y sin
 * confirmación, el botón no se activa. Las filas sin
 * emparejar (fecha rota o ejercicio desconocido) se listan
 * en el resumen sin tumbar la importación.
 */

interface Profile {
  id: string;
  name: string;
  email: string;
  units: 'kg' | 'lb';
  language: 'es' | 'en';
  gymId: string | null;
}

interface ImportSummary {
  sessions: number;
  sets: number;
  skipped: number;
  unmatched: Array<{
    row: number;
    exerciseName: string | null;
    date: string | null;
    reason: string;
  }>;
  sessionIds: string[];
}

const MAX_CSV_BYTES = 5 * 1024 * 1024;

export default function AjustesPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [units, setUnits] = useState<'kg' | 'lb'>('kg');
  const [language, setLanguage] = useState<'es' | 'en'>('es');
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvUnit, setCsvUnit] = useState<'kg' | 'lb'>('kg');
  const [csvConfirmed, setCsvConfirmed] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const [deleteStep, setDeleteStep] = useState<'idle' | 'confirm' | 'done'>(
    'idle',
  );
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  /** Se borró la cuenta, pero sus copias de respaldo no. */
  const [backupsLeft, setBackupsLeft] = useState(false);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [unsynced, setUnsynced] = useState(0);
  const [unsavedMeet, setUnsavedMeet] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setProfileError(false);
    try {
      const res = await fetch('/api/me');
      if (!res.ok) throw new Error('profile_load_failed');
      const body = (await res.json()) as { profile: Profile };
      setProfile(body.profile);
      setName(body.profile.name);
      setUnits(body.profile.units);
      setLanguage(body.profile.language);
    } catch {
      setProfileError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function handleSaveProfile() {
    setProfileSaved(false);
    const res = await fetch('/api/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, units, language }),
    });
    if (!res.ok) {
      setProfileError(true);
      return;
    }
    const body = (await res.json()) as { profile: Profile };
    setProfile(body.profile);
    setProfileSaved(true);
  }

  function handleFileChange(file: File | null) {
    setSummary(null);
    setImportError(null);
    setCsvConfirmed(false);
    if (!file) {
      setCsvFile(null);
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setImportError('El archivo supera los 5 MB.');
      setCsvFile(null);
      return;
    }
    setCsvFile(file);
  }

  async function handleImport() {
    if (!csvFile || !csvConfirmed) return;
    setImporting(true);
    setImportError(null);
    setSummary(null);
    try {
      const csv = await csvFile.text();
      const res = await fetch('/api/import/strong', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv, weightUnit: csvUnit }),
      });
      if (res.status === 429) {
        setImportError(limitText(renewal()));
        return;
      }
      const body = (await res.json().catch(() => ({}))) as {
        summary?: ImportSummary;
        error?: string;
      };
      if (!res.ok || !body.summary) {
        throw new Error(body.error ?? 'import_failed');
      }
      setSummary(body.summary);
    } catch {
      setImportError('No se pudo importar el archivo. Revisa el formato CSV de Strong.');
    } finally {
      setImporting(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    setExportError('');
    try {
      const res = await fetch('/api/export');
      if (res.status === 429) {
        setExportError(limitText(renewal()));
        return;
      }
      if (!res.ok) throw new Error('export_failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hierro83-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('No se pudo exportar. Reintenta más tarde.');
    } finally {
      setExporting(false);
    }
  }

  /** Nada de la persona se queda en este teléfono. */
  async function forgetDevice() {
    await db.delete();
    try {
      forgetPerson(window.localStorage);
    } catch {
      // Modo privado: no se guardó nada.
    }
  }

  async function handleDelete() {
    if (!deleteConfirmed) return;
    setDeleting(true);
    setDeleteError(false);
    try {
      const res = await fetch('/api/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) throw new Error('delete_failed');
      const body = (await res.json().catch(() => null)) as { backupsLeft?: boolean } | null;
      setBackupsLeft(body?.backupsLeft === true);
      await forgetDevice();
      setDeleteStep('done');
    } catch {
      setDeleteError(true);
    } finally {
      setDeleting(false);
    }
  }

  async function handleSignOut(discardPending: boolean) {
    setSigningOut(true);
    setSignOutError(false);
    try {
      // La cola local no dice de quién es cada cambio: si quedara algo,
      // se subiría a la siguiente cuenta que entre en este navegador.
      if (!discardPending) {
        if ((await localSyncQueue.pendingCount()) > 0) {
          await syncNowViaApi().catch(() => {});
        }
        if (getShelf().waiting() > 0) await getShelf().push();
        if (getCardioShelf().waiting() > 0) await getCardioShelf().push();
        if (getWorkbook().waiting() > 0) await getWorkbook().push();
        const pending =
          (await localSyncQueue.onlyLocalCount()) +
          getShelf().waiting() +
          getCardioShelf().waiting() +
          getWorkbook().waiting();
        const meet = hasUnsavedResult();
        setUnsynced(pending);
        setUnsavedMeet(meet);
        if (pending > 0 || meet) {
          setSigningOut(false);
          return;
        }
      }
      const res = await fetch('/api/auth/sign-out', { method: 'POST' });
      if (!res.ok) throw new Error('sign_out_failed');
      await forgetDevice();
      window.location.assign('/entrar');
    } catch {
      setSignOutError(true);
      setSigningOut(false);
    }
  }

  const canImport = csvFile !== null && csvConfirmed && !importing;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Ajustes</h1>

      <section aria-label="Perfil" className={GROUP}>
        {loading ? (
          <div role="status" className="py-3">
            <span className="sr-only">Cargando perfil…</span>
            <div className="h-10 animate-pulse rounded-md bg-surface-muted" />
          </div>
        ) : profileError && !profile ? (
          <div className="flex flex-col gap-2 py-3">
            <p className="text-base text-danger">No se pudo cargar el perfil.</p>
            <button type="button" onClick={() => void loadProfile()} className={CHOICE_OFF}>
              Reintentar
            </button>
          </div>
        ) : (
          <details className="group">
            <summary className={ROW}>
              <UserRound aria-hidden="true" className={ICON} />
              <span className="min-w-0 flex-1">
                <h2 className="text-lg font-bold text-text">Perfil</h2>
                <span className="block truncate text-sm text-muted">
                  {profile?.name || profile?.email}
                </span>
              </span>
              <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-3 pb-4">
              <label className="flex flex-col gap-1 text-sm font-medium text-text">
                Nombre
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
              </label>
              <div role="group" aria-label="Unidades" className="flex flex-col gap-1">
                <span className="text-sm font-medium text-text">Unidades</span>
                <div className="flex gap-2">
                  {(['kg', 'lb'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      aria-pressed={units === u}
                      onClick={() => setUnits(u)}
                      className={units === u ? CHOICE_ON : CHOICE_OFF}
                    >
                      {u === 'kg' ? 'Kilogramos (kg)' : 'Libras (lb)'}
                    </button>
                  ))}
                </div>
              </div>
              <div role="group" aria-label="Idioma" className="flex flex-col gap-1">
                <span className="text-sm font-medium text-text">Idioma</span>
                <div className="flex gap-2">
                  {(['es', 'en'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={language === l}
                      onClick={() => setLanguage(l)}
                      className={language === l ? CHOICE_ON : CHOICE_OFF}
                    >
                      {l === 'es' ? 'Español' : 'English'}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
              >
                Guardar perfil
              </button>
              {profileSaved && <p className="text-sm text-success">Perfil guardado.</p>}
            </div>
          </details>
        )}
      </section>

      <section aria-label="Coach" className={GROUP}>
        <h2 className="py-3 text-lg font-bold text-text">Coach</h2>
        {[
          { href: '/ajustes/coach', Icon: UserCheck, title: 'Mi coach', who: 'Quien me entrena' },
          { href: '/coach', Icon: Users, title: 'Mis atletas', who: 'A quien entreno' },
        ].map(({ href, Icon, title, who }) => (
          <Link key={href} href={href} className={ROW}>
            <Icon aria-hidden="true" className={ICON} />
            <span className="min-w-0 flex-1">
              <span className="block text-base text-text">{title}</span>
              <span className="block text-sm text-muted">{who}</span>
            </span>
            <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
          </Link>
        ))}
      </section>

      <section aria-label="Descanso entre series" className={GROUP}>
        <h2 className="py-3 text-lg font-bold text-text">Descanso entre series</h2>
        <div className="py-2">
          <RestAlertSettings />
        </div>
      </section>

      <ThemePicker />

      <AiSetting />

      <BackupSection />

      <section aria-label="Datos" className={GROUP}>
        <h2 className="py-3 text-lg font-bold text-text">Datos</h2>
        <details className="group">
          <summary className={ROW}>
            <Upload aria-hidden="true" className={ICON} />
            <span className="min-w-0 flex-1 text-base text-text">Importar historial de Strong</span>
            <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-3 pb-4">
            <p className="text-sm text-muted">
              Sube el CSV que exporta la app Strong. Las sesiones se crean terminadas con sus series;
              los ejercicios que no se reconozcan se listan sin tumbar la importación. Reimportar el
              mismo archivo no duplica nada.
            </p>
            <label className="flex flex-col gap-1 text-sm font-medium text-text">
              Archivo CSV de Strong (máx. 5 MB)
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                className="w-full min-w-0 rounded-md border border-border-input bg-surface px-3 py-2 text-base text-text"
              />
            </label>
            <div role="group" aria-label="Unidades del archivo" className="flex flex-col gap-1">
              <span className="text-sm font-medium text-text">Unidades del archivo</span>
              <div className="flex gap-2">
                {(['kg', 'lb'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={csvUnit === u}
                    onClick={() => setCsvUnit(u)}
                    className={csvUnit === u ? CHOICE_ON : CHOICE_OFF}
                  >
                    {u === 'kg' ? 'Kilogramos (kg)' : 'Libras (lb)'}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex min-h-12 items-center gap-2 text-sm text-text">
              <input
                type="checkbox"
                checked={csvConfirmed}
                onChange={(e) => setCsvConfirmed(e.target.checked)}
                className="h-5 w-5 shrink-0"
              />
              Confirmo que los pesos del archivo están en {csvUnit === 'kg' ? 'kilogramos' : 'libras'}.
            </label>
            <button
              type="button"
              disabled={!canImport}
              onClick={() => void handleImport()}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              {importing ? 'Importando…' : 'Importar'}
            </button>
            {importError && <p className="text-sm text-danger">{importError}</p>}
          {summary && (
            <div className="rounded-md bg-surface-muted p-3">
              <p className="text-sm font-semibold text-text">
                Importación terminada: {count(summary.sessions, 'sesión', 'sesiones')},{' '}
                {count(summary.sets, 'serie', 'series')}
                {summary.skipped > 0 &&
                  `, ${num(summary.skipped)} ya ${summary.skipped === 1 ? 'importada' : 'importadas'} (sin duplicar)`}
                .
              </p>
              {summary.unmatched.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
                  {summary.unmatched.map((u, i) => (
                    <li key={`${u.row}-${i}`}>
                      Fila {u.row}: {u.exerciseName ?? 'sin ejercicio'} —{' '}
                      {u.reason === 'invalid_date'
                        ? 'fecha no válida'
                        : u.reason === 'exercise_not_matched'
                          ? 'ejercicio no reconocido'
                          : 'serie no válida'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          </div>
        </details>
        <div>
          <button type="button" disabled={exporting} onClick={() => void handleExport()} className={`${ROW} disabled:opacity-50`}>
            <Download aria-hidden="true" className={ICON} />
            <span className="min-w-0 flex-1">
              <span className="block text-base text-text">
                {exporting ? 'Exportando…' : 'Exportar datos (JSON)'}
              </span>
              <span className="block text-sm text-muted">
                Todos tus datos: entrenos, nutrición, peso, programas y coaching. Con ese archivo puedes
                recuperar lo que falte, en Respaldo.
              </span>
            </span>
          </button>
          {exportError && (
            <p className="pb-3 text-sm text-danger">{exportError}</p>
          )}
        </div>
        <p className="py-3 text-xs text-muted">
          Tus datos se guardan en tu dispositivo (funciona sin conexión) y en la nube con acceso solo
          para tu cuenta. Además se guarda una copia diaria aparte. Puedes exportarlos o borrarlos
          cuando quieras. Si borras la cuenta, se eliminan todos tus datos y sus copias; las revisiones
          que escribiste como coach se conservan sin tu texto, para no borrar el historial de tu
          atleta.
        </p>
      </section>

      <section aria-label="Cuenta" className={GROUP}>
        <h2 className="py-3 text-lg font-bold text-text">Cuenta</h2>
        <div>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut(false)}
            className={`${ROW} disabled:opacity-50`}
          >
            <LogOut aria-hidden="true" className={ICON} />
            <span className="text-base text-text">
              {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </span>
          </button>
          {(unsynced > 0 || unsavedMeet) && (
            <div role="alert" className="flex flex-col gap-2 pb-4">
              {unsynced > 0 && (
                <p className="text-sm text-text">
                  {unsynced === 1 ? 'Hay 1 cambio sin subir.' : `Hay ${unsynced} cambios sin subir.`}{' '}
                  Conéctate y vuelve a intentarlo para no perderlos.
                </p>
              )}
              {unsavedMeet && (
                <p className="text-sm text-text">
                  El resultado de tu competencia solo está en este teléfono.{' '}
                  <Link href="/entreno/competencia" className="font-semibold text-accent underline">
                    Guárdalo en tu historial
                  </Link>{' '}
                  antes de salir.
                </p>
              )}
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut(true)}
                className="min-h-[3rem] rounded-md bg-danger px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
              >
                Salir y perder esos cambios
              </button>
            </div>
          )}
          {signOutError && (
            <p role="alert" className="pb-3 text-sm text-danger">
              No se pudo cerrar la sesión. Reintenta.
            </p>
          )}
        </div>
        <div>
        {deleteStep === 'done' ? (
          <p role="status" className="py-3 text-sm text-text">
            {backupsLeft
              ? 'Tus datos se borraron, pero las copias de respaldo no se pudieron borrar todavía. Vuelve a entrar en unos días y borra otra vez la cuenta para quitarlas.'
              : 'Tus datos se han borrado y tu sesión se cerró en todos tus dispositivos.'}
          </p>
        ) : deleteStep === 'confirm' ? (
          <div className="flex flex-col gap-3 py-4">
            <h3 className="text-base font-bold text-danger">Borrar mi cuenta</h3>
            <p className="text-sm text-text">
              Esto borra para siempre tus entrenos, nutrición, peso,
              programas, datos de coaching y las copias de respaldo. No se puede deshacer.
              Exporta tus datos antes si quieres conservarlos.
            </p>
            <label className="flex min-h-12 items-center gap-2 text-sm text-text">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                onChange={(e) => setDeleteConfirmed(e.target.checked)}
                className="h-5 w-5 shrink-0"
              />
              Entiendo que se borran todos mis datos y no se puede
              deshacer.
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!deleteConfirmed || deleting}
                onClick={() => void handleDelete()}
                className="h-12 flex-1 rounded-md bg-danger px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
              >
                {deleting ? 'Borrando…' : 'Borrar definitivamente'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteStep('idle');
                  setDeleteConfirmed(false);
                }}
                className="h-12 flex-1 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
              >
                Cancelar
              </button>
            </div>
            {deleteError && (
              <p className="text-sm text-danger">
                No se pudo borrar la cuenta. Reintenta más tarde.
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDeleteStep('confirm')}
            className="h-14 w-full text-left text-base font-semibold text-danger"
          >
            Borrar mi cuenta
          </button>
        )}
        </div>
      </section>
    </main>
  );
}
