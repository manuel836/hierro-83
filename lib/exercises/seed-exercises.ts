/**
 * Biblioteca semilla de ejercicios — Hierro 83 (T1).
 *
 * Los 16 nombres, músculos y equipos son EXACTOS a replica/seed.sql
 * (plan v3.1 de Manuel). Nada inventado, nada de Tracked.
 * user_id null = ejercicio de la biblioteca compartida.
 */
import type { ExerciseRow } from './search';

export const SEED_EXERCISES: ExerciseRow[] = [
  {
    user_id: null,
    name: 'Sentadilla trasera con barra',
    muscle_groups: ['piernas', 'glúteos'],
    equipment: ['barra', 'rack'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Press de banca',
    muscle_groups: ['pecho', 'tríceps'],
    equipment: ['barra', 'banca'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Peso muerto convencional',
    muscle_groups: ['espalda', 'piernas', 'glúteos'],
    equipment: ['barra'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Sentadilla frontal',
    muscle_groups: ['piernas', 'glúteos'],
    equipment: ['barra', 'rack'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Peso muerto rumano',
    muscle_groups: ['isquiotibiales', 'glúteos'],
    equipment: ['barra'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Press militar con barra',
    muscle_groups: ['hombros', 'tríceps'],
    equipment: ['barra'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Press inclinado con barra',
    muscle_groups: ['pecho', 'tríceps'],
    equipment: ['barra', 'banca'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Remo con barra',
    muscle_groups: ['espalda', 'bíceps'],
    equipment: ['barra'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Dominadas',
    muscle_groups: ['espalda', 'bíceps'],
    equipment: ['barra dominadas'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Jalón al pecho',
    muscle_groups: ['espalda', 'bíceps'],
    equipment: ['polea'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Prensa de pierna',
    muscle_groups: ['piernas', 'glúteos'],
    equipment: ['prensa'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Hip thrust',
    muscle_groups: ['glúteos', 'isquiotibiales'],
    equipment: ['barra', 'banca'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Curl con barra',
    muscle_groups: ['bíceps'],
    equipment: ['barra'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Extensión de tríceps en polea',
    muscle_groups: ['tríceps'],
    equipment: ['polea'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Elevaciones laterales',
    muscle_groups: ['hombros'],
    equipment: ['mancuernas'],
    unilateral: false,
  },
  {
    user_id: null,
    name: 'Plancha',
    muscle_groups: ['core'],
    equipment: ['suelo'],
    unilateral: false,
  },
];

/** Equipo de Infinity Gym, gimnasio activo de Manuel (seed.sql). */
export const INFINITY_GYM_EQUIPMENT: string[] = [
  'rack',
  'barra',
  'banca',
  'mancuernas',
  'polea',
  'prensa',
  'discos',
];

export const INFINITY_GYM_NAME = 'Infinity Gym';
