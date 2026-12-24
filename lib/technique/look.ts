/**
 * Aspecto del video que se devuelve. El trabajador no ve la página: aquí se leen
 * los tokens y las fuentes para mandárselos.
 */
export interface Look {
  bg: string;
  text: string;
  muted: string;
  accent: string;
  success: string;
  warning: string;
}

export interface FontFile {
  /** `display` para títulos y cifras, `body` para lo demás. */
  role: 'display' | 'body';
  url: string;
}

const TOKENS: Record<keyof Look, string> = {
  bg: '--color-bg',
  text: '--color-text',
  muted: '--color-text-muted',
  accent: '--color-accent',
  success: '--color-success',
  warning: '--color-warning',
};

function* rules(): Generator<CSSRule> {
  for (const sheet of document.styleSheets) {
    try {
      yield* sheet.cssRules;
    } catch {
      // Hoja de otro origen: no se puede leer.
    }
  }
}

/** Siempre los del tema oscuro: las letras van sobre paneles oscuros. */
export function readLook(): Look {
  const page = getComputedStyle(document.documentElement);
  let dark: CSSStyleDeclaration | null = null;
  for (const rule of rules()) {
    if (rule instanceof CSSStyleRule && /^:root\[data-theme=["']?dark["']?\]$/.test(rule.selectorText)) {
      dark = rule.style;
    }
  }
  const entries = Object.entries(TOKENS).map(([key, token]) => [
    key,
    (dark?.getPropertyValue(token) || page.getPropertyValue(token)).trim(),
  ]);
  return Object.fromEntries(entries) as Look;
}

/** Archivos de las dos fuentes de la app, solo el juego latino. */
export function readFonts(): FontFile[] {
  const page = getComputedStyle(document.documentElement);
  const first = (token: string) =>
    page.getPropertyValue(token).split(',')[0].replaceAll(/["']/g, '').trim();
  const wanted = { display: first('--font-archivo'), body: first('--font-inter') };
  const found: FontFile[] = [];
  for (const rule of rules()) {
    if (!(rule instanceof CSSFontFaceRule)) continue;
    const family = rule.style.getPropertyValue('font-family').replaceAll(/["']/g, '').trim();
    const range = rule.style.getPropertyValue('unicode-range');
    const src = /url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue('src'))?.[1];
    if (!src || !/U\+0{0,4}-0{0,2}FF/i.test(range)) continue;
    for (const role of ['display', 'body'] as const) {
      if (family === wanted[role] && !found.some((f) => f.role === role)) {
        found.push({ role, url: new URL(src, rule.parentStyleSheet?.href ?? location.href).href });
      }
    }
  }
  return found;
}
