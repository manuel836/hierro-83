/**
 * El tono del fin del descanso. iOS solo deja sonar lo que se preparó en un toque,
 * por eso se abre antes con `unlockTone`. Nunca lanza: sin sonido queda la pantalla.
 */

/** Cuándo empieza cada pitido, en segundos. */
const BEEPS = [0, 0.25, 0.5];
const BEEP_S = 0.15;
const DONE_MS = 1000;

type Audio = typeof AudioContext;
/** Solo Safari lo tiene: dice cómo convive el sonido con la música. */
type AudioSession = { type: string };

let context: AudioContext | null = null;
let playing = false;

function open(): AudioContext | null {
  const scope = window as unknown as { AudioContext?: Audio; webkitAudioContext?: Audio };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!context && Context) context = new Context();
  return context;
}

/** Suspendido no gasta batería. */
function rest(): void {
  if (!playing) void context?.suspend().catch(() => {});
}

export function unlockTone(): void {
  try {
    const audio = open();
    if (!audio) return;
    const resumed = audio.resume();
    const silence = audio.createBufferSource();
    silence.buffer = audio.createBuffer(1, 1, 22_050);
    silence.connect(audio.destination);
    silence.start(0);
    void resumed.then(rest).catch(() => {});
  } catch {
    // Sin audio: se ve y, si el teléfono deja, vibra.
  }
}

export function playTone(): void {
  try {
    const audio = open();
    if (!audio) return;
    const session = (navigator as unknown as { audioSession?: AudioSession }).audioSession;
    // `transient` suena encima de la música sin cortarla.
    if (session) session.type = 'transient';
    playing = true;
    const asked = Date.now();
    const finish = () => {
      playing = false;
      if (session) session.type = 'auto';
      rest();
    };
    setTimeout(finish, DONE_MS);
    void audio
      .resume()
      .then(() => {
        // Si iOS lo soltó hasta el siguiente toque, ese pitido ya no dice nada.
        if (Date.now() - asked >= DONE_MS) return rest();
        for (const offset of BEEPS) {
          const start = audio.currentTime + offset;
          const tone = audio.createOscillator();
          const volume = audio.createGain();
          tone.frequency.value = 880;
          // Entra y sale en rampa para que no truene.
          volume.gain.setValueAtTime(0, start);
          volume.gain.linearRampToValueAtTime(0.5, start + 0.02);
          volume.gain.setValueAtTime(0.5, start + BEEP_S - 0.03);
          volume.gain.linearRampToValueAtTime(0, start + BEEP_S);
          tone.connect(volume);
          volume.connect(audio.destination);
          tone.start(start);
          tone.stop(start + BEEP_S);
        }
      })
      .catch(() => {});
  } catch {
    // Igual que arriba.
  }
}
