'use client';

import { useRef, useState } from 'react';
import BottomSheet from '../BottomSheet';
import OptionList from '../planner/OptionList';
import { CITIES } from '../../lib/market/cities';
import { STORES, STORE_ORDER, type ShopPrefs, type StoreId } from '../../lib/market/types';

interface StorePrefsSheetProps {
  prefs: ShopPrefs;
  onClose: () => void;
  onSaved: (prefs: ShopPrefs) => void;
}

const HEADING = 'text-sm font-semibold text-muted';

/** A qué tiendas va, cuántas paradas acepta y en qué ciudad. */
export default function StorePrefsSheet({ prefs, onClose, onSaved }: StorePrefsSheetProps) {
  const [draft, setDraft] = useState(prefs);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const set = (change: Partial<ShopPrefs>) => setDraft((d) => ({ ...d, ...change }));

  function toggle(store: StoreId) {
    const on = draft.stores.includes(store);
    if (on && draft.stores.length === 1) {
      setError('Deja al menos una tienda.');
      return;
    }
    setError('');
    set({ stores: STORE_ORDER.filter((s) => (s === store ? !on : draft.stores.includes(s))) });
  }

  async function save() {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/market', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      if (res.ok) {
        onSaved(((await res.json()) as { prefs: ShopPrefs }).prefs);
        return;
      }
      setError('No se pudieron guardar tus tiendas. Inténtalo otra vez.');
    } catch {
      setError('Sin conexión: no se guardó. Inténtalo cuando vuelva la señal.');
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return (
    <BottomSheet open title="Mis tiendas" onClose={onClose}>
      <div className="flex flex-col gap-3 pt-3">
        <h3 className={HEADING}>Tiendas a las que vas</h3>
        <OptionList
          label="Tiendas a las que vas"
          columns={2}
          options={STORE_ORDER.map((value) => ({ value, label: STORES[value] }))}
          selected={draft.stores}
          onSelect={toggle}
        />
        <h3 className={HEADING}>Paradas como máximo</h3>
        <OptionList
          label="Paradas como máximo"
          columns={2}
          options={[1, 2, 3].map((value) => ({ value, label: String(value) }))}
          selected={draft.maxStops}
          onSelect={(value) => set({ maxStops: value as ShopPrefs['maxStops'] })}
        />
        <h3 className={HEADING}>Otra parada vale la pena si ahorras</h3>
        <OptionList
          label="Ahorro mínimo"
          columns={2}
          options={[0, 50, 100, 200].map((value) => ({ value, label: `$${value}` }))}
          selected={draft.minSaving}
          onSelect={(value) => set({ minSaving: value })}
        />
        <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
          Ciudad
          <select
            value={draft.city ?? ''}
            onChange={(e) => set({ city: e.target.value || null })}
            className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base font-normal text-text"
          >
            <option value="">Mi ciudad no está: estimar</option>
            {CITIES.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button
          type="button"
          onClick={() => void save()}
          disabled={sending}
          className="min-h-[3.5rem] rounded-md bg-accent px-3 text-base font-semibold text-on-accent disabled:opacity-50"
        >
          {sending ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </BottomSheet>
  );
}
