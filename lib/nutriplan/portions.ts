/** Lo que el teléfono recuerda de quien come por porciones: si su plan no carga, no ve calorías. */
const KEY = 'h83-porciones';

export function isPortions(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberPortions(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // Modo privado: se pregunta cada vez.
  }
}
