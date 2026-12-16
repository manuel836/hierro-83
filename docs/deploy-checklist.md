# Hierro 83 — deploy checklist

La rama `main` local es mergeable sin nada de esto; **no es
lanzable** sin ello. Cada punto es un paso de deploy, no un cambio
de código — el código ya tiene los puntos de intercambio, y los
huecos son deliberados (no existen credenciales durante la
construcción local).

Estado al preparar (16 dic 2026): v1 cerrada (paridad 58.4%,
Vitest 337/337, Playwright 6/6, contraste 9/9 AA), repo git local
creado sin remoto, migraciones en `supabase/migrations/`, sin
proyecto Supabase ni proyecto Vercel creados, sin deploy.

## 1. Supabase (Postgres)

- [ ] Crear el proyecto Supabase (dashboard, región a elegir por
      Manuel, contraseña de la base guardada por él, nunca en chat).
      Proyecto de producción separado; nunca reutilizar uno de
      desarrollo. Activar backups.
- [ ] Correr `supabase/migrations/0001_init.sql` en el SQL editor
      (o `supabase db push` tras `supabase link`), y DESPUÉS
      `supabase/migrations/0002_seed.sql` UNA SOLA VEZ en base
      fresca. No correr 0001 dos veces en la misma base.
- [ ] Verificar en el proyecto vivo: 23 tablas, RLS habilitado en
      23/23 tablas, 45 policies, extensiones `pgcrypto` y `citext`
      existentes, índices únicos (`sessions_one_active_per_user`,
      `prs_one_per_user_exercise_range`,
      `targets_one_per_user_daytype`, `weight_one_per_user_day`,
      `water_one_per_user_day`, `coach_clients_one_active`).
- [ ] Crear los buckets de Storage (privados, URLs firmadas de
      15 min / 900 s, como usa el código):
      - `progress-photos` — fotos de progreso (T7).
      - `set-videos` — vídeos de series, ≤100 MB, MP4 (T12).
      Sin buckets, la subida de fotos/vídeos falla.
- [ ] Verificación en vivo (obligatoria antes de llamar v1
      production-ready): crear un perfil, registrar una serie y
      comprobar que no se duplica al reintentarla con el mismo
      `client_id`; intentar una segunda sesión activa (debe dar
      409); pesarse dos veces el mismo día (debe actualizar, no
      duplicar); un día sin comidas debe mostrarse vacío, no 0 kcal.
- [ ] Re-apuntar el seed al usuario real: el seed trae el perfil
      placeholder `00000000-0000-4000-8000-000000000001` para
      plantillas, objetivos y peso inicial. Al primer signup la app
      crea el perfil real (`id = auth.uid()`) y re-apunta esas
      filas. NO enviar el placeholder como usuario real.

## 2. Auth (magic link)

- [ ] En Supabase → Authentication → URL Configuration: Site URL
      = la URL de producción de Vercel
      (`https://<proyecto>.vercel.app`), y Redirect URLs con
      `https://<proyecto>.vercel.app/auth/callback`.
      La ruta `/auth/callback` ya existe (T14) e intercambia el
      código por sesión en cookies httpOnly.
- [ ] `NEXT_PUBLIC_APP_URL` en Vercel debe ser la misma URL base
      de producción: el magic link construye
      `${NEXT_PUBLIC_APP_URL}/auth/callback`
      (`lib/auth/magic-link.ts`).
- [ ] Probar en vivo: pedir magic link, abrirlo, comprobar que
      aterriza en `/entreno` y que sin código lleva a
      `/entreno?auth=error` sin exponer detalles.
- [ ] Supabase Auth envía el correo del magic link (no hay Resend
      ni correo propio en v1). Si el correo no llega, revisar el
      remitente de Supabase en el dashboard, no el código.

## 3. Variables de entorno en Vercel

Poner exactamente estas tres (lista verificada 16 dic 2026 con
grep de `process.env` en `app/ lib/ components/`). Son
`NEXT_PUBLIC_*`: llegan al navegador; aun así, se ponen en el
dashboard de Vercel, nunca en el repo ni en chat.

- [ ] `NEXT_PUBLIC_SUPABASE_URL` — URL del proyecto Supabase.
- [ ] `NEXT_PUBLIC_SUPABASE_ANON_KEY` — anon key del proyecto.
- [ ] `NEXT_PUBLIC_APP_URL` — URL base de producción
      (`https://<proyecto>.vercel.app`).
