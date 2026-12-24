/** Palabras de un texto, para saber si algo se dijo de verdad. Puro. */
import { normalize } from '../foods/search';

const COMMON = /^(de|del|la|las|el|los|lo|un|una|unos|unas|con|sin|en|para|por|mi|mis|tu|su|al|que|ni)$/;

/** «Tortillas» → «tortilla», «pasteles» → «pastel». */
export const singular = (word: string) => word.replace(/(?<=[aeo])s$|(?<=[lnr])es$/, '');

/** Sin acentos, en singular y sin las que no dicen nada, como «de» o «mi». */
export const wordsOf = (text: string): string[] =>
  normalize(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !COMMON.test(word))
    .map(singular);
