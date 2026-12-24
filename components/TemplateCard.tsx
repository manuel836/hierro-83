'use client';

import Link from 'next/link';
import { useState } from 'react';
import { supersetBlocks, supersetLabel } from '../lib/templates/draft';
import {
  exerciseCountText,
  formatTemplateExercise,
  templateSummary,
} from '../lib/templates/summary';
import type { TemplateDetail } from '../lib/templates/types';

interface TemplateCardProps {
  template: TemplateDetail;
  onDuplicate?: (id: string) => void;
  onDelete?: (id: string) => void;
  onStart?: (id: string) => void;
}

/**
 * TemplateCard — tarjeta de plantilla (S12, T2).
 * Nombre, carpeta, nº de ejercicios o "Sin ejercicios" (estado
 * empty, nunca un error), ejercicios con objetivos, y acciones:
 * empezar, editar, duplicar y borrar con confirmación en dos pasos
 * ("Borrar" -> "Confirmar borrado" + "Cancelar"). Solo clases
 * de tokens de DESIGN.md, sin valores crudos.
 */
export default function TemplateCard({
  template,
  onDuplicate,
  onDelete,
  onStart,
}: TemplateCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const sorted = [...template.exercises].sort(
    (a, b) => a.position - b.position,
  );

  let supersets = 0;
  const blocks = supersetBlocks(sorted).map((block) => ({
    block,
    label: block.length > 1 ? supersetLabel(supersets++) : null,
  }));

  function handleDelete() {
    if (!onDelete || !template.id) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setConfirmingDelete(false);
    onDelete(template.id);
  }

  return (
    <article
      aria-label={templateSummary(template)}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold text-text">{template.name}</h3>
        {template.folder && (
          <span className="w-fit rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted">
            {template.folder}
          </span>
        )}
        <p className="text-sm text-muted">
          {exerciseCountText(template.exercises.length)}
        </p>
      </div>

      {template.exercises.length === 0 ? (
        <p className="rounded-lg bg-surface-muted p-4 text-base text-text">
          Sin ejercicios
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {blocks.map(({ block, label }) => (
            <li
              key={block[0].id ?? block[0].exercise_id}
              className={
                label
                  ? 'flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-2'
                  : undefined
              }
            >
              {label && (
                <p className="text-xs font-semibold text-muted">{label}</p>
              )}
              {block.map((exercise) => (
                <p
                  key={exercise.id ?? exercise.exercise_id}
                  className="break-words text-base text-text"
                >
                  {formatTemplateExercise(exercise)}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        {onStart && template.id && (
          <button
            type="button"
            onClick={() => onStart(template.id!)}
            className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Empezar
          </button>
        )}
        {template.id && (
          <Link
            href={`/entreno/rutinas/${template.id}`}
            className="flex h-12 items-center rounded-md border border-border bg-surface px-5 text-sm font-semibold text-text"
          >
            Editar
          </Link>
        )}
        {onDuplicate && template.id && (
          <button
            type="button"
            onClick={() => onDuplicate(template.id!)}
            className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
          >
            Duplicar
          </button>
        )}
        {onDelete && template.id && (
          <>
            <button
              type="button"
              onClick={handleDelete}
              className={`h-12 rounded-md px-5 text-sm font-semibold ${
                confirmingDelete
                  ? 'bg-danger text-on-accent'
                  : 'bg-surface text-danger'
              }`}
            >
              {confirmingDelete ? 'Confirmar borrado' : 'Borrar'}
            </button>
            {confirmingDelete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
              >
                Cancelar
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
