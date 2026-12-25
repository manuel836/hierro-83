/** Dibuja el análisis sobre cada cuadro del video y el resumen del final. */
import { num } from '../format';
import { DEPTH_WORDS, drawFigure, skeletonAt } from './figure';
import type { Look } from './look';
import { gradeDepth, notes } from './notes';
import { completed, overview } from './reps';
import type { Analysis, Body, Box, Dot, Lift, Rep, Spot } from './types';

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export const LIFT_NAME: Record<Lift, string> = {
  squat: 'Sentadilla',
  bench: 'Banca',
  deadlift: 'Peso muerto',
};

/** Segundos que dura el resumen al final del video. */
export const SUMMARY_S = 4.5;
const BANNER_S = 1.4;
/** Segundos antes y después del punto más bajo en que se dice si llegó al fondo. */
const DEPTH_S = 0.45;
const PANEL_ALPHA = 0.78;

export interface Scene {
  analysis: Analysis;
  path: Spot[];
  /** null si no se midió. */
  body: Body | null;
  /** Títulos de las sugerencias, para el resumen. */
  tips: string[];
  box: Box;
  kg: number | null;
  /** Centímetros por pixel de trabajo. */
  cmPerPx: number;
  /** Pixeles del video por pixel de trabajo. */
  scale: number;
  look: Look;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Todo se mide en unidades de 1/720 del lado corto: se ve igual en cualquier tamaño. */
export class Drawing {
  private readonly unit: number;
  private readonly w: number;
  private readonly h: number;
  private readonly trace: { x: number; y: number }[];
  private readonly view: ReturnType<typeof overview>;

  constructor(
    private readonly ctx: Ctx,
    width: number,
    height: number,
    private readonly scene: Scene,
    private readonly fonts = { display: 'sans-serif', body: 'sans-serif' },
  ) {
    this.unit = Math.min(width, height) / 720;
    this.w = width / this.unit;
    this.h = height / this.unit;
    this.view = overview(scene.analysis);
    const { analysis, path, cmPerPx, scale } = scene;
    const k = scale / this.unit;
    this.trace = analysis.heightCm.map((height, i) => ({
      x: (path[0].x + (analysis.sideCm[i] - analysis.sideCm[0]) / cmPerPx) * k,
      y: (path[0].y - (height - analysis.heightCm[0]) / cmPerPx) * k,
    }));
  }

  /** Lo que va encima del cuadro que se ve en el segundo `t`. */
  frame(t: number): void {
    this.start();
    const { analysis } = this.scene;
    const rep = this.current(t);
    const spot = this.spotAt(t);
    this.drawTrace(t, rep, spot);
    this.drawBody(t, spot);
    this.drawDisc(spot);
    this.drawCount(rep);
    this.drawSpeed(t);
    this.drawHeight(t);
    const done = analysis.reps.findIndex((r) => t >= r.end && t < r.end + BANNER_S);
    if (done >= 0) this.drawBanner(done);
    this.ctx.restore();
  }

  /** Resumen sobre el último cuadro; `s` son los segundos que lleva. */
  summary(s: number): void {
    this.start();
    const { ctx, w, h } = this;
    const { analysis, kg, look } = this.scene;
    const shade = clamp(s / 0.35);
    ctx.globalAlpha = 0.88 * shade;
    ctx.fillStyle = look.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = shade;

    // Un video cuadrado tampoco tiene alto para poner todo en una columna.
    const wide = w >= h;
    const reps = completed(analysis);
    this.font(56, 800, true);
    this.text('Tu serie', 48, wide ? 96 : 150);
    this.font(28, 500);
    const title = [
      LIFT_NAME[analysis.lift],
      kg ? `${num(kg)} kg` : null,
      reps === 1 ? '1 repetición' : `${reps} repeticiones`,
    ];
    this.text(title.filter(Boolean).join(' · '), 48, wide ? 140 : 194, look.muted);

    const area = wide
      ? { x: 48, y: 220, w: w / 2 - 72, h: h - 260 }
      : { x: 48, y: 290, w: w - 96, h: h - 290 - 330 };
    this.drawRows(area, s);

    const tips = this.scene.tips.slice(0, 2).map((text) => ({ tone: 'tip', text }));
    const list = [...notes(analysis).slice(0, tips.length ? 2 : 3), ...tips];
    let y = wide ? 240 : area.y + this.rowsHeight(area) + 64;
    const x = wide ? w / 2 + 24 : 48;
    for (const note of list) y = this.drawNote(note, x, y, w - x - 48) + 22;
    ctx.restore();
  }

  private start(): void {
    this.ctx.save();
    this.ctx.scale(this.unit, this.unit);
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
  }

