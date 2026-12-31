'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  fit,
  markAt,
  moveMark,
  toImage,
  type Mark,
  type Point,
  type Size,
} from '../../lib/technique/view';
import { drawDisc } from './drawDisc';

/** Radio del anillo, sobre el lado corto de la vista. */
const RING = 0.36;
/** Alto del disco al primer toque, sobre el lado largo de la imagen. */
const FIRST_RY = 0.1;
/** Si el dedo se movió más que esto, no fue un toque. */
const TAP_SLOP = 10;

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

interface DiscView {
  bitmap: ImageBitmap;
  image: Size;
  mark: Mark | null;
  ratio: number;
  zoomed: boolean;
  /** El anillo aún no se ajusta: el temblor de un toque no cuenta como moverlo. */
  unset: boolean;
  onMark: (change: (mark: Mark | null) => Mark) => void;
  onZoom: () => void;
  /** Un toque en la imagen completa, en pixeles de trabajo. */
  onTap: (point: Point, firstRy: number) => void;
}

/** El lienzo donde se marca el disco: lo pinta y atiende dedos y teclado. */
export function useDiscView({ bitmap, image, mark, ratio, zoomed, unset, onMark, onZoom, onTap }: DiscView) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const tap = useRef<Point | null>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const full = size && fit(size.width, size.height, image.width, image.height);
  const ringRadius = size ? RING * Math.min(size.width, size.height) : 0;

  useEffect(() => {
    if (!canvas.current || !full) return;
    drawDisc(canvas.current, { bitmap, image, full, mark, ratio, zoomed, ringRadius });
  });

  const local = (event: PointerEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const firstRy = FIRST_RY * Math.max(image.width, image.height);

  function move(from: Point, to: Point, factor: number) {
    if (!full) return;
    onMark((current) =>
      moveMark(full, current ?? markAt({ x: 0, y: 0 }, firstRy, image), ringRadius, from, to, factor, image),
    );
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    const point = local(event);
    pointers.current.set(event.pointerId, point);
    tap.current = pointers.current.size === 1 ? point : null;
    if (zoomed) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const after = local(event);
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, after);
    if (tap.current && gap(tap.current, after) > TAP_SLOP) tap.current = null;
    if (!zoomed || (unset && tap.current)) return;
    if (!other) move(before, after, 1);
    else {
      const spread = gap(before, other);
      move(middle(before, other), middle(after, other), spread > 0 ? gap(after, other) / spread : 1);
    }
  }

  function onPointerUp(event: PointerEvent) {
    pointers.current.delete(event.pointerId);
    if (!tap.current || zoomed || !full) return;
    const point = toImage(full, tap.current.x, tap.current.y);
    tap.current = null;
    onTap(point, firstRy);
  }

  function onPointerCancel(event: PointerEvent) {
    pointers.current.delete(event.pointerId);
    tap.current = null;
  }

  function onKeyDown(event: KeyboardEvent) {
    const arrow = ARROWS[event.key];
    if (!arrow && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!zoomed || !mark) {
      onMark((current) => current ?? markAt({ x: image.width / 2, y: image.height / 2 }, firstRy, image));
      onZoom();
    } else if (arrow && full) {
      const step = event.shiftKey ? 10 : 2;
      const center = { x: full.width / 2, y: full.height / 2 };
      move(center, { x: center.x + arrow.x * step, y: center.y + arrow.y * step }, 1);
    }
  }

  return {
    canvas,
    /** Cuánto se ve de cerca, comparado con la imagen completa. */
    times: full && mark ? ringRadius / mark.ry / full.scale : 1,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown },
  };
}
