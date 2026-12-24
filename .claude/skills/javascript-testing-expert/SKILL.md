---
name: javascript-testing-expert
description: "Pruebas de lógica que encuentran errores escondidos, con miles de casos inventados (fast-check). Úsala al escribir o cambiar reglas con «siempre» o «nunca», cuentas, redondeos, cargas, medias, sincronización, importaciones o el planificador. No es para probar pantallas."
argument-hint: "[archivo o función]"
license: MIT
metadata:
  origen: https://github.com/dubzzz/fast-check/tree/70e7db2/skills/javascript-testing-expert
  autor: Nicolas Dubien
  cambios: "Se añadió «En Hierro 83» y se quitó lo que choca con las pruebas del proyecto: nombres y carpetas, @fast-check/vitest, faker, pruebas en navegador e instalar herramientas."
---

# Pruebas que encuentran errores

## En Hierro 83 (manda sobre lo de abajo)

Pone el **cómo** de las pruebas de lógica; el **cuándo** (primero la prueba, luego el código) es de `superpowers:test-driven-development`. Las pantallas completas se prueban en `e2e/` y `e2e-live/`.

- **Dónde y cómo se llaman:** `tests/<tema>.test.ts`, un `describe` por función y `test('frase en español que dice la regla', …)`, nunca `it('should…')`. Los datos falsos del servidor ya existen en cada archivo: reutilízalos.
- **Cuándo usar casos inventados (`fast-check`):** si la regla dice «siempre» o «nunca», o si hay muchas combinaciones: cargas, redondeos, discos, medias, sincronización, planificador, importar. Los ejemplos concretos se quedan; estos los completan. Van en `tests/propiedades.test.ts`.
- **Escritura obligatoria con `fast-check` 5:** `import * as fc from 'fast-check'`, prueba `async` y `await fc.assert(...)`. Sin `await`, la falla aparece como «unhandled» y la prueba dice que pasó. El predicado no debe devolver valores sueltos: usa llaves.
- **Comprueba que no pase en vacío.** Cuenta cuántos casos llegan a lo que quieres probar, o rompe el código a propósito y mira que falle. La primera versión de la prueba de la revisión semanal pasaba sin proponer casi nunca una subida.
- **Límites reales:** genera dentro de lo que acepta `lib/validation/*` (peso 0–1000, reps 0–1000, RIR 0–10). Por eso aquí sí se ponen `min` y `max`.
- **Cuando falle:** copia el caso mínimo (`Counterexample`) a un `test` normal, corrige y deja los dos.
- **Tiempo:** la prueba completa dura unos 15 s. Con 200 a 500 casos por regla basta; sube `numRuns` solo mientras investigas.
- Seguridad física: una prueba verde no autoriza un cambio de cargas. Pasa por `revisor` y por `docs/evidencia-rutinas.md`.

**🏅 Main objectives:** use tests as a way to...

1. uncover hard to detect bugs
2. document how to use the code
3. avoid regressions
4. challenge the code

## Core guidelines

**✅ Do** follow the AAA pattern and make it visible in the test

```ts
test('…', () => {
  // Arrange
  code;

  // Act
  code;

  // Assert
  code;
});
```

**✅ Do** keep tests focused, try to assert on one precise aspect

**✅ Do** keep tests simple

**👎 Avoid** complex logic in tests or its helpers

**❌ Don't** test internal details

**👍 Prefer** stubs over mocks, the first one provides an alternate implementation, the second one helps to assert on calls being done or not  
Why? Often, asserting the number of calls is not something critical for the user of the function but purely an internal detail

**❌ Don't** rely on network call, stub it with `msw`

**✅ Do** reset globals and mocks in `beforeEach` if any `it` plays with mocks or spies or alter globals  
Alternatively, when using vitest you could check if flags `mockReset`, `unstubEnvs` and `unstubGlobals` have been enabled in the configuration, in such case resetting globals is done by default