  private font(size: number, weight: number, display = false): void {
    this.ctx.font = `${weight} ${size}px ${display ? this.fonts.display : this.fonts.body}`;
  }

  private text(value: string, x: number, y: number, color = this.scene.look.text, align: CanvasTextAlign = 'left'): void {
    this.ctx.textAlign = align;
    this.ctx.fillStyle = color;
    this.ctx.fillText(value, x, y);
  }

  private panel(x: number, y: number, w: number, h: number, r = 26): void {
    const { ctx } = this;
    ctx.globalAlpha = PANEL_ALPHA;
    ctx.fillStyle = this.scene.look.bg;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Repetición en curso: la última que ya empezó. */
  private current(t: number): number {
    const { reps } = this.scene.analysis;
    let at = 0;
    reps.forEach((rep, i) => {
      if (rep.start <= t) at = i;
    });
    return at;
  }

  private line(from: number, to: number, width: number, color: string, alpha = 1): void {
    const { ctx, trace } = this;
    if (to <= from) return;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = from; i <= to; i++) ctx.lineTo(trace[i].x, trace[i].y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private spotAt(t: number): Spot {
    const { path } = this.scene;
    let i = 0;
    while (i < path.length - 1 && path[i + 1].t <= t) i++;
    return path[i];
  }

  private drawTrace(t: number, rep: number, spot: Spot): void {
    const { ctx } = this;
    const { analysis, look, scale } = this.scene;
    ctx.save();
    // El trazo está pegado al fondo: si la cámara se mueve, se corre con él.
    const k = analysis.cameraCm > 0 ? scale / this.unit : 0;
    ctx.translate((spot.camX ?? 0) * k, (spot.camY ?? 0) * k);
    const at = (s: number) => Math.max(0, Math.min(this.trace.length - 1, Math.round(s * analysis.fps)));
    const { reps } = analysis;
    // Las anteriores quedan tenues: se compara el camino sin tapar el de ahora.
    for (let i = 0; i < rep; i++) this.line(at(reps[i].start), at(reps[i].end), 3, look.text, 0.35);
    const start = at(reps[rep]?.start ?? 0);
    const now = at(t);
    this.line(start, now, 11, look.text, 0.9);
    this.line(start, now, 7, look.accent);
    ctx.restore();
  }

  private drawBody(t: number, spot: Spot): void {
    const { body, analysis, scale, look } = this.scene;
    if (!body) return;
    const k = scale / this.unit;
    // Sobre el fondo, como el trazo: se corre con la cámara.
    const place = ({ x, y }: Dot) => ({ x: (x + (spot.camX ?? 0)) * k, y: (y + (spot.camY ?? 0)) * k });
    drawFigure(this.ctx, body, t, look, place);
    const low = analysis.reps.findIndex((rep) => Math.abs(rep.low - t) < DEPTH_S);
    const depth = body.reps[low]?.depth ?? null;
    const hip = skeletonAt(body.skeleton, t)?.hip;
    if (depth === null || !hip) return;
    // Atrás de la cadera, donde no tapa nada.
    const grade = gradeDepth(depth);
    const word = DEPTH_WORDS[grade];
    this.font(26, 700);
    const width = this.ctx.measureText(word).width + 78;
    const at = place(hip);
    const x = body.facing > 0 ? at.x - 70 - width : at.x + 70;
    const left = Math.max(20, Math.min(this.w - 20 - width, x));
    this.panel(left, at.y - 28, width, 56, 18);
    this.badge(grade === 'good', left + 32, at.y);
    this.text(word, left + 56, at.y + 9);
  }

  private drawDisc({ x, y }: Spot): void {
    const { ctx } = this;
    const { box, scale, look } = this.scene;
    const k = scale / this.unit;
    ctx.strokeStyle = look.text;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x * k, y * k, box.rx * k, box.ry * k, 0, 0, 2 * Math.PI);
    ctx.stroke();
  }

  private drawCount(rep: number): void {
    const { look, analysis } = this.scene;
    this.panel(20, 20, 200, 132);
    this.font(24, 500);
    this.text('Repetición', 44, 60, look.muted);
    this.font(64, 800, true);
    const label = String(rep + 1);
    this.text(label, 44, 128);
    const used = this.ctx.measureText(label).width;
    this.font(28, 600);
    this.text(`de ${analysis.reps.length}`, 44 + used + 14, 128, look.muted);
  }

  private drawSpeed(t: number): void {
    const { ctx, w } = this;
    const { look, analysis } = this.scene;
    const i = Math.min(analysis.speed.length - 1, Math.max(0, Math.round(t * analysis.fps)));
    const speed = analysis.speed[i];
    const moving = Math.abs(speed) > 0.05;
    const x = w - 264;
    this.panel(x, 20, 244, 132);
    this.font(24, 500);
    this.text(!moving ? 'Quieto' : speed > 0 ? 'Subiendo' : 'Bajando', x + 24, 60, look.muted);
    if (moving) {
      // La flecha lleva el color; la cifra queda en tinta para que se lea.
      const up = speed > 0 ? 1 : -1;
      ctx.fillStyle = speed > 0 ? look.accent : look.muted;
      ctx.beginPath();
      ctx.moveTo(x + 214, 51 + 10 * up);
      ctx.lineTo(x + 194, 51 + 10 * up);
      ctx.lineTo(x + 204, 51 - 8 * up);
      ctx.closePath();
      ctx.fill();
    }
    this.font(52, 800, true);
    this.text(Math.abs(moving ? speed : 0).toFixed(2), x + 24, 126);
    this.font(26, 600);
    this.text('m/s', x + 220, 126, look.muted, 'right');
  }

  /** Altura de la barra en toda la serie, con el punto donde va. */
  private drawHeight(t: number): void {
    const { ctx, w, h } = this;
    const { look, analysis } = this.scene;
    const { heightCm, fps, reps, lift } = analysis;
    const tall = w >= h ? 150 : 200;
    const top = h - tall - 32;
    this.panel(20, top, w - 40, tall);
    this.font(22, 500);
    this.text('Altura de la barra', 44, top + 38, look.muted);
    const lo = Math.min(...heightCm);
    const hi = Math.max(...heightCm);
    const x = (i: number) => 44 + ((w - 88) * i) / (heightCm.length - 1);
    const y = (value: number) => top + tall - 42 - ((tall - 104) * (value - lo)) / Math.max(1, hi - lo);
    const stroke = (to: number, width: number, color: string, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= to; i++) ctx.lineTo(x(i), y(heightCm[i]));
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    const now = Math.min(heightCm.length - 1, Math.round(t * fps));
    stroke(heightCm.length - 1, 4, look.muted, 0.35);
    stroke(now, 6, look.accent, 1);
    this.font(20, 700);
    let last = -Infinity;
    reps.forEach((rep, i) => {
      const at = x((lift === 'deadlift' ? rep.end : rep.low) * fps);
      if (at - last < 26) return;
      last = at;
      this.text(String(i + 1), at, top + tall - 14, rep.start <= t ? look.text : look.muted, 'center');
    });
    ctx.fillStyle = look.text;
    ctx.beginPath();
    ctx.arc(x(now), y(heightCm[now]), 8, 0, 2 * Math.PI);
    ctx.fill();
  }

  private drawBanner(index: number): void {
    const { w, h } = this;
    const { analysis } = this.scene;
    const rep = analysis.reps[index];
    const y = h - (w >= h ? 150 : 200) - 32 - 98;
    this.panel(20, y, w - 40, 84);
    this.font(28, 700);
    this.text(`Rep ${index + 1}`, 44, y + 52);
    const from = 44 + this.ctx.measureText(`Rep ${index + 1}`).width + 22;
    const trouble = this.trouble(index);
    if (trouble || analysis.reps.length > 1) {
      this.badge(!trouble, from + 12, y + 42);
      this.text(trouble?.long ?? 'Completa', from + 34, y + 52);
    }
    this.font(28, 600);
    this.text(values(rep), w - 44, y + 52, undefined, 'right');
  }

  /** Qué tiene de raro una repetición, en largo y en corto; null si nada. */
  private trouble(index: number): { long: string; brief: string } | null {
    const rep = this.scene.analysis.reps[index];
    if (rep.failed) return { long: 'No llegó arriba', brief: 'fallida' };
    if (rep.doubt) return { long: 'Medida dudosa', brief: 'dudosa' };
    return this.view.short.includes(index) ? { long: 'Quedó corta', brief: 'corta' } : null;
  }

  /** Marca de «bien» o de «ojo»: forma y color, nunca solo color. */
  private badge(good: boolean, x: number, y: number): void {
    const { ctx } = this;
    ctx.fillStyle = good ? this.scene.look.success : this.scene.look.warning;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = this.scene.look.bg;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    if (good) {
      ctx.moveTo(x - 5.5, y + 0.5);
      ctx.lineTo(x - 1.5, y + 4.5);
      ctx.lineTo(x + 6, y - 4.5);
    } else {
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x, y + 1);
      ctx.moveTo(x, y + 6);
      ctx.lineTo(x, y + 6.2);
    }
    ctx.stroke();
  }

