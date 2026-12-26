# Más IA: foto de la comida, precios con una foto y fotos en el súper

Fecha: 26 dic 2026. Pedido: «integrar más y mejor la inteligencia artificial, todo con el fin de mejorar las
interacciones», reconocer una comida con una foto, tener precios al día en la lista del súper y ver una foto de
referencia de cada producto. Sigue lo decidido en el [diseño de la IA](2026-12-24-ia-design.md) y en el
[cambio a Google](2026-12-26-ia-google-design.md): el modelo entiende; las cuentas salen de la app.

## 1. Foto de la comida

Una foto → qué alimentos se ven y cuánto pesa cada uno → la persona revisa y guarda. Las calorías salen de la
biblioteca, no del modelo: en un estudio (DietAI24, 2025) eso bajó el error 63 %.

**Medido** con platos pesados de Nutrition5k (Google, CC BY 4.0), 26 dic 2026:

| | 3.8 Flash | 3.5 Flash-Lite |
| --- | --- | --- |
| Error de calorías, el de en medio (40 platos que no se usaron para afinar) | 19 %, dos veces | 32 % |
| 8 de cada 10 platos fallan menos de | 42 y 47 % | 64 % |
| Proteína, el error de en medio | 5 g | 5 g |
| Alimentos que no encontró en la biblioteca | 2 y 7 de 127 | 0 de 104 |
| Tiempo | 4 s | 1 s |

- Se usa el modelo caro: cuesta un centavo y medio de dólar por foto. Cuenta en el tope de las comidas (30 al día).
- **Lo real suele quedar entre 0.65 y 1.55 veces lo calculado** (7 de cada 10 de 70 platos). La pantalla lo dice.
- Calcula de más los platos chicos y de menos los grandes, como dicen los estudios. Se probó corregirlo con una
  fórmula: mejoraba los platos con que se ajustó y empeoraba los nuevos (de 19 a 46 %). No se corrige.
- Pedirle primero las medidas de cada alimento, darle pesos de referencia o saber cuánto pesó el plato completo no
  mejoró lo bastante. No se piden: serían pasos de más.
- Esos platos son de una cafetería de Estados Unidos. Con cuatro platillos mexicanos (imágenes hechas con IA: tacos
  al pastor, chilaquiles, milanesa y caldo) reconoció todo; ahí no hay peso real con que comparar.
- Lo que no se ve (aceite, azúcar de una bebida) es lo que más falla: hay un campo para agregarlo escrito.

- Una comida puede ser de varias fotos (el plato y la bebida): se suman en la misma revisión.
- Si Google falla, la foto la ve Cloudflare. Sin medir: su cupo gratuito estaba agotado ese día.

La misma cámara sirve para todo: si la foto es una etiqueta o un ticket, la app lo dice y ofrece llevarla ahí.

## 2. Precios con una foto

PROFECO ya se consulta solo: lo más viejo de la lista es de esta semana. Lo que falta son 30 de 102 productos que
PROFECO no vigila (quinoa, tofu, camote, salmón…) y los precios de la tienda de cada quien.

- **No se usa el buscador de Google con IA.** Sus condiciones prohíben guardar, recopilar o usar para otra cosa lo
  que encuentra; solo se puede enseñar tal cual a quien preguntó. Una lista que hace cuentas no cabe ahí. Tampoco se
  leen las páginas de las tiendas con un programa: no lo permiten.
- **Sí se lee cualquier foto de la persona con precios**: ticket, etiqueta del anaquel, folleto o captura de la app
  de su tienda. Es la lectura de tickets que ya existía, con la instrucción ampliada:
  74 de 74 productos con su precio en 9 fotos inventadas, con precios tachados, «2 x $45» y precio por 100 gramos.
- A lo que no tiene precio se le pone un enlace para buscarlo; la persona lo anota o manda la captura.
- La lista dice de qué días son los precios.

## 3. Foto de referencia de cada producto

102 imágenes de 320 px en `public/super/<id>.webp`, medio mega en total. Las hizo la IA de Google
(`gemini-2.5-flash-image`) en cuadrículas de nueve: unos 55 centavos de dólar. Se revisaron una por una y se
rehicieron 17. No hay marcas ni letreros, y la pantalla dice que son de referencia.

- Fotos reales: las de Open Food Facts y Wikimedia piden crédito por foto y no cubren verdura, carne ni granel.
- La foto es también la casilla del carrito: se toca y queda marcada. Así caben en 320 px.

## 4. Decirle a la app en vez de buscar

- Hoy tiene una entrada para preguntar, contar o mandar una foto.
- En Dudas, «me comí tres tacos» ya no se contesta como duda: ofrece anotarlo. Lo de precios lleva a la lista.
  El filtro acertó 88 de 88 mensajes, cuatro veces seguidas.
- Una duda que sigue a algo delicado («¿entonces sigo con la sentadilla pesada?», tras «me duele la rodilla») se le
  escapó al filtro una de cada pocas veces. Se le aclaró, y a quien redacta se le advierte, sin decirle qué contó.
- Una foto o un texto pasan de una pantalla a otra en memoria (`lib/ai/handoff.ts`), nunca en la dirección.

## Privacidad

El aviso ahora menciona la foto de la comida, así que se pide permiso otra vez (`AI_NOTICE`, `NOTICE_SINCE`). La foto
se vuelve a dibujar antes de mandarla: pierde la ubicación y los demás datos ocultos. La app no la guarda.
