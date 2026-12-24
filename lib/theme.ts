/** Tema elegido en Ajustes; sin elección, manda el teléfono. */
export type Theme = 'system' | 'light' | 'dark';

export const THEME_KEY = 'h83-theme';
const PROGRAM_KEY = 'h83-program';

/**
 * Corre antes de pintar: pone el tema, para no parpadear en blanco, y si la
 * última vez había programa, para apartar el lugar de su tarjeta. Va como
 * texto en el <head>: no puede importar nada.
 */
export const BOOT_SCRIPT = `try{var s=localStorage,d=document.documentElement.dataset,t=s.getItem('${THEME_KEY}');if(t==='light'||t==='dark')d.theme=t;if(s.getItem('${PROGRAM_KEY}'))d.program=''}catch(e){}`;

/** Lo que se aparta la próxima vez que abra Entreno. */
export function rememberProgram(active: boolean): void {
  try {
    if (active) localStorage.setItem(PROGRAM_KEY, '1');
    else localStorage.removeItem(PROGRAM_KEY);
  } catch {
    // Sin almacenamiento, la pantalla solo se acomoda al llegar la respuesta.
  }
}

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
