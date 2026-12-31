import { describe, expect, test } from 'vitest';
import { Attempts, giveBack, mayTry } from '../lib/auth/attempts';
import { fromOtherSite } from '../lib/auth/origin';

const from = (ip: string) => new Request('http://x/', { headers: { 'x-real-ip': ip } });

describe('freno del acceso', () => {
  test('corta al pasar del tope y se renueva a los 10 minutos', () => {
    const attempts = new Attempts(2);
    expect([0, 1, 2].map((ms) => attempts.take('a', ms))).toEqual([true, true, false]);
    expect(attempts.take('b', 3)).toBe(true);
    expect(attempts.take('a', 599_999)).toBe(false);
    expect(attempts.take('a', 600_000)).toBe(true);
  });

  test('con miles de llaves no crece sin fin, y la que insiste sigue cortada', () => {
    const attempts = new Attempts(1);
    for (let i = 0; i < 20_000; i++) attempts.take(`k${i}`, i);
    expect((attempts as unknown as { seen: Map<string, unknown> }).seen.size).toBeLessThanOrEqual(5000);
    expect(attempts.take('k19999', 20_000)).toBe(false);
  });

  test('quien insiste con un correo ajeno se bloquea a sí mismo, no a su dueña', () => {
    const sent = Array.from({ length: 40 }, (_, i) => mayTry(from('10.0.0.1'), 'send', i % 2 ? 'Ana@x.mx' : 'ana@x.mx '));
    expect(sent.lastIndexOf(true)).toBe(4);
    expect(mayTry(from('10.0.0.2'), 'send', 'ana@x.mx')).toBe(true);
    expect(mayTry(from('10.0.0.2'), 'verify', 'ana@x.mx')).toBe(true);
  });

  test('desde muchas conexiones, un correo tampoco recibe códigos sin fin', () => {
    const sent = Array.from({ length: 50 }, (_, i) => mayTry(from(`10.2.0.${i}`), 'send', 'eva@x.mx'));
    expect(sent.lastIndexOf(true)).toBe(39);
  });

  test('una conexión no prueba correos sin parar, y otra sigue entrando', () => {
    const tries = Array.from({ length: 31 }, (_, i) => mayTry(from('10.1.1.1'), 'send', `p${i}@x.mx`));
    expect(tries.lastIndexOf(true)).toBe(29);
    expect(mayTry(from('10.1.1.2'), 'send', 'otra@x.mx')).toBe(true);
  });

  test('sin dirección, como en local, solo cuenta el correo', () => {
    const tries = Array.from({ length: 40 }, (_, i) => mayTry(new Request('http://x/'), 'verify', `l${i}@x.mx`));
    expect(tries).not.toContain(false);
  });

  test('entrar: 10 por conexión y correo, 100 por correo', () => {
    const same = Array.from({ length: 11 }, () => mayTry(from('10.3.0.1'), 'enter', 'a@e.mx'));
    expect(same.lastIndexOf(true)).toBe(9);
    const many = Array.from({ length: 101 }, (_, i) => mayTry(from(`10.4.0.${i}`), 'enter', 'b@e.mx'));
    expect(many.lastIndexOf(true)).toBe(99);
  });

  test('lo devuelto no cuenta contra el correo, pero sí contra la conexión', () => {
    const tries = Array.from({ length: 31 }, () => {
      const ok = mayTry(from('10.5.0.1'), 'enter', 'c@e.mx');
      giveBack(from('10.5.0.1'), 'enter', ' C@e.mx ');
      return ok;
    });
    expect(tries.lastIndexOf(true)).toBe(29);
  });

  test('devolver no baja de 0 ni crea llaves', () => {
    const attempts = new Attempts(1);
    attempts.giveBack('nadie', 0);
    expect((attempts as unknown as { seen: Map<string, unknown> }).seen.size).toBe(0);
    attempts.take('a', 0);
    attempts.giveBack('a', 1);
    attempts.giveBack('a', 2);
    expect([attempts.take('a', 3), attempts.take('a', 4)]).toEqual([true, false]);
  });
});

describe('peticiones desde otro sitio', () => {
  const asks = (headers: Record<string, string>) =>
    fromOtherSite(new Request('https://hierro.app/api/auth/sign-out', { method: 'POST', headers }));

  test('las de la app pasan; las de otra página, no', () => {
    expect(asks({ 'sec-fetch-site': 'same-origin' })).toBe(false);
    expect(asks({ 'sec-fetch-site': 'none' })).toBe(false);
    expect(asks({ 'sec-fetch-site': 'cross-site' })).toBe(true);
    expect(asks({ 'sec-fetch-site': 'same-site' })).toBe(true);
  });

  test('sin ese encabezado, decide el origen', () => {
    expect(asks({ origin: 'https://hierro.app', host: 'hierro.app' })).toBe(false);
    expect(asks({ origin: 'https://malo.app', host: 'hierro.app' })).toBe(true);
    expect(asks({ origin: 'null', host: 'hierro.app' })).toBe(true);
    expect(asks({})).toBe(false);
  });
});