  private grid(area: { w: number; h: number }): { columns: number; row: number } {
    const n = this.scene.analysis.reps.length;
    const columns = area.h / n < 58 ? 2 : 1;
    return { columns, row: Math.min(112, area.h / Math.ceil(n / columns)) };
  }

  private rowsHeight(area: { w: number; h: number }): number {
    const { columns, row } = this.grid(area);
    return row * Math.ceil(this.scene.analysis.reps.length / columns);
  }

  /** Recorrido y velocidad de cada repetición, en barras. */
  private drawRows(area: { x: number; y: number; w: number; h: number }, s: number): void {
    const { look, analysis } = this.scene;
    const { bestCm, fastest } = this.view;
    const { reps } = analysis;
    const { columns, row } = this.grid(area);
    const perColumn = Math.ceil(reps.length / columns);
    const gap = columns === 1 ? 28 : 20;
    const width = (area.w - 32 * (columns - 1)) / columns;
    const size = Math.min(columns === 1 ? 28 : 23, row * 0.42);
    this.font(size * 1.25, 800, true);
    // Lugar para el número más ancho: del 10 en adelante lleva dos cifras.
    const lead = this.ctx.measureText(reps.length > 9 ? '00' : '0').width + size * 0.7;
    const half = (width - lead - gap) / 2;
    reps.forEach((rep, i) => {
      const x = area.x + Math.floor(i / perColumn) * (width + 32);
      const y = area.y + (i % perColumn) * row;
      const speedX = x + lead + half + gap;
      if (i % perColumn === 0) {
        this.font(22, 600);
        this.text('Recorrido', x + lead, area.y - 18, look.muted);
        this.text(columns === 1 ? 'Velocidad al subir' : 'Velocidad', speedX, area.y - 18, look.muted);
      }
      this.font(size * 1.25, 800, true);
      this.text(String(i + 1), x, y + size * 1.45);
      const trouble = this.trouble(i)?.brief ?? '';
      const shared = { width: half, y, size, compare: reps.length > 1, grow: clamp((s - 0.25 - i * 0.06) / 0.5) };
      this.drawBar({
        ...shared,
        x: x + lead,
        label: `${num(rep.rangeCm, 0)} cm`,
        part: rep.rangeCm / bestCm,
        color: trouble ? look.warning : look.success,
        // En dos columnas no cabe la palabra: queda la marca.
        note: columns === 1 ? trouble : trouble && '!',
      });
      this.drawBar({
        ...shared,
        x: speedX,
        label: `${rep.speed.toFixed(2)} m/s`,
        part: rep.speed / fastest,
        color: look.accent,
        note: '',
      });
    });
  }

