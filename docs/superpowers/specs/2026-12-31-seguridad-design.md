# Seguridad: lo que faltaba de la lista de 19

Aprobado el 31 de diciembre de 2026, a partir de un video con 19 puntos. Catorce ya estaban cubiertos; aquí va el resto.

## 1. Topes de peticiones

**Sin sesión** (pedir y probar códigos): `lib/auth/attempts.ts`. Cada 10 minutos, 30 intentos por conexión; por correo
desde una misma conexión, 5 códigos y 15 pruebas, y 40 y 120 entre todas. Cuenta en la memoria de cada servidor: con varios a la vez deja pasar algo más. La regla del firewall de
Vercel sería exacta, pero se pone a mano en el panel y la persona decidió no hacerlo.

**Con sesión**: topes por cuenta y día en lo que cuesta dinero, cupo o tiempo. Se cuentan en la base, porque Vercel atiende
desde varias instancias a la vez. El día es UTC, como el tope de la IA.

| Uso | Rutas | Al día |
| --- | --- | --- |
| `export` | `GET /api/export` | 20 |
| `import` | `POST /api/import/strong` | 20 |
| `backup` | `POST /api/backup`, solo si va a hacer la copia | 6 |
| `restore` | `POST /api/backup/compare` y `/restore` | 60 |
| `barcode` | `GET /api/foods/barcode/[code]`, solo si pregunta fuera | 150 |
| `upload` | permisos para subir foto o video | 60 |

- Nunca se topa lo del entreno, la comida ni el peso: perder una serie es peor que una petición de más.
- Si la base no puede contar (falta la migración, por ejemplo), se deja pasar y se anota: el tope protege, no estorba.
- Al llegar, 429 `too_many` y un texto que dice cuándo se renueva.

## 2. Dependencias

`minimatch` subió por una falla de gravedad media. Las alertas automáticas de GitHub quedan
apagadas (decisión de la persona): `npm audit` se corre al hacer cada mejora.

## 3. Lo que sobra

Las variables `NEXT_PUBLIC_SUPABASE_*` de Vercel ya nada las lee; se quedan, porque no exponen nada de esta app. La cola vieja de Dexie se queda hasta que nadie traiga una
versión anterior: quitarla antes perdería series sin subir.

## 4. Auditoría

Al terminar, una revisión independiente intenta entrar a los datos de otra cuenta en la base local. Resultado:
`docs/auditoria-seguridad.md`.

## Fuera

Quitar `'unsafe-inline'` de la política de contenido pide un valor nuevo por visita: ninguna página podría guardarse hecha y
se perdería abrir la app sin señal. React ya escapa lo que escribe la persona.
