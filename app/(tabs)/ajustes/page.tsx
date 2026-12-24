'use client';

import { useCallback, useEffect, useState } from 'react';
import ThemePicker from '../../../components/ThemePicker';
import { db, localSyncQueue } from '../../../lib/db/dexie';
import { syncNowViaApi } from '../../../lib/sync/queue';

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
  const [exportError, setExportError] = useState(false);

  const [deleteStep, setDeleteStep] = useState<'idle' | 'confirm' | 'done'>(
    'idle',
  );
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [unsynced, setUnsynced] = useState(0);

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
    setExportError(false);
    try {
      const res = await fetch('/api/export');
      if (!res.ok) throw new Error('export_failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hierro83-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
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
      await db.delete();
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
        const pending = await localSyncQueue.onlyLocalCount();
        setUnsynced(pending);
        if (pending > 0) {
          setSigningOut(false);
          return;
        }
      }
      const res = await fetch('/api/auth/sign-out', { method: 'POST' });
      if (!res.ok) throw new Error('sign_out_failed');
      await db.delete();
      window.location.assign('/entrar');
    } catch {
      setSignOutError(true);
      setSigningOut(false);
    }
  }

  const canImport = csvFile !== null && csvConfirmed && !importing;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">Ajustes</h1>
      <ThemePicker />

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-text">Perfil</h2>
        {loading ? (
          <p className="mt-2 text-base text-muted">Cargando perfil…</p>
        ) : profileError && !profile ? (
          <p className="mt-2 text-base text-danger">
            No se pudo cargar el perfil. Reintenta más tarde.
          </p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium text-text">
              Nombre
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-text">Unidades</span>
              <div className="flex gap-2">
                {(['kg', 'lb'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnits(u)}
                    className={
                      units === u
                        ? 'h-12 flex-1 rounded-md bg-accent text-base font-semibold text-on-accent'
                        : 'h-12 flex-1 rounded-md bg-surface-muted text-base font-semibold text-text'
                    }
                  >
                    {u === 'kg' ? 'Kilogramos (kg)' : 'Libras (lb)'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-text">Idioma</span>
              <div className="flex gap-2">
                {(['es', 'en'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLanguage(l)}
                    className={
                      language === l
                        ? 'h-12 flex-1 rounded-md bg-accent text-base font-semibold text-on-accent'
                        : 'h-12 flex-1 rounded-md bg-surface-muted text-base font-semibold text-text'
                    }
                  >
                    {l === 'es' ? 'Español' : 'English'}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveProfile()}
              className="mt-1 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Guardar perfil
            </button>
            {profileSaved && (
              <p className="text-sm text-success">Perfil guardado.</p>
            )}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-text">
          Importar historial de Strong
        </h2>
        <p className="mt-1 text-sm text-muted">
          Sube el CSV que exporta la app Strong. Las sesiones se crean
          terminadas con sus series; los ejercicios que no se reconozcan
          se listan sin tumbar la importación. Reimportar el mismo
          archivo no duplica nada.
        </p>
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Archivo CSV de Strong (máx. 5 MB)
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              className="rounded-md border border-border-input bg-surface px-3 py-2 text-base text-text"
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">
              Unidades del archivo
            </span>
            <div className="flex gap-2">
              {(['kg', 'lb'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setCsvUnit(u)}
                  className={
                    csvUnit === u
                      ? 'h-12 flex-1 rounded-md bg-accent text-base font-semibold text-on-accent'
                      : 'h-12 flex-1 rounded-md bg-surface-muted text-base font-semibold text-text'
                  }
                >
                  {u === 'kg' ? 'Kilogramos (kg)' : 'Libras (lb)'}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-text">
            <input
              type="checkbox"
              checked={csvConfirmed}
              onChange={(e) => setCsvConfirmed(e.target.checked)}
              className="mt-1 h-5 w-5"
            />
            Confirmo que los pesos del archivo están en{' '}
            {csvUnit === 'kg' ? 'kilogramos' : 'libras'}.
          </label>
          <button
            type="button"
            disabled={!canImport}
            onClick={() => void handleImport()}
            className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
          >
            {importing ? 'Importando…' : 'Importar'}
          </button>
          {importError && (
            <p className="text-sm text-danger">{importError}</p>
          )}
          {summary && (
            <div className="rounded-md border border-border bg-surface-muted p-3">
              <p className="text-sm font-semibold text-text">
                Importación terminada: {summary.sessions} sesiones,{' '}
                {summary.sets} series
                {summary.skipped > 0 &&
                  `, ${summary.skipped} ya importadas (sin duplicar)`}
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
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-text">Exportar mis datos</h2>
        <p className="mt-1 text-sm text-muted">
          Descarga un JSON con todos tus datos: entrenos, nutrición,
          peso, programas y coaching.
        </p>
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExport()}
          className="mt-3 h-12 w-full rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
        >
          {exporting ? 'Exportando…' : 'Exportar datos (JSON)'}
        </button>
        {exportError && (
          <p className="mt-2 text-sm text-danger">
            No se pudo exportar. Reintenta más tarde.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-text">Tus datos</h2>
        <p className="mt-1 text-sm text-muted">
          Tus datos se guardan en tu dispositivo (funciona sin
          conexión) y en la nube con acceso solo para tu cuenta.
          Puedes exportarlos o borrarlos cuando quieras. Si borras
          la cuenta, se eliminan todos tus datos; las revisiones
          que escribiste como coach se conservan sin tu texto,
          para no borrar el historial de tu cliente.
        </p>
      </section>

      <section className="rounded-lg border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-text">Sesión</h2>
        <button
          type="button"
          disabled={signingOut}
          onClick={() => void handleSignOut(false)}
          className="mt-3 h-12 w-full rounded-md bg-surface-muted px-5 text-sm font-semibold text-text disabled:opacity-50"
        >
          {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </button>
        {unsynced > 0 && (
          <div role="alert" className="mt-3 flex flex-col gap-2">
            <p className="text-sm text-text">
              {unsynced === 1
                ? 'Hay 1 cambio sin subir.'
                : `Hay ${unsynced} cambios sin subir.`}{' '}
              Conéctate y vuelve a intentarlo para no perderlos.
            </p>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut(true)}
              className="h-12 rounded-md bg-danger px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              Salir y perder esos cambios
            </button>
          </div>
        )}
        {signOutError && (
          <p role="alert" className="mt-2 text-sm text-danger">
            No se pudo cerrar la sesión. Reintenta.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-danger bg-surface p-4">
        <h2 className="text-lg font-semibold text-danger">Borrar mi cuenta</h2>
        {deleteStep === 'done' ? (
          <p className="mt-2 text-sm text-text">
            Tus datos se han borrado y tu sesión se cerró en todos tus
            dispositivos.
          </p>
        ) : deleteStep === 'confirm' ? (
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-sm text-text">
              Esto borra para siempre tus entrenos, nutrición, peso,
              programas y datos de coaching. No se puede deshacer.
              Exporta tus datos antes si quieres conservarlos.
            </p>
            <label className="flex items-start gap-2 text-sm text-text">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                onChange={(e) => setDeleteConfirmed(e.target.checked)}
                className="mt-1 h-5 w-5"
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
            className="mt-3 h-12 w-full rounded-md bg-danger px-5 text-sm font-semibold text-on-accent"
          >
            Borrar mi cuenta
          </button>
        )}
      </section>
    </main>
  );
}