  private drawBar(bar: {
    x: number;
    y: number;
    width: number;
    size: number;
    label: string;
    note: string;
    part: number;
    color: string;
    compare: boolean;
    grow: number;
  }): void {
    const { ctx } = this;
    const { x, y, width, size } = bar;
    this.font(size, 700);
    this.text(bar.label, x, y + size);
    if (bar.note) {
      const after = x + ctx.measureText(bar.label).width + 10;
      if (bar.note === '!') this.badge(false, after + 12, y + size * 0.65);
      else {
        this.font(size * 0.8, 600);
        this.text(bar.note, after, y + size);
      }
    }
    // Con una sola repetición no hay con qué comparar: solo la cifra.
    if (!bar.compare) return;
    const thick = Math.max(6, size * 0.45);
    const top = y + size * 1.35;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.25;
    ctx.fillStyle = this.scene.look.muted;
    ctx.beginPath();
    ctx.roundRect(x, top, width, thick, 4);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = bar.color;
    ctx.beginPath();
    ctx.roundRect(x, top, Math.max(thick, width * Math.min(1, bar.part) * bar.grow), thick, 4);
    ctx.fill();
  }

  /** Una observación, en los renglones que haga falta. Devuelve dónde termina. */
  private drawNote(note: { tone: string; text: string }, x: number, y: number, width: number): number {
    const { ctx } = this;
    if (note.tone === 'info' || note.tone === 'tip') {
      ctx.fillStyle = note.tone === 'tip' ? this.scene.look.accent : this.scene.look.muted;
      ctx.beginPath();
      ctx.arc(x + 13, y - 10, 7, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      this.badge(note.tone === 'good', x + 13, y - 10);
    }
    this.font(30, 600);
    let line = '';
    for (const word of note.text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width - 44) {
        this.text(line, x + 44, y);
        line = word;
        y += 40;
      } else {
        line = next;
      }
    }
    this.text(line, x + 44, y);
    return y + 30;
  }
}

const values = (rep: Rep) => `${num(rep.rangeCm, 0)} cm · ${rep.speed.toFixed(2)} m/s`;
