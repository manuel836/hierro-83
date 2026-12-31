# La foto reconoce tu platillo del plan, y modo con báscula (31 dic 2026)

Pedido: bajar el error de la foto todo lo posible. Ya se midió que ningún modelo baja del 20 %
(`2026-12-31-foto-precision-design.md`). Lo que sí baja el error es saber los gramos: porque son los del plan o porque se pesó.

## 1. «¿Es tu comida del plan?»

Al leer una foto, la app compara lo que vio con las comidas de ese día que faltan por registrar. Si se parece, pregunta. «Sí»
anota la comida del menú con sus gramos, igual que «Registrar» en el menú: queda registrada en las dos pantallas.

**Lo decide la app, no la IA** (`lib/nutriplan/planned.ts`): misma proteína y misma guarnición o, si solo lleva una de
las dos, además la mitad de lo que se ve. No pregunta si sobra más de la cuarta parte de las calorías, si el plato es mucho
mayor o menor que el del menú, o si viene preparado de otra forma (frito, empanizado, con mole, dulce). El aceite no cuenta.

Medido con 15 platos pesados de Nutrition5k, cada uno con su comida en un plan inventado y con otra muy parecida:

| | Reconoce la suya | Confunde la parecida | Error de calorías de en medio |
| --- | --- | --- | --- |
| Diciéndole el plan a la IA (16 platos) | 11 de 16 | 0 de 16 | sube de 10 a unos 20 % |
| Comparando la app (tres lecturas de cada uno) | 30 de 45 | 0 de 45 | igual: no se toca la foto |

Con 60 días de menús reales propuso una comida que no era en 4 de 960. Por eso pregunta y nunca anota sola. Los platos son
pocos y de otro país: no prometer un porcentaje.

**Para no anotar doble** (`today.ts`): lee el diario antes de ofrecer, antes de mandar y si algo falla. No ofrece una comida que
ya tiene algo anotado; si la respuesta se perdió pero llegó, la da por registrada; y si no puede comprobarlo, lo dice.

El plan no se manda a Google: el aviso deja de decirlo, sin volver a pedir permiso, porque se manda menos.

## 2. «Voy a pesarlo»

En la revisión de una foto, un botón deja los alimentos y vacía las cantidades, en gramos. La persona pesa y escribe.
Ya no se enseña «lo real suele andar entre…», porque eso habla del cálculo por foto.

Sin migración.
