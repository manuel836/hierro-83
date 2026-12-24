#!/usr/bin/env node
/**
 * Carga la biblioteca de RepDB (https://repdb.co) en la base y sus
 * ilustraciones en el bucket exercise-images. Se puede repetir: actualiza
 * por slug y solo sube las imágenes que faltan.
 *
 * Sus datos NO se guardan en este repositorio: la licencia gratuita
 * permite usarlos en la app con crédito visible, no republicarlos.
 *
 *   git clone --depth 1 https://github.com/sergei-argutin/exercise-dataset <carpeta>
 *   npm run db:exercises -- <carpeta>        # necesita DATABASE_URL y AWS_*
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  CreateBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import pg from 'pg';

const BUCKET = 'exercise-images';

/** Ejercicios que ya existían: conservan su id, su nombre y su historial. */
const EXISTING = {
  'Sentadilla trasera con barra': 'squat',
  'Press de banca': 'bench-press',
  'Peso muerto convencional': 'deadlift',
  'Sentadilla frontal': 'front-squat',
  'Peso muerto rumano': 'romanian-deadlift',
  'Press militar con barra': 'ohp',
  'Press inclinado con barra': 'incline-bench-press',
  'Remo con barra': 'barbell-row',
  Dominadas: 'pull-up',
  'Jalón al pecho': 'lat-pulldown',
  'Prensa de pierna': 'leg-press',
  'Hip thrust': 'hip-thrust',
  'Curl con barra': 'barbell-curl',
  'Extensión de tríceps en polea': 'v-bar-tricep-pushdown',
  'Elevaciones laterales': 'lateral-raise',
  Plancha: 'plank',
};

const EQUIPMENT = {
  ab_crunch_machine: 'máquina', ab_wheel: 'rueda abdominal', air_bike: 'cardio',
  assisted_pullup_machine: 'máquina', back_extension_machine: 'máquina',
  barbell: 'barra', battle_rope: 'cuerda', bicep_curl_machine: 'máquina',
  bicycle: 'cardio', bosu_ball: 'pelota', cable: 'polea',
  chest_fly_machine: 'máquina', chest_press_machine: 'máquina',
  climbing_rope: 'cuerda', dip_machine: 'máquina', dip_station: 'paralelas',
  donkey_calf_raise_machine: 'máquina', dumbbell: 'mancuernas',
  elliptical: 'cardio', ez_bar: 'barra Z', flat_bench: 'banca',
  glute_ham_developer: 'máquina', hack_squat: 'máquina',
  hip_abduction_machine: 'máquina', hip_adduction_machine: 'máquina',
  hip_thrust_machine: 'máquina', jump_rope: 'cuerda', kettlebell: 'pesa rusa',
  lat_pulldown_machine: 'polea', leg_curl: 'máquina', leg_extension: 'máquina',
  leg_press: 'prensa', loop_band: 'banda', medicine_ball: 'pelota',
  pec_deck: 'máquina', plate_loaded_dip_machine: 'máquina',
  plate_loaded_lateral_raise_machine: 'máquina', plates: 'discos',
  plyo_box: 'cajón', preacher_curl_machine: 'máquina',
  pull_up_bar: 'barra dominadas', resistance_band: 'banda',
  reverse_fly_machine: 'máquina', rings: 'anillas', rower: 'cardio',
  sandbag: 'saco', seated_calf_raise_machine: 'máquina',
  seated_row_machine: 'máquina', shoulder_press_machine: 'máquina',
  shrug_machine: 'máquina', ski_erg: 'cardio', slam_ball: 'pelota',
  sled: 'trineo', smith_machine: 'multipower', stability_ball: 'pelota',
  stair_climber: 'cardio', standing_calf_raise_machine: 'máquina',
  stationary_bike: 'cardio', suspension_trainer: 'TRX', trap_bar: 'barra hexagonal',
  treadmill: 'cardio', tricep_extension_machine: 'máquina', wall_ball: 'pelota',
  wrist_roller: 'antebrazo',
};

const PROPER = new Set(
  'Arnold Copenhague Pallof Pendlay Scott Smith Zercher Zottman Svend Spoto Spiderman'.split(' '),
);

/** «Remo con Barra Z Inclinado» → «Remo con barra Z inclinado». */
export function sentenceCase(name) {
  let first = true;
  return name.replace(/\p{L}+/gu, (word) => {
    if (first) {
      first = false;
      return word;
    }
    const isCode = word === word.toUpperCase();
    return isCode || PROPER.has(word) ? word : word.toLowerCase();
  });
}

