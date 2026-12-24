/** Tema elegido en Ajustes; sin elección, manda el teléfono. */
export type Theme = 'system' | 'light' | 'dark';

export const THEME_KEY = 'h83-theme';

/**
 * Corre antes de pintar, para no parpadear en blanco. Va como texto en
 * el <head>: no puede importar nada.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (theme === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Sin almacenamiento, el tema dura lo que la pestaña.
  }
}
