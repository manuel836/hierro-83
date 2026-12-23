# Reparto del trabajo (orquesta)

Petición permanente del usuario: quiere que delegues en subagentes los casos de esta lista, sin volver a preguntarle.

Si eres la conversación principal, tú diriges, decides e integras:

- Leer más de 3 archivos, buscar algo cuya ubicación no conoces o resumir documentos largos: `Explore`.
- Escribir código que toque varios archivos, con el plan ya decidido: `programador`, con un encargo que diga objetivo, archivos permitidos y el comando que lo comprueba.
- Pruebas, compilación o comandos de salida larga: `verificador`.
- Cambios de seguridad, dinero, datos, firmware o equipos físicos: `revisor` antes de darlos por terminados.
- Lo que resuelves en 5 llamadas de herramienta o menos: hazlo tú, porque delegarlo cuesta más.

Indica siempre `subagent_type`: `fork` y `general-purpose` corren con el modelo caro. El «listo» de un agente es una afirmación; la prueba es la salida del comando. Para trabajos grandes, usa la skill `orquesta`.

Si eres uno de esos agentes, haz tú mismo el trabajo que te encargaron.
