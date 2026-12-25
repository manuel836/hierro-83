/**
 * Cómo se cuece cada alimento del plan cuando se cocina por adelantado. Las temperaturas y lo que
 * aguanta cada cosa vienen de docs/evidencia-cocina.md; los tiempos son aproximados.
 */

export interface Cook {
  how: string;
  /** La sartén ocupa las manos; la olla se cuece sola. */
  where: 'pot' | 'pan';
  /** Minutos de manos para empezar. */
  hands: number;
  /** En sartén: cuántos gramos crudos caben en una tanda y cuánto tarda. */
  batch?: [grams: number, minutes: number];
  /** Minutos que se cuece solo. */
  alone: number;
  /** Minutos de manos al terminar: deshebrar, escurrir, moler. */
  after?: number;
  /** Temperatura al centro (NOM-251). */
  centre?: 63 | 68 | 74;
  /** Se remoja la noche anterior. */
  soak?: true;
  pressure?: { how: string; alone: number };
  oven?: { how: string; alone: number };
  /** Días que aguanta en el refri, si no son tres. El arroz, 24 horas: solo lo de ese mismo día. */
  fridge?: 0;
  freezes?: false;
  /** Se muele y va aparte, aunque acompañe un plato. */
  sauce?: true;
  /** Si el menú lo cuenta en seco: cuántas veces crece al remojarlo. */
  grows?: number;
}

/** Lo cocido, en el refri; después, congelado. */
export const FRIDGE_DAYS = 3;

const cooks: Record<string, Cook> = {};
const add = (slugs: string[], cook: Cook) => {
  for (const slug of slugs) cooks[slug] = cook;
};

// ------------------------------------------------------------- Carnes
add(['pollo-pechuga-sin-piel-asada', 'pavo-pechuga-asada'], {
  where: 'pan', hands: 4, batch: [600, 14], alone: 0, centre: 74,
  how: 'Ábrela en filetes parejos y ásala a fuego medio, unos 6 minutos por lado.',
  oven: { alone: 25, how: 'En filetes parejos y en una sola capa, al horno a 200\u00a0°C por 25 minutos.' },
});
add(['pollo-pechuga-sin-piel-cocida'], {
  where: 'pot', hands: 4, alone: 25, after: 8, centre: 74,
  how: 'Cúbrela con agua, con cebolla y ajo, y deja que hierva suave. Al final, deshébrala.',
});
add(['pollo-muslo-sin-piel-asado'], {
  where: 'pan', hands: 3, batch: [700, 22], alone: 0, centre: 74,
  how: 'Ásalo tapado a fuego medio, unos 10 minutos por lado.',
  oven: { alone: 40, how: 'En una sola capa, al horno a 200\u00a0°C por 40 minutos.' },
});
add(['pollo-molido-cocido', 'pavo-molido-cocido'], {
  where: 'pan', hands: 2, batch: [700, 12], alone: 0, centre: 74,
  how: 'Dóralo con cebolla y ajo, desbaratándolo, hasta que se seque.',
});
add(['res-molida-90-cocida'], {
  where: 'pan', hands: 2, batch: [700, 12], alone: 0, centre: 68,
  how: 'Dórala con cebolla y ajo, desbaratándola, hasta que se seque.',
});
add(['res-pulpa-bola-asada'], {
  where: 'pan', hands: 2, batch: [500, 9], alone: 0, centre: 63,
  how: 'Ásalo a fuego alto, 2 o 3 minutos por lado, sin encimarlo.',
});
const steak = { where: 'pan', hands: 3, batch: [600, 12], alone: 0, centre: 63 } satisfies Omit<Cook, 'how'>;
add(['res-arrachera-inside-asada'], { ...steak, how: 'Ásala a fuego alto, 3 o 4 minutos por lado. Déjala reposar y rebánala.' });
add(['res-sirloin-magro-asado'], { ...steak, how: 'Ásalo a fuego alto, 3 o 4 minutos por lado. Déjalo reposar y rebánalo.' });
add(['res-chambarete-cocido'], {
  where: 'pot', hands: 5, alone: 130, after: 6,
  how: 'Cúbrelo con agua, con cebolla y ajo, y deja que hierva suave hasta que se deshaga. Quítale el hueso.',
  pressure: { alone: 50, how: 'Con cebolla, ajo y agua que apenas lo cubra: 45 minutos desde que silbe la olla. Quítale el hueso.' },
});
add(['cerdo-filete-horneado'], {
  where: 'pan', hands: 4, batch: [600, 14], alone: 0, centre: 68,
  how: 'Córtalo en medallones y ásalos a fuego medio, unos 5 minutos por lado.',
  oven: { alone: 30, how: 'Entero, al horno a 200\u00a0°C por unos 30 minutos. Déjalo reposar y rebánalo.' },
});
add(['cerdo-chuleta-asada'], {
  where: 'pan', hands: 2, batch: [700, 13], alone: 0, centre: 68,
  how: 'Ásala a fuego medio, unos 5 minutos por lado.',
  oven: { alone: 25, how: 'En una sola capa, al horno a 200\u00a0°C por 25 minutos.' },
});

