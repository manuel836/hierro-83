# Hierro 83 — lista para publicar

La app corre en Vercel y sus datos en Neon. Antes de publicar, pruébala
en tu equipo (README, «Probar en tu equipo»).

## 1. Neon: base, acceso y archivos

- [ ] Crear una cuenta gratuita en https://neon.com.
- [ ] En la carpeta del proyecto, entrar y crear el proyecto. La región
      importa: los archivos solo existen en algunas; `aws-us-east-1` sirve
      y es donde Vercel ejecuta la app.
      ```bash
      npx neon@latest login
      npx neon@latest link --project-name hierro-83 --region-id aws-us-east-1
      npx neon@latest deploy     # crea lo que declara neon.ts
      npx neon@latest env pull   # escribe las variables, sin mostrarlas
      npm run db:migrate         # crea las tablas y los datos semilla
      ```
- [ ] En la consola: Data API → **Refresh schema cache**. Sin esto, la
      API no ve las tablas nuevas. Repetirlo tras cada migración.
- [ ] Better Auth → correo y contraseña **encendido**, con verificación
      obligatoria por código y cierre de las demás sesiones al cambiar la
      contraseña, y **sin** mandar correo al registrarse (llegarían dos
      códigos y uno no sirve). Apagado, tampoco se envían los códigos (contesta 404).
      Desactivar localhost.
- [ ] Añadir el dominio de producción a los de confianza:
      `npx neon@latest neon-auth domain add https://hierro-83.vercel.app`.
      Si no, el envío del código falla con `INVALID_ORIGIN`.
- [ ] Comprobar en la base: 35 tablas en `public`, todas con RLS.
- [ ] Biblioteca, en este orden: `npm run db:foods`; clonar
      https://github.com/sergei-argutin/exercise-dataset fuera del
      proyecto; comprobar que el bucket `exercise-images` es de lectura
      pública; `npm run db:exercises -- <carpeta>`. Sin ella, los programas
      no pueden empezar un día.

El correo compartido de Neon tiene un límite bajo de envíos y sirve para
uso personal. Para más usuarios hace falta un proveedor SMTP propio.

## 2. Variables en Vercel

Producción y vista previa, como en `.env.local.example`:

- [ ] `NEON_AUTH_BASE_URL`, `NEON_DATA_API_URL`
- [ ] `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`
- [ ] `NEXT_PUBLIC_APP_URL` = `https://hierro-83.vercel.app`
- [ ] `GEMINI_API_KEY`, solo si se quiere la ayuda con IA. Sale de AI Studio →
      API keys, de un proyecto con facturación y saldo prepagado mayor que cero:
      sin saldo no contesta, y sin facturación Google usa lo que se manda. Se
      marca como «Sensitive». Tope mensual en AI Studio → Spend.
- [ ] `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_AI_TOKEN`, su respaldo. Salen del panel de Cloudflare: Workers AI → Use REST API →
      Create a Workers AI API Token. El token se marca como «Sensitive». En el
      plan Workers Free, al agotarse el cupo da error; nunca cobra.
- [ ] Respaldo diario: en Vercel → Storage, crear un almacén Blob **privado** y conectarlo al proyecto; Vercel pone sus
      variables. Sin él, la app funciona y Ajustes dice que el respaldo no está activado. El plan gratuito no cobra: al
      pasarse, se bloquea 30 días.
- [ ] **No** poner `DATABASE_URL`: la app no la usa y se salta RLS.
- [ ] Borrar las antiguas `NEXT_PUBLIC_SUPABASE_*`.
- [ ] Volver a desplegar: las variables solo entran en despliegues nuevos.

## 3. Límites del plan gratuito de Neon (dic 2026)

1 GB de base, 5 GB de archivos, 5 GB de tráfico y 100 horas de cómputo al
mes. La base se duerme tras 5 minutos sin uso y despierta sola. Si se
agota el tráfico o el cómputo, se detiene hasta el mes siguiente; los
datos no se borran. Las copias diarias viven en Vercel, no en Neon.

## 4. Límite de peticiones y CSP

- [x] **Límite de peticiones:** topes por cuenta (migración 0014) y freno al
      acceso (`lib/auth/attempts.ts`). Opcional y más exacto: una regla en
      Vercel → Firewall, 15 peticiones cada 10 minutos por IP en
      `/api/auth/send-code`, `/api/auth/verify-code` y `/api/auth/enter`.
- [ ] **CSP con nonces: NO EXISTE en v1.** La CSP actual usa
      `'unsafe-inline'` en script/style (deuda documentada en
      `next.config.mjs` y `DECISIONS.md`); solo aplica en
      producción. Migrar a nonces de Next en v1.5.
- [ ] `npm audit`: sin avisos (24 dic 2026).

## 7. Nunca en producción

- [ ] **Nunca subir `.env.local`** ni pegar valores reales en
      chat. Solo en el dashboard de Vercel.
- [ ] **Nunca enviar el perfil placeholder del seed**
      (`00000000-0000-4000-8000-000000000001`) como usuario real.
- [ ] **Nunca desplegar con datos de prueba como usuario real:**
      el seed trae solo ejercicios/alimentos/objetivos de Manuel
      y su peso inicial 90 kg del 14 dic 2026; son semilla, no
      historial inventado.
- [ ] No hay pagos ni Marketplace: no activar Stripe ni nada parecido.

## 8. Verificación en vivo (después del primer deploy)

- [ ] La raíz `/` redirige a `/hoy`.
- [ ] Crear cuenta con el código del correo y entrar con contraseña
      funciona en el teléfono, también con la app instalada.
- [ ] Subir una foto de progreso y verla; otra cuenta no la ve.
- [ ] Abrir la app una vez con señal, poner modo avión, abrirla otra
      vez, empezar, registrar y terminar. Al volver la señal queda
      arriba una sola vez.
- [ ] En Ajustes → «Descanso entre series», activar el aviso, bloquear
      el teléfono y recibir el de prueba. Si no llega: en Vercel, los
      registros de `/api/queues/rest` y la cola `descansos`.
- [ ] Registrar una comida y ver el día en verde frente a
      2,600 / 200 / 270 / 80; pesar 90 kg y ver la tendencia
      hacia 83 kg.
- [ ] Abrir el panel de coach y comprobar el 403 para un extraño.
- [ ] Confirmar que la PWA es instalable (manifest + iconos
      192/512 ya generados en T14).
