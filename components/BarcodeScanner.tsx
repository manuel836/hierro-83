'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useDialog } from './useDialog';

interface BarcodeScannerProps {
  onCode: (code: string) => void;
  onClose: () => void;
}

const SCAN_EVERY_MS = 250;

/**
 * Lector de códigos con la cámara trasera. El decodificador (WASM) se
 * sirve desde la propia app, nunca desde un CDN. Siempre se puede
 * escribir el código a mano.
 */
export default function BarcodeScanner({ onCode, onClose }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState('');
  const [manual, setManual] = useState('');
  const callbacks = useRef({ onCode });
  callbacks.current = { onCode };
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialog(true, panelRef, onClose, () => closeRef.current);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem('Este navegador no permite usar la cámara. Escribe el código abajo.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
      } catch (e) {
        setProblem(
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'No hay permiso para la cámara. Actívalo en los ajustes del navegador para este sitio, o escribe el código abajo.'
            : 'No se pudo abrir la cámara. Escribe el código abajo.',
        );
        return;
      }
      const video = videoRef.current;
      if (stopped || !video) {
        stop();
        return;
      }
      try {
        video.srcObject = stream;
        await video.play();
        const { BarcodeDetector, prepareZXingModule } = await import(
          'barcode-detector/ponyfill'
        );
        prepareZXingModule({
          overrides: {
            locateFile: (path: string, prefix: string) =>
              path.endsWith('.wasm') ? '/zxing_reader.wasm' : prefix + path,
          },
        });
        const detector = new BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'],
        });
        const scan = async () => {
          if (stopped) return;
          if (video.readyState >= 2) {
            const found = await detector.detect(video);
            const code = found[0]?.rawValue;
            if (stopped) return;
            if (code && /^\d{8,14}$/.test(code)) {
              stop();
              callbacks.current.onCode(code);
              return;
            }
          }
          timer = setTimeout(() => void scan().catch(fail), SCAN_EVERY_MS);
        };
        await scan();
      } catch {
        fail();
      }
    }

    function fail() {
      if (stopped) return;
      stop();
      setProblem('No se pudo iniciar el lector. Escribe el código abajo.');
    }

    void start();
    return () => {
      stop();
    };
  }, []);

  const valid = /^\d{8,14}$/.test(manual);

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Escanear código de barras"
        className="flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-text">Escanear código</h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border-input text-text"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        {problem ? (
          <p role="alert" className="text-base text-text">
            {problem}
          </p>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              aria-label="Vista de la cámara"
              className="aspect-video w-full rounded-md bg-surface-muted object-cover"
            />
            <p className="text-sm text-muted">Centra el código de barras en la imagen.</p>
          </>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) onCode(manual);
          }}
          className="flex flex-col gap-2"
        >
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">Código a mano (8 a 14 dígitos)</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={manual}
              onChange={(e) => setManual(e.target.value.replace(/\D/g, '').slice(0, 14))}
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <button
            type="submit"
            disabled={!valid}
            className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
          >
            Buscar código
          </button>
        </form>
      </div>
    </div>
  );
}
