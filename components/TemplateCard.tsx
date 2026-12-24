'use client';

import { Copy, Pencil, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { supersetBlocks, supersetLabel } from '../lib/templates/draft';
import {
  exerciseCountText,
  formatTemplateExercise,
  templateSummary,
} from '../lib/templates/summary';
import type { TemplateDetail } from '../lib/templates/types';
import ActionMenu, { type Action } from './ActionMenu';

interface TemplateCardProps {
  template: TemplateDetail;
  onDuplicate?: (id: string) => void;
  onDelete?: (id: string) => void;
  onStart?: (id: string) => void;
}

/**
 * TemplateCard — tarjeta de plantilla (S12, T2).
 * Nombre, carpeta y resumen en dos líneas (o "Sin ejercicios", que
 * es un estado vacío, nunca un error). El detalle se despliega al
 * tocar; editar, duplicar y borrar (con confirmación) van en «⋯».
 */
export default function TemplateCard({
  template,
  onDuplicate,
  onDelete,
  onStart,
}: TemplateCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const id = template.id;

  const sorted = [...template.exercises].sort(
    (a, b) => a.position - b.position,
  );

  let supersets = 0;
  const blocks = supersetBlocks(sorted).map((block) => ({
    block,
    label: block.length > 1 ? supersetLabel(supersets++) : null,
  }));

  const names = sorted.map((ex) => ex.exercise_name ?? ex.exercise_id).join(', ');
  const summary =
    sorted.length === 0
      ? 'Sin ejercicios'
      : `${exerciseCountText(sorted.length)} · ${names}`;

  const actions: Action[] = [];
  if (id) {
    actions.push({ label: 'Editar', Icon: Pencil, href: `/entreno/rutinas/${id}` });
    if (onDuplicate) {
      actions.push({ label: 'Duplicar', Icon: Copy, onSelect: () => onDuplicate(id) });
    }
    if (onDelete) {
      actions.push({
        label: 'Borrar',
        Icon: Trash2,
        danger: true,
        onSelect: () => setConfirmingDelete(true),
      });
    }
  }

  return (
    <article
      aria-label={templateSummary(template)}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="flex min-h-12 w-full flex-col text-left"
          >
            {template.folder && (
              <span className="text-xs font-semibold text-muted">{template.folder}</span>
            )}
            <span className="break-words text-lg font-bold text-text">{template.name}</span>
            <span className="line-clamp-2 break-words text-sm text-muted">{summary}</span>
          </button>
        </h3>
        {actions.length > 0 && <ActionMenu title={template.name} actions={actions} />}
      </div>

      {expanded && sorted.length > 0 && (
        <ul className="flex flex-col gap-2 border-t border-border pt-3">
          {blocks.map(({ block, label }) => (
            <li
              key={block[0].id ?? block[0].exercise_id}
              className={
                label ? 'flex flex-col gap-1 rounded-md bg-surface-muted p-2' : undefined
              }
            >
              {label && <p className="text-xs font-semibold text-muted">{label}</p>}
              {block.map((exercise) => (
                <p
                  key={exercise.id ?? exercise.exercise_id}
                  className="break-words text-sm text-text"
                >
                  {formatTemplateExercise(exercise)}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}

      {confirmingDelete ? (
        <div role="alert" className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-sm text-text">¿Borrar esta rutina? No se puede deshacer.</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="h-12 rounded-md bg-surface-muted px-3 text-sm font-semibold text-text"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false);
                if (id) onDelete?.(id);
              }}
              className="h-12 rounded-md bg-danger px-3 text-sm font-semibold text-on-accent"
            >
              Confirmar borrado
            </button>
          </div>
        </div>
      ) : (
        onStart &&
        id && (
          <button
            type="button"
            onClick={() => onStart(id)}
            className="flex h-12 items-center justify-center gap-2 rounded-md bg-accent-soft px-5 text-sm font-semibold text-accent"
          >
            <Play aria-hidden="true" className="h-4 w-4" />
            Empezar
          </button>
        )
      )}
    </article>
  );
}