// -------------------------------------------------- Leguminosas y soya
add(['frijol-negro-cocido', 'garbanzo-cocido'], {
  where: 'pot', hands: 4, alone: 90, soak: true,
  how: 'Tira el agua del remojo, cubre con agua limpia unos 5 centímetros arriba y deja que hierva suave, con cebolla y ajo, hasta que se aplaste con los dedos.',
  pressure: { alone: 40, how: 'Tira el agua del remojo y cubre con agua limpia, con cebolla y ajo: 35 minutos desde que silbe la olla.' },
});
add(['lenteja-cocida'], {
  where: 'pot', hands: 4, alone: 30,
  how: 'Enjuágalas y ponlas con el triple de agua, con cebolla y ajo. Deja que hiervan suave.',
});
add(['soya-texturizada-seca'], {
  where: 'pan', hands: 4, batch: [250, 10], alone: 0, grows: 3,
  how: 'Remójala 10 minutos en agua caliente, exprímela bien y dórala con cebolla y ajo.',
});

// ------------------------------------------------------------ Cereales
add(['arroz-blanco-cocido'], {
  where: 'pot', hands: 4, alone: 28, fridge: 0,
  how: 'Enjuágalo. Por cada taza, dos de agua: cuando hierva, tápalo a fuego bajo 18 minutos y déjalo reposar 5.',
});
add(['arroz-integral-cocido'], {
  where: 'pot', hands: 4, alone: 52, fridge: 0,
  how: 'Enjuágalo. Por cada taza, dos y media de agua: cuando hierva, tápalo a fuego bajo 40 minutos y déjalo reposar 10.',
});
add(['quinoa-cocida'], {
  where: 'pot', hands: 4, alone: 24,
  how: 'Enjuágala bien. Por cada taza, dos de agua: cuando hierva, tápala a fuego bajo 15 minutos y déjala reposar 5.',
});
add(['pasta-cocida', 'pasta-integral-cocida'], {
  where: 'pot', hands: 3, alone: 16, after: 2,
  how: 'En mucha agua hirviendo, un minuto menos de lo que dice el paquete: así no se bate al recalentarla.',
});
add(['papa-cocida-con-cascara'], {
  where: 'pot', hands: 3, alone: 32, freezes: false,
  how: 'Enteras y con cáscara, desde agua fría, hasta que entre un tenedor.',
});
add(['camote-cocido'], {
  where: 'pot', hands: 3, alone: 35,
  how: 'Enteros y con cáscara, desde agua fría, hasta que entre un tenedor.',
});
add(['maiz-pozolero-lata'], {
  where: 'pot', hands: 3, alone: 40,
  how: 'Enjuágalo y deja que hierva en agua limpia hasta que reviente.',
});

// ------------------------------------------------------------ Verduras
add(['calabacita-cocida'], {
  where: 'pot', hands: 6, alone: 6,
  how: 'En cubos, tapada con muy poca agua. Déjala firme: se termina de cocer al recalentarla.',
});
add(['chayote-cocido'], {
  where: 'pot', hands: 7, alone: 14,
  how: 'Pelado y en cubos, tapado con poca agua. Déjalo firme.',
});
add(['brocoli-cocido', 'coliflor'], {
  where: 'pot', hands: 5, alone: 6,
  how: 'En ramitos, tapados con muy poca agua. Déjalos firmes.',
});
add(['ejote-cocido'], {
  where: 'pot', hands: 8, alone: 9,
  how: 'Sin puntas y en trozos, en agua hirviendo. Déjalos firmes.',
});
add(['nopal-cocido'], {
  where: 'pot', hands: 6, alone: 14,
  how: 'En tiras, en agua hirviendo con cebolla hasta que cambien de color. Enjuágalos y escúrrelos.',
});
add(['espinaca-cocida', 'quelite-cenizo-cocido'], {
  where: 'pot', hands: 7, alone: 4,
  how: 'Lava y desinfecta las hojas. Tapadas, con el agua que les queda, hasta que bajen.',
});

// -------------------------------------------------------------- Salsas
add(['salsa-verde'], {
  where: 'pot', hands: 3, alone: 10, after: 4, sauce: true,
  how: 'Hierve los tomates con chile hasta que cambien de color y muélelos con cebolla, ajo y cilantro.',
});
add(['salsa-roja'], {
  where: 'pot', hands: 3, alone: 10, after: 4, sauce: true,
  how: 'Hierve los jitomates con chile y muélelos con cebolla y ajo.',
});

export const COOKS: Readonly<Record<string, Cook | undefined>> = cooks;

/** Se cuecen el día que tocan: tardan poco y recalentados pierden. */
export const SAME_DAY: Readonly<Record<string, string | undefined>> = {
  'tilapia-cocida': 'En la sartén, unos 4 minutos por lado. Al centro, 63\u00a0°C: se separa en hojuelas.',
  'salmon-silvestre-cocido': 'En la sartén, unos 5 minutos por lado. Al centro, 63\u00a0°C: se separa en hojuelas.',
  'huachinango-cocido': 'Tapado, a fuego medio, unos 8 minutos por lado. Al centro, 63\u00a0°C: se separa en hojuelas.',
  'camaron-cocido': 'En la sartén, unos 3 minutos, hasta que esté rosa y firme.',
};
