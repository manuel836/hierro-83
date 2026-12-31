# Entrar con correo y contraseña

Lo pidió la persona: el correo se verifica al crear la cuenta; después se entra solo con correo y contraseña, y el código
vuelve a pedirse únicamente para poner una contraseña nueva. La contraseña la guarda Neon Auth; la app nunca la guarda ni
la anota.

## Un solo recorrido con código

Cuenta nueva, cuenta de antes (sin contraseña) y olvido terminan igual: código del correo + contraseña nueva.

1. `POST /api/auth/send-code {email, kind: 'new' | 'reset'}`.
   - `new`: primero `/sign-up/email` con una contraseña al azar que nadie conoce y nombre vacío. Si el correo ya existe,
     Neon no cambia nada. Así, nadie deja puesta su contraseña en el correo de otra persona.
   - Los dos: `/email-otp/request-password-reset`. Contesta igual exista o no la cuenta.
2. `POST /api/auth/verify-code {email, code, password}`: `/email-otp/reset-password` (pone la contraseña, marca el correo
   como verificado y cierra las demás sesiones) y luego `/sign-in/email`.
3. `POST /api/auth/enter {email, password}`: `/sign-in/email`.

Los dos últimos abren la sesión igual que antes: cookies propias, `ensure_profile`, y si algo falla a la mitad se cierra.
Si la contraseña ya quedó guardada pero no se pudo abrir la sesión, se dice eso y se manda a entrar. Se quita entrar solo
con código.

## Contraseña

De 8 a 128 caracteres, sin las más comunes ni la igual al correo (`lib/auth/password.ts`, lo usan pantalla y servidor). Sin
exigir símbolos ni mayúsculas: NIST SP 800-63B lo desaconseja. Se puede ver mientras se escribe y pegar; el llavero del
iPhone la guarda y la sugiere (`autocomplete`).

## Lo que se dice cuando falla

| Qué pasó | Respuesta | Se dice |
| --- | --- | --- |
| Correo o contraseña mal, sin contraseña o sin cuenta | 401 `wrong_login` | Lo mismo en los tres casos, y cómo crear la contraseña |
| Código mal, vencido o probado demasiadas veces | 400 `invalid_code` | Pedir otro. Sin distinguirlos: solo se agota el de un correo con cuenta |
| Pasó nuestro freno | 429 `too_many` | Esperar 10 minutos |
| Neon frena (429; cuenta a todos juntos, porque ve la dirección de Vercel) | 503 `busy` | Esperar un minuto |
| Neon falla o no contesta | 502 `down` | Es falla nuestra |

Una falla de Neon (`busy` o `down`) devuelve el intento del correo; el de la conexión no, para que nadie insista sin fin.
Un 404 de Neon se anota en los registros con la causa probable: el ajuste de correo y contraseña está apagado.

## Pantalla `/entrar`

- **Entrar**: correo, contraseña, «Entrar». Debajo: «No tengo contraseña o la olvidé» y «Crear cuenta». Aviso corto: quien
  antes entraba con código crea aquí su contraseña y conserva sus datos.
- **Pedir código**: correo, «Enviarme un código».
- **Código y contraseña nueva**: «Guardar y entrar». Se puede pedir otro código.
- El correo escrito se conserva al cambiar de paso. Sigue la pregunta de antes de borrar lo de otra cuenta.

## Fuera de alcance

Cambiarla desde Ajustes, Google, Apple y llaves de acceso.
