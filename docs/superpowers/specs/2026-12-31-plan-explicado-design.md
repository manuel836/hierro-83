# El plan explicado en corto (31 dic 2026)

Pedido: que la IA apoye en el plan de comida. La app ya escribe sus razones con estudios (unas diez secciones) y cada semana
revisa si algo no cuadra con el peso y el diario. Faltaba decirlo en menos de un minuto.

En «Tu plan», «Explícamelo en corto» da tres párrafos: qué busca, por qué esas cantidades y en qué fijarse. Los títulos son de la
app. El modelo recibe una lista corta de datos del plan que la app escribe para eso (`planBrief` en `lib/ai/explain.ts`), no los textos de
`reasons.ts`: aquellos hablan del riñón, de lo que pesa la persona, de alergias, o se equivocan en un descanso de la dieta.

- **No inventa cantidades**: cada cifra se compara con su unidad; lo que gasta no puede salir como su meta, el ritmo va por semana y en
  la dirección correcta, y no pasan cantidades con letra. La frase que falle se quita. Si falta una parte o se cortó, no se enseña nada.
- **No se manda** nada de su cuerpo, edad, salud ni alergias.
- **Por porciones**: ni calorías ni gramos.
- **No juzga el plan**: eso son cuentas, y las hace la revisión de la semana.

Medido con 17 planes, todos completos y sin cantidades ajenas (bajar, mantener con DASH a los 68, subir, recomposición, porciones, cetogénica, solo proteína, descanso de la
dieta y mínimo de calorías, entre otros), con 3.8 Flash y solo con Google: unas 100 palabras en 3 segundos. Flash-Lite decía cosas vagas («de forma
segura») y no se usa; Cloudflare no se midió. Cuenta en el tope de las dudas. Sin migración ni permiso nuevo: la meta y el plan ya se
mandaban en las dudas, y el aviso lo aclara.