- [ ] NO existen en v1 (no crearlas): `SUPABASE_SERVICE_ROLE_KEY`
      (ningún código v1 la lee), `DATABASE_URL` (sin ORM directo),
      `RESEND_API_KEY` (sin correo propio), `CRON_SECRET` (sin
      cron), `STRIPE_*` (sin pagos).

## 4. Rate limiting + CSP con nonces (pendientes de T14 — NO fingir que existen)

- [ ] **Rate limiting: NO EXISTE en v1** (grep vacío en T14).
      Riesgo bajo para uso personal, pero es bloqueador antes de
      exponer la app a terceros. Añadirlo antes del primer deploy
      público (o dejar el deploy solo para Manuel).
- [ ] **CSP con nonces: NO EXISTE en v1.** La CSP actual usa
      `'unsafe-inline'` en script/style (deuda documentada en
      `next.config.mjs` y `DECISIONS.md`); solo aplica en
      producción. Migrar a nonces de Next en v1.5.
- [ ] `npm audit` en CI: **no ejecutable en este entorno**
      (registry 403 `policy_denied`). Correrlo en CI antes de
      desplegar. Conocido: `next@14.2.18` con aviso de seguridad
      (actualización 2025-12-11); parche dentro de 14.2.x pendiente.

## 5. Vercel

- [ ] Crear el proyecto Vercel `hierro-83` (o reutilizar el
      equipo ya usado para Mesa Libre) e importar el repo GitHub
      una vez creado el remoto (ver §6). Framework: Next.js.
      `vercel.json` ya existe y es mínimo (sin cron en v1).
- [ ] Conectar el repo para que `main` despliegue y las PRs
      tengan preview URLs.
- [ ] Confirmar que el build de producción pasa en Vercel
      (`npm run build` ya pasa en local).

## 6. Git / GitHub (remoto pendiente de Manuel)

- [ ] Repo git local ya creado (16 dic 2026, rama `main`, commit
      base con T0–T14). **NO hay remoto todavía.**
- [ ] Manuel decide el nombre del repo en GitHub y autoriza la
      creación del remoto. Solo entonces:
      ```bash
      cd ~/workspace/tracked-replica
      gh repo create <nombre> --public --source=. --remote=origin
      git push -u origin main
      ```
      O, si prefiere crear el repo en la web: `git remote add
      origin https://github.com/<usuario>/<nombre>.git`
      y luego `git push -u origin main`.
- [ ] Rama de trabajo recomendada para v1.5: `v1.5/<tarea>`
      desde `main` (ej. `v1.5/cardio-historial`).
- [ ] Verificar que `.gitignore` cubre `.env.local`,
      `.env*.local`, `node_modules/`, `.next/`, `test-results/`,
      `.vercel/` y `.supabase/` antes de cualquier push.

## 7. Nunca en producción

- [ ] **Nunca subir `.env.local`** ni pegar valores reales en
      chat. Solo en el dashboard de Vercel.
- [ ] **Nunca enviar el perfil placeholder del seed**
      (`00000000-0000-4000-8000-000000000001`) como usuario real.
- [ ] **Nunca desplegar con datos de prueba como usuario real:**
      el seed trae solo ejercicios/alimentos/objetivos de Manuel
      y su peso inicial 90 kg del 14 dic 2026; son semilla, no
      historial inventado.
- [ ] No hay pagos, Marketplace ni coach IA en v1: no activar
      Stripe ni nada parecido.

## 8. Verificación en vivo (después del primer deploy)

- [ ] La raíz `/` redirige a `/entreno` (fix T14).
- [ ] Login con magic link funciona en el teléfono de Manuel.
- [ ] Registrar una serie offline (modo avión) y comprobar que
      se sincroniza al reconectar sin duplicar.
- [ ] Registrar una comida y ver el día en verde frente a
      2,600 / 200 / 270 / 80; pesar 90 kg y ver la tendencia
      hacia 83 kg.
- [ ] Abrir el panel de coach y comprobar el 403 para un extraño.
- [ ] Confirmar que la PWA es instalable (manifest + iconos
      192/512 ya generados en T14).
