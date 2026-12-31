# Auditoría de seguridad (31 de diciembre de 2026)

Un revisor independiente actuó como atacante con dos cuentas, solo contra la app compilada y la base **locales**. La pregunta
principal: ¿puede una cuenta leer, cambiar o borrar algo de otra? **No pudo en ningún intento.**

## Los 19 puntos

| Punto | Estado |
| --- | --- |
| Claves escondidas, variables de entorno, secretos en Git | Bien. Nada en el código, el historial ni lo que llega al navegador |
| Rutas de administrador | No hay. El panel de coach solo enseña lo que un cliente le compartió |
| Inicio de sesión y contraseñas | Código de un uso por correo; no se guardan contraseñas |
| Cada quien ve lo suyo, base de datos | Bien. Las 38 tablas tienen su regla por usuario y sin sesión no se lee ninguna |
| Formularios, endpoints, CORS, cabeceras, modo de depuración, archivos expuestos | Bien |
| Límite de peticiones | Corregido: freno al acceso y topes por cuenta |
| Dependencias | Corregido: 0 fallas conocidas |
| XSS | Protección básica: React escapa todo. No se endurece más, porque rompería abrir la app sin señal |
| Quitar lo que sobra | Quedan dos variables viejas en Vercel y la cola de Dexie; no exponen nada |
| Auditoría | Esta |

## Lo que se intentó y resistió

- Las 128 combinaciones de ruta y método de la app, sin sesión y con los ids de otra persona.
- 170 intentos directos a la base (leer, editar, borrar, crear y pasar filas de dueño) y 12 funciones.
- 14 sesiones falsificadas; archivos ajenos; copias alteradas; filtros con inyección; textos con HTML en 19 pantallas.
- 50 exportaciones a la vez: pasaron 20, el tope.

## Lo que se encontró

| Hallazgo | Gravedad | Qué se hizo |
| --- | --- | --- |
| El freno del acceso guardaba correos enormes en memoria | Media | Corregido antes de publicarse |
| Con tu correo, alguien podía dejarte sin entrar 10 minutos | Media | Corregido: ahora se bloquea a sí mismo |
| Otra página podía cerrarte la sesión o meterte en otra cuenta | Media-baja | Corregido: se revisa de dónde viene la petición |
| Un coach ya terminado seguía escribiendo directo a la base | Baja | Corregido en la migración 0015 |
| La encuesta al terminar un entreno no tenía largo máximo | Baja | Corregido |
| Borrar la cuenta reinicia los topes del día | Baja | Aceptado: abrir otra cuenta logra lo mismo |
| Quien sepa tu id interno puede anotarse como tu cliente | Baja | Aceptado: la app no enseña ese id y no obtiene datos tuyos |

## Límites conocidos

- El freno del acceso cuenta en cada servidor de Vercel por separado: con varios a la vez deja pasar algo más.
- Tras cerrar sesión, una credencial ya robada sirve hasta 15 minutos.
- No se probó contra Neon ni Vercel reales, ni en Safari. En producción sí se comprobó que `/api/queues/rest` no se alcanza
  desde internet (404).

## Al repetirla

Después de sumar una tabla, una ruta sin sesión o algo compartido entre personas. Las reglas de la base se prueban en
`e2e-live/rls.spec.ts`; los topes, en `e2e-live/topes.spec.ts`.