/** Fila de `exercises` para un ejercicio de RepDB. */
export function toRow(exercise, groupsOf) {
  const primary = exercise.primary_muscles ?? [];
  const image = (position) => {
    const file = exercise.images?.flat?.[position] ?? exercise.images?.flat?.main;
    return file ? path.posix.basename(file) : null;
  };
  const equipment = [exercise.equipment].flat().filter(Boolean);
  return {
    slug: exercise.id,
    name: sentenceCase(exercise.name_es),
    muscle_groups: groupsOf(primary),
    equipment: equipment.length
      ? [...new Set(equipment.map((id) => EQUIPMENT[id] ?? id))]
      : ['peso corporal'],
    unilateral: Boolean(exercise.is_unilateral),
    category: exercise.category,
    difficulty: exercise.difficulty ?? null,
    mechanic: exercise.mechanic ?? null,
    is_bodyweight: Boolean(exercise.is_bodyweight),
    primary_muscles: primary,
    secondary_muscles: exercise.secondary_muscles ?? [],
    description: exercise.description_es ?? '',
    instructions: exercise.instructions_es ?? [],
    tips: exercise.tips_es ?? [],
    image_start: image('start'),
    image_end: image('peak'),
  };
}

export async function importExercises(client, exercises, groupsOf) {
  const rows = exercises.map((exercise) => toRow(exercise, groupsOf));
  await client.query('begin');
  try {
    for (const [name, slug] of Object.entries(EXISTING)) {
      await client.query(
        'update public.exercises set slug = $2 where user_id is null and name = $1 and slug is null',
        [name, slug],
      );
    }
    const columns = Object.keys(rows[0]);
    // Un ejercicio que ya existía conserva nombre, grupos y equipo.
    const kept = ['slug', 'name', 'muscle_groups', 'equipment', 'unilateral'];
    const updates = columns
      .filter((column) => !kept.includes(column))
      .map((column) => `${column} = excluded.${column}`);
    const { rowCount } = await client.query(
      `insert into public.exercises (${columns.join(', ')})
       select ${columns.join(', ')}
       from jsonb_populate_recordset(null::public.exercises, $1::jsonb)
       on conflict (slug) do update set ${updates.join(', ')}, updated_at = now()
         where exercises.user_id is null`,
      [JSON.stringify(rows)],
    );
    if (rowCount !== rows.length) {
      throw new Error(`Se escribieron ${rowCount} de ${rows.length} ejercicios`);
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
  return rows.length;
}

export async function uploadImages(s3, directory) {
  await s3.send(new CreateBucketCommand({ Bucket: BUCKET })).catch((error) => {
    if (!/BucketAlready/.test(error.name)) throw error;
  });
  const present = new Set();
  let ContinuationToken;
  do {
    const page = await s3.send(
      new ListObjectsV2Command({ Bucket: BUCKET, ContinuationToken }),
    );
    for (const { Key } of page.Contents ?? []) present.add(Key);
    ContinuationToken = page.NextContinuationToken;
  } while (ContinuationToken);
  const missing = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.webp') && !present.has(file));
  const upload = async () => {
    for (let file = missing.pop(); file; file = missing.pop()) {
      await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET,
          Key: file,
          Body: fs.readFileSync(path.join(directory, file)),
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    }
  };
  const total = missing.length;
  await Promise.all(Array.from({ length: 8 }, upload));
  return total;
}

if (process.argv[1] === import.meta.filename) {
  const source = process.argv[2];
  if (!source || !process.env.DATABASE_URL || !process.env.AWS_ENDPOINT_URL_S3) {
    console.error('Uso: npm run db:exercises -- <carpeta de RepDB> (con DATABASE_URL y AWS_*)');
    process.exit(1);
  }
  const { groupsOf } = await import('../lib/exercises/muscles.ts');
  const { exercises } = JSON.parse(
    fs.readFileSync(path.join(source, 'exercises.json'), 'utf8'),
  );
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  console.log(`Ejercicios: ${await importExercises(client, exercises, groupsOf)}`);
  await client.end();
  const s3 = new S3Client({
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    region: process.env.AWS_REGION ?? 'us-east-1',
    forcePathStyle: true,
  });
  console.log(`Imágenes nuevas: ${await uploadImages(s3, path.join(source, 'images/flat'))}`);
}
