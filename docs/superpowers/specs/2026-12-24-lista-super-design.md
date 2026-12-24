# Lista del súper con precios — diseño

Fecha: 24 dic 2026. Etapas 1 y 2 de lo que pidió la persona; las etapas 3 (leer
tickets con foto) y 4 (asistente) tendrán su propio diseño.

## Para qué

Saber qué comprar para el menú de la semana, dónde sale más barato y si vale la
pena una segunda parada. Economizar sin bajar la calidad.

## Lo que decidió la persona

- Compra para una persona, una vez por semana.
- Tiendas: Walmart, Bodega Aurrerá, Soriana, Chedraui, Sam's y su mercado.
- Máximo dos paradas; la segunda solo si ahorra 100 pesos o más.
- Tomará foto de sus tickets; de ahí saldrán los precios de Sam's.
- Calidad-precio: no gana lo más barato a secas.

## De dónde salen los precios

- **PROFECO, Quién es Quién en los Precios** (datos abiertos, CC BY 4.0: crédito
  visible). Consulta pública por ciudad, sin clave, 60 por minuto. Comprobado el
  24 dic 2026: precios de 2 a 8 días.
- Cubre 38 ciudades. Fuera de ellas se **estima** con la misma cadena en otras: en
  diez ciudades (datos de julio 2026) la diferencia típica fue de 0 % en Walmart y
  Aurrerá y cerca de 2 % en Soriana y Chedraui; en nueve de cada diez casos quedó
  dentro de 8–18 % en empacados y de 14–24 % en frescos. La pantalla lo dice.
- **Sam's no aparece** en esa fuente. Solo con precios anotados por la persona.
- **No se recorren los sitios de las tiendas**: piden a los robots no usar su buscador.
- Lo que la persona anota manda sobre lo estimado durante 60 días.
- **Mercado** es solo mercado público. La Central de Abasto vende casi al mayoreo (21 %
  menos por lo mismo) y no se parece al mercado de una ciudad chica.

## Cómo funciona

1. `needs.ts` suma siete menús (con los cambios guardados en el teléfono) y pasa de
   lo cocido a lo que se compra con `goods.ts` (rinde, hueso, cáscara).
2. `profeco.ts` reconoce cada renglón: descarta imitaciones, atún con soya, yogur con
   azúcar y cortes que no son. Eso es el «calidad» de calidad-precio.
3. `basket.ts` arma la compra en cada tienda y en cada combinación permitida.
   Cuenta lo que se paga en caja: paquetes enteros, granel exacto. La tienda base cubre
   casi toda la lista; otra parada entra si ahorra lo pedido, contando solo lo que tiene
   precio en las dos.
4. Entre paquetes gana el que en total cuesta menos, aunque traiga más. Como «compra que
   rinde» solo se sugiere lo que dura dos semanas o más sin echarse a perder.

5. `lib/nutriplan/menu.ts` arma la semana con una canasta corta: sin eso la lista pedía 56
   productos para una persona.

## Lo que se consideró

- **Solo una foto de precios en el repositorio**: rápida y sin depender de nadie, pero
  envejece. Se usa de respaldo.
- **Solo consultas en vivo**: al día, pero PROFECO puede cerrar o frenar.
- **Elegida: respaldo guardado más consulta en vivo** con dos días de memoria.

## Fuera de alcance

Comprar en línea, ofertas y cupones, promociones de membresía, y contar el gasto de
transporte.
