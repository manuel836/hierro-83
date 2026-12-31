import { describe, expect, test } from 'vitest';
import { passwordProblem } from '../lib/auth/password';

const problem = (password: string, email = 'ana.lopez@x.mx') => passwordProblem(password, email);

describe('reglas de la contraseña', () => {
  test('de 8 a 128 caracteres, sin exigir símbolos ni mayúsculas', () => {
    expect(problem('abcxyzq')).toBe('Usa al menos 8 caracteres.');
    expect(problem('abcxyzqr')).toBeNull();
    expect(problem('ab'.repeat(64))).toBeNull();
    expect(problem(`${'ab'.repeat(64)}c`)).toBe('Usa 128 caracteres como máximo.');
    expect(problem('  con espacios  ')).toBeNull();
  });

  test.each(['password', 'PassWord', 'contraseña', '12345678', '1234567890', 'qwerty123', 'iloveyou', 'Hierro83', 'hierro 83', 'mexico123'])(
    '«%s» es de las más usadas',
    (password) => expect(problem(password)).toContain('más usadas'),
  );

  test('un solo carácter repetido no sirve', () => {
    expect(problem('zzzzzzzz')).toContain('un solo carácter');
    expect(problem('ZzZzZzZz')).toContain('un solo carácter');
  });

  test('ni el correo ni lo que va antes de la @', () => {
    expect(problem('ANA.LOPEZ@x.mx', ' ana.lopez@x.mx')).toContain('correo');
    expect(problem('Ana.Lopez')).toContain('correo');
    expect(problem('ana.lopez-83')).toBeNull();
  });
});
