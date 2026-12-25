/** Reconoce el cuerpo cada tanto, mientras se sigue la barra. Corre en el trabajador. */
import type { VideoSample } from 'mediabunny';
import type { Pose } from './body';
import { Person } from './person';
import { INPUT, type PoseModel } from './pose';
import type { RunOptions, Spot } from './types';

/** Posturas por segundo con la barra en movimiento, y quieta: más no mejora y tarda. */
const MOVING_FPS = 10;
const STILL_FPS = 3;
/** Se mueve si se corrió esto en este tiempo: al cambiar de sentido, abajo, solo parece quieta. */
const MOVED_CM = 1;
const MOVED_S = 0.5;

export class Watcher {
  readonly poses: Pose[] = [];
  /** Dejó de funcionar a medio video. */
  failed = false;
  private last: Spot | null = null;
  private readonly person: Person;
  private readonly cmPerPx: number;
  private readonly ctx: OffscreenCanvasRenderingContext2D;

  constructor(
    private readonly eyes: PoseModel,
    { lift, box, discCm }: RunOptions,
    /** Tamaño de la imagen de trabajo. */
    private readonly work: { width: number; height: number },
  ) {
    this.cmPerPx = discCm / (2 * box.ry);
    this.person = new Person(lift, box, this.cmPerPx);
    const surface = new OffscreenCanvas(INPUT.width, INPUT.height);
    this.ctx = surface.getContext('2d', { alpha: false, willReadFrequently: true })!;
  }

  /** Mira el cuadro del último punto de `path`, si ya toca. */
  async look(sample: VideoSample, path: Spot[]): Promise<void> {
    const spot = path[path.length - 1];
    if (this.failed || spot.lost || !this.due(path)) return;
    try {
      let points = await this.read(sample, spot);
      // El primer encuadre sale del disco y es amplio: se afina antes de empezar.
      for (let i = 0; i < 2 && !this.last; i++) points = await this.read(sample, spot);
      this.last = spot;
      this.poses.push({ frame: path.length - 1, points });
    } catch {
      // Sin memoria, por ejemplo. La barra se sigue midiendo.
      this.failed = true;
    }
  }

  private due(path: Spot[]): boolean {
    if (!this.last) return true;
    const now = path[path.length - 1];
    const since = now.t - this.last.t + 0.001;
    if (since >= 1 / STILL_FPS) return true;
    if (since < 1 / MOVING_FPS) return false;
    for (let i = path.length - 1; i >= 0 && now.t - path[i].t <= MOVED_S; i--) {
      if (Math.hypot(now.x - path[i].x, now.y - path[i].y) * this.cmPerPx >= MOVED_CM) return true;
    }
    return false;
  }

  private async read(sample: VideoSample, spot: Spot): Promise<Float32Array> {
    const { ctx, work } = this;
    const crop = this.person.crop(spot);
    const zoom = INPUT.width / crop.width;
    ctx.clearRect(0, 0, INPUT.width, INPUT.height);
    sample.draw(ctx, -crop.x * zoom, -crop.y * zoom, work.width * zoom, work.height * zoom);
    const points = await this.eyes.read(ctx.getImageData(0, 0, INPUT.width, INPUT.height).data);
    for (let i = 0; i < points.length; i += 3) {
      points[i] = points[i] / zoom + crop.x;
      points[i + 1] = points[i + 1] / zoom + crop.y;
    }
    this.person.learn(points, spot);
    return points;
  }
}
