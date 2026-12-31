'use client';

import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';

/** Si cambia a quién se manda o qué se manda, cambia también `AI_NOTICE` (lib/ai/store.ts). */
const PROMISES = [
  'Lo que escribas aquí, o la foto de tu comida, de precios o de una etiqueta, se manda a Google, que corre la IA. Si Google falla, a Cloudflare.',
  'De tu video de técnica van unas imágenes, solo si lo pides, con tus medidas de esa serie. Van a Google, nunca a Cloudflare, y puede salir quien esté cerca de ti.',
  'Si buscas precios en internet, van los ingredientes de esa comida de tu menú y el nombre de tus tiendas.',
  'No van tu nombre ni tu correo. En las dudas sí van tu meta, tu plan y tu rutina, y para explicarte tu plan, sus números; en la comida, los alimentos que tú creaste y se parezcan a lo que escribes.',
  'Ninguna entrena con ello. Google lo guarda 55 días, por si alguien abusa del servicio; Cloudflare y la app no lo guardan.',
  'Puede equivocarse: nada se anota sin que tú lo revises.',
];

interface AiNoticeProps {
  sending: boolean;
  onAccept: () => void;
  /** «Ahora no»; sin esto, el botón no sale. */
  onDecline?: () => void;
  /** Apareció al tocar algo: que el lector de pantalla empiece aquí. */
  focus?: boolean;
  /** Entre el aviso y los botones. */
  children?: ReactNode;
}

/** Qué se manda, a quién y con qué condiciones, antes de encender la IA. */
export default function AiNotice({ sending, onAccept, onDecline, focus, children }: AiNoticeProps) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  return (
    <section aria-labelledby="ai-consent" className="flex flex-col gap-4 pt-2">
      <div className="flex items-center gap-3">
        <ShieldCheck aria-hidden="true" className="h-7 w-7 shrink-0 text-accent" />
        <h3 ref={title} tabIndex={-1} id="ai-consent" className="text-xl font-bold text-text outline-none">
          Antes de usar la IA
        </h3>
      </div>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-base text-text">
        {PROMISES.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      {children}
      <button type="button" disabled={sending} onClick={onAccept} className={PRIMARY}>
        Tengo 18 años o más y acepto
      </button>
      {onDecline && (
        <button type="button" onClick={onDecline} className={SECONDARY}>
          Ahora no
        </button>
      )}
    </section>
  );
}
