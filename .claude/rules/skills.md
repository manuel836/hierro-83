# Qué skill usar y quién manda

Hay más de 500 skills cargadas y muchas se pisan. Este mapa decide cuál toca. El listado automático recorta u oculta las que casi no se usan: invócalas por su nombre aunque no las veas.

## Quién manda

1. La persona.
2. `PRODUCT.md` (qué hace la app), `DESIGN.md` (cómo se ve), `docs/evidencia-rutinas.md` (entrenamiento) y `docs/evidencia-nutricion.md` (nutrición).
3. `cerebro.md` y `orquesta.md`.
4. Las skills de `.claude/skills/`; dentro de cada una, el apartado «En Hierro 83» manda sobre el resto.
5. Las de plugins (`superpowers:`, `ecc:`, `vercel:`, `design:`…).

Si una skill contradice algo de más arriba, sigue lo de arriba. No cambies esos documentos para darle la razón.

## Una por tarea

| Tarea | Usa | Para eso no uses |
| --- | --- | --- |
| Idea o función nueva | `superpowers:brainstorming` y luego `superpowers:writing-plans` | `ecc:plan*`, `ecc:feature-dev`, `ecc:orch-*`, `replica-*` |
| Algo falla | `superpowers:systematic-debugging` | `engineering:debug`, `ecc:orch-fix-defect` |
| Lógica y cuentas | `superpowers:test-driven-development` (cuándo) y `javascript-testing-expert` (cómo) | `ecc:tdd-workflow`, `engineering:testing-strategy` |
| Cómo se ve o se usa una pantalla | En este orden: `critica-ux`, `mobile-native`, `break-ui`, `web-design-guidelines` | `design:design-critique`, `ecc:frontend-design-direction`, `ecc:design-system`, `ecc:taste*`, `ecc:motion-*`, `ecc:liquid-glass-design`, `animatedwebs:*` |
| Algo brinca al cargar o al tocar | `fix-layout-shift` | |
| Textos de un flujo completo | `design:ux-copy`, en español de México | |
| Gráficas | `dataviz`, con los colores de `DESIGN.md` | `ecc:dashboard-builder` |
| Base de datos | `ecc:postgres-patterns` y `ecc:database-migrations`; lo propio de Neon, en su documentación con el conector | `vercel:vercel-storage`, todo lo de Supabase |
| Rendimiento de React | `vercel:react-best-practices` | `ecc:react-performance` |
| Seguridad | `security-review` y el agente `revisor` | |
| Antes de decir «listo» | `superpowers:verification-before-completion` y el agente `verificador` | `ecc:verification-loop` |

Un cambio chico y claro usa solo la que le toca, no el recorrido completo.

Si el filtro GateGuard frena un comando, da los datos que pide y reenvíalo idéntico; no lo apagues.

## Para sumar otra

Solo si cubre algo que falta en la tabla y encuentra un defecto real al probarla aquí. Léela completa antes. Sin instaladores remotos, programas compilados, ganchos ni servicios con cuenta. Cópiala a `.claude/skills/<nombre>/` con su LICENSE, `metadata` (origen con commit, autor, cambios) y su «En Hierro 83»; valida con `claude plugin validate .claude/skills` y agrégala a la tabla.

Ya descartadas (2026-12-24): Impeccable completo (instala un programa y ganchos), taste-skill y ui-ux-pro-max (páginas de venta), hypertrophy-training (contradice la evidencia del proyecto), next-bundle-optimizer (la app ya es ligera), las de Neon y Supabase (la documentación en vivo es mejor), mattpocock y addyosmani (repiten superpowers).
