'use client';

import { useState } from 'react';
import { asksSevere, type Draft } from '../../lib/nutriplan/draft';
import OptionList from '../planner/OptionList';
import { PRIMARY } from './Field';
import * as O from './options';
import { reveal } from './SafetyStep';

const QUESTION = '¿Has tenido una reacción grave, o te recetaron adrenalina?';

interface AllergyStepProps {
  draft: Draft;
  onChange: (patch: Draft) => void;
  /** Se abrió algo debajo. */
  onOpen: () => void;
  onNext: () => void;
}

/** Sus alergias y, si no es solo lactosa, si alguna ha sido grave: entonces no hay menú. */
export default function AllergyStep({ draft, onChange, onOpen, onNext }: AllergyStepProps) {
  const [tried, setTried] = useState(false);
  const list = draft.allergens ?? [];
  const severe = asksSevere(list);
  const missing = severe && draft.noMenu === undefined;

  return (
    <>
      <OptionList
        label={O.QUESTIONS.allergens.title}
        options={O.ALLERGENS}
        selected={list}
        onSelect={(value) => {
          const allergens = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
          const asks = asksSevere(allergens);
          if (asks && !severe) onOpen();
          setTried(false);
          // Sin alergia la respuesta ya no vale: con otra se vuelve a preguntar.
          const more = allergens.length > list.length;
          // Con una alergia más, el «No» de antes ya no dice si esta ha sido grave.
          onChange({ allergens, ...((!asks || (more && draft.noMenu === false)) && { noMenu: undefined }) });
        }}
      />
      {severe && (
        <div ref={reveal} className="flex scroll-mb-44 scroll-mt-20 flex-col gap-2">
          <p className="text-base font-semibold text-text">{QUESTION}</p>
          <OptionList
            label={QUESTION}
            options={O.YES_NO}
            columns={2}
            selected={draft.noMenu === undefined ? null : draft.noMenu ? 'yes' : 'no'}
            onSelect={(value) => {
              onOpen();
              onChange({ noMenu: value === 'yes' });
            }}
          />
          {draft.noMenu && (
            <p ref={reveal} role="status" className="scroll-mb-44 scroll-mt-20 rounded-lg bg-accent-soft p-4 text-base text-text">
              Tu plan irá sin menú ni recetas: tendrás tus metas y eliges alimentos que ya sabes seguros.
            </p>
          )}
        </div>
      )}
      <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] flex flex-col gap-2 bg-bg py-2">
        {tried && missing && (
          <p role="alert" className="text-sm text-danger">
            Dime si has tenido una reacción grave.
          </p>
        )}
        <button type="button" onClick={() => (missing ? setTried(true) : onNext())} className={PRIMARY}>
          {list.length ? 'Siguiente' : 'Ninguna'}
        </button>
      </div>
    </>
  );
}