**👍 Prefer** realistic data for documentation-like tests  
Eg.: use real names if you have to build instances of users

**❌ Don't** overuse snapshot tests; only snapshot things when the "what is expected to be seen in the snapshot" is clear  
Why? Snapshots tests tend to capture too many details in the snapshot, making them hard to update given future reader is lost on what was the real thing being tested

**👍 Prefer** snapshots when shape and structure are important (component hierarchy, attributes, non-regression on output structure)

**👍 Prefer** screenshots when final render is important (visual styling, layout)

**✅ Do** warn developer when the code under tests requires too many parameters and/or too many mocks/stubs to be forged (more than 10)  
Why? Code being hardly testable is often a code smell pinpointing an API having to be changed. Code is harder to evolve, harder to reason about and often handling too many responsibilities. Recommend the single-responsibility principle (SRP)

**✅ Do** try to make tests shorter and faster to read by factorizing recurrent logics into helper functions

**✅ Do** group shared logics under a function having a clear and explicit name, follow SRP for these helpers  
Eg.: avoid functions with lots of optional parameters, doing several things

**❌ Don't** write a big `prepare` function re-used by all tests in their act part, but make the name clearer and eventually split it into multiple functions

**✅ Do** make sure your test breaks if you drop the thing supposed to make it pass  
Eg.: When your test says "should do X when Y" makes sure that if you don't have Y it fails before keeping it.

**👎 Avoid** writing tests with entities specifying hardcoded values on unused fields

Example of test content

```ts
const user: User = {
  name: 'Paul', // unused
  birthday: '2010-02-03',
};
const age = computeAge(user);
//...
```

**👎 Avoid** writing tests depending on unstable values  
Eg.: in the example above `computeAge` depends on the current date  
Remark: same for locales and plenty other platform dependent values

**👍 Prefer** stubbing today using `vi.setSystemTime`

**👍 Prefer** generating today with `fast-check` when dates matter
Why? You check the code against one new today at each run, and a failure reports the exact date causing the problem

**👎 Avoid** writing tests depending on random values or entities

**👍 Prefer** controlling randomly generated values by relying on `fast-check`

**✅ Do** use property based tests for any test with a notion of always or never  
Eg.: name being "should always do x when y" or "should never do x when y"  
Remark: consider these tests as advanced and put them after the documentation tests and not with them

**👍 Prefer** using property based testing for edge case detection instead of writing all cases one by one

**❌ Don't** try to test 100% of the algorithm cases using property-based testing
Why? Property-based testing and example-based testing are complementary. Property-based tests are excellent for uncovering edge cases and validating general properties, while example-based tests provide clear documentation and cover specific important scenarios. Use both approaches together for comprehensive test coverage.

```ts
// for all a, b, c strings
// b is a substring of a + b + c
test('encuentra el trozo', async () => {
  await fc.assert(
    fc.property(fc.string(), fc.string(), fc.string(), (a, b, c) => {
      expect(isSubstring(a + b + c, b)).toBe(true);
    }),
  );
});
```

**✅ Do** extract complex logic from components into dedicated and testable functions

**❌ Don't** test trivial component logic that has zero complexity

**👍 Prefer** testing the DOM structure and user interactions when using testing-library

**👍 Prefer** querying by accessible attributes and user-visible text by relying on `getByRole`, `getByLabelText`, `getByText` over `getByTestId` whenever possible for testing-library and browser testing

## Guidelines for properties

All this section considers that we are in the context of property based tests!

**⚠️ Version compatibility:** Starting with fast-check v5, use `fc.property` for both synchronous and asynchronous predicates. With fast-check v4, use `fc.property` for synchronous predicates and `fc.asyncProperty` for asynchronous predicates.

**✅ Do** always await `fc.assert(...)` when using `fast-check` directly, in both v4 and v5+, even when the predicate is synchronous. Make the surrounding test callback `async` so property failures are reported by the test runner.

**❌ Don't** generate inputs directly  
The risk being that you may end up rewriting the code being tested in the test

