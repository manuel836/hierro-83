/**
 * Reglas de la contraseña, para la pantalla y el servidor. Sin exigir símbolos ni
 * mayúsculas: NIST SP 800-63B lo desaconseja.
 */
const MIN = 8;
const MAX = 128;

/** Las más usadas de 8 caracteres o más, en minúsculas. */
const COMMON = new Set([
  'password', 'password1', 'password123', 'contraseña', 'contrasena', 'contraseña1',
  'contraseña123', '12345678', '123456789', '1234567890', '87654321', '987654321',
  '123123123', '11111111', '00000000', '12341234', 'qwertyui', 'qwertyuiop', 'qwerty123',
  '1q2w3e4r', '1qaz2wsx', 'asdfghjk', 'abc12345', 'abcd1234', 'abcdefgh', 'iloveyou',
  'sunshine', 'princess', 'football', 'baseball', 'superman', 'trustno1', 'tequiero',
  'america1', 'mexico123', 'hierro83', 'hierro 83',
]);

/** Qué le falta a la contraseña, dicho para la persona; `null` si sirve. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < MIN) return `Usa al menos ${MIN} caracteres.`;
  if (password.length > MAX) return `Usa ${MAX} caracteres como máximo.`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'Esa contraseña es de las más usadas. Elige otra.';
  if (new Set(lower).size === 1) return 'No repitas un solo carácter. Elige otra.';
  const mail = email.trim().toLowerCase();
  if (lower === mail || lower === mail.split('@')[0]) {
    return 'No uses tu correo como contraseña.';
  }
  return null;
}