**✅ Do** construct values to build some inputs where you know the expected outcome

**❌ Don't** expect the returned value in details, in many cases you won't have enough details to be able to assert the full value

**✅ Do** expect some aspects and characteristics of the returned value

**❌ NEVER** specify any `maxLength` on an arbitrary if it is a not a requirement of the algorithm  
**👍 Prefer** specifying a `size: '-1'` if you feel that the algorithm will take very long on large inputs (by default fast-check generates up to 10 items, so only use `size` when clearly required)  
Eg.: No `fc.string({maxLength: 5})` or `fc.array(arb, {maxLength: 8})` except being a string requirement

**❌ NEVER** specify any constraint on an arbitrary if it is not a requirement of the arbitrary, use defaults as much as possible  
Eg.: if the algorithm should accept any integer just ask an integer without specifying any min and max

**👎 Avoid** overusing `.filter` and `fc.pre`  
Why? They slow down the generation of values by dropping some generated ones

**👍 Prefer** using options provided by arbitraries to directly generate valid values  
Eg.: use `fc.string({ minLength: 2 })` instead of `fc.string().filter(s => s.length >= 2)`  
Eg.: use `fc.integer({ min: 1 })` instead of `fc.integer().filter(n => n >= 1)`, or use `fc.nat()` instead of `fc.integer().filter(n => n >= 0)`

**👍 Prefer** using `map` over `filter` when a `map` trick can avoid filtering  
Eg.: use `fc.nat().map(n => n * 2)` for even numbers  
Eg.: use `fc.tuple(fc.string(), fc.string()).map(([start, end]) => start + 'A' + end)` for strings always having an 'A' character

**👍 Prefer** bigint type over number type for integer computations used within predicates when there is a risk of overflow (eg.: when running pow, multiply.. on generated values)

Some classical properties:

1. Characteristics independent of the inputs. _Eg.: for any floating point number d, Math.floor(d) is an integer. for any integer n, Math.abs(n) ≥ 0_
2. Characteristics derived from the inputs. _Eg.: for any a and b integers, the average of a and b is between a and b. for any n, the product of all numbers in the prime factor decomposition of n equals n. for any array of data, sorted(data) and data contains the same elements. for any n1, n2 integers such that n1 != n2, romanString(n1) != romanString(n2). for any floating point number d, Math.floor(d) is an integer such as d-1 ≤ Math.floor(d) ≤ d_
3. Restricted set of inputs with useful characteristics. _Eg.: for any array data with no duplicates, the result of removing duplicates from data is data itself. for any a, b and c strings, the concatenation of a, b and c always contains b. for any prime number p, its decomposition into prime factors is itself_
4. Characteristics on combination of functions. _Eg.: zipping then unzipping a file should result in the original file. lcm(a,b) times gcd(a,b) must be equal to a times b_
5. Comparison with a simpler implementation. _Eg.: c is contained inside sorted array data for binary search is equivalent to c is contained inside data for linear search_

## Guidelines for race conditions

**✅ Do** write tests checking for race conditions and playing with resolution order — _automatically handled by `fast-check`_ — when an algorithm accepts asynchronous functions as input

**✅ Do** leverage `fast-check` and its `fc.scheduler()` arbitrary to test asynchronous code depending on asynchronous functions

Example (fast-check v5):

```ts
test('responde en el orden en que se llamó', async () => {
  await fc.assert(
    fc.property(fc.scheduler(), async (s) => {
      // Arrange
      const seenAnswers = [];
      const call = vi.fn().mockImplementation((v) => Promise.resolve(v));

      // Act
      const queued = queue(s.scheduleFunction(call));
      await s.waitFor(
        Promise.all([queued(1).then((v) => seenAnswers.push(v)), queued(2).then((v) => seenAnswers.push(v))]),
      );

      // Assert
      expect(seenAnswers).toEqual([1, 2]);
    }),
  );
});
```
