import { useEffect, useState } from 'react';
import { CUSTOM_DRINK_KEY, DRINK_GROUPS, DRINK_TYPES, ML_PER_OZ, standardDrinks } from '@shared/drinks.js';
import type { NewDrink } from '@shared/types.js';
import { formatOzAbv, formatStandardDrinks } from '../lib/format.js';

interface AddDrinkProps {
  /** Returns the new drink's client id, or null if it was refused. */
  onAdd: (drink: NewDrink) => string | null;
  onUndo: (clientId: string) => void;
}

const BACKDATE_OPTIONS = [
  { label: 'Now', minutes: 0 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '1 hr', minutes: 60 },
];

export function AddDrink({ onAdd, onUndo }: AddDrinkProps) {
  /**
   * The drink picked but not yet logged. A long list scrolled with a thumb
   * catches stray taps, so a tap only picks; logging takes the button that
   * then opens under the row.
   */
  const [selected, setSelected] = useState<string | null>(null);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [showCustom, setShowCustom] = useState(false);
  const [ounces, setOunces] = useState('12');
  const [abvPercent, setAbvPercent] = useState('5');
  /** "Logged Beer" confirmation: in a list, a tap otherwise gives no feedback. */
  const [logged, setLogged] = useState<{ text: string; clientId: string | null } | null>(null);

  useEffect(() => {
    if (!logged) return;
    const timer = window.setTimeout(() => setLogged(null), 6000);
    return () => window.clearTimeout(timer);
  }, [logged]);

  const consumedAt = () => Date.now() - minutesAgo * 60_000;

  const customVolumeMl = Number(ounces) * ML_PER_OZ;
  const customAbv = Number(abvPercent) / 100;
  const customStandard = standardDrinks(customVolumeMl, customAbv);

  function addPreset(kind: string, label: string) {
    const clientId = onAdd({ kind, consumedAt: consumedAt() });
    setLogged({
      text: minutesAgo === 0 ? `Logged ${label}` : `Logged ${label}, ${minutesAgo} min ago`,
      clientId,
    });
    setMinutesAgo(0);
    setSelected(null);
  }

  function addCustom() {
    if (customStandard <= 0) return;
    const clientId = onAdd({
      kind: CUSTOM_DRINK_KEY,
      volumeMl: customVolumeMl,
      abv: customAbv,
      consumedAt: consumedAt(),
    });
    setLogged({ text: `Logged a custom drink, ${formatStandardDrinks(customStandard)} std`, clientId });
    setMinutesAgo(0);
    setShowCustom(false);
  }

  return (
    <div className="card">
      <h2>Log a Drink</h2>
      <p className="small dim">
        Tap what you're drinking. Not sure? Pick the closest match by size and strength.
      </p>

      <div className="when">
        <span className="when-label" id="when-label">
          How long ago
        </span>
        <div className="segmented" role="group" aria-labelledby="when-label">
          {BACKDATE_OPTIONS.map((option) => (
            <button
              key={option.minutes}
              aria-pressed={minutesAgo === option.minutes}
              onClick={() => setMinutesAgo(option.minutes)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {DRINK_GROUPS.map((group) => (
        <div className="drink-group" key={group.key}>
          <h3 className="drink-group-title">{group.label}</h3>
          {DRINK_TYPES.filter((type) => type.group === group.key).map((type) => (
            <div key={type.key} className={`drink-pick${selected === type.key ? ' is-selected' : ''}`}>
              <button
                className="drink-row"
                aria-pressed={selected === type.key}
                onClick={() => setSelected((current) => (current === type.key ? null : type.key))}
              >
                <span className="drink-emoji" aria-hidden="true">
                  {type.emoji}
                </span>
                <span className="drink-text">
                  <span className="drink-label">{type.label}</span>
                  <span className="drink-examples">{type.examples}</span>
                </span>
                <span className="drink-measure">
                  <span className="drink-sd">{formatStandardDrinks(standardDrinks(type.volumeMl, type.abv))} std</span>
                  <span className="drink-pour">{formatOzAbv(type.volumeMl, type.abv)}</span>
                </span>
              </button>
              {selected === type.key && (
                <div className="drink-confirm">
                  <button className="btn btn-brass" onClick={() => addPreset(type.key, type.label)}>
                    Log {type.label}
                    {minutesAgo > 0 && `, ${minutesAgo} min ago`}
                  </button>
                  <button className="btn btn-quiet" onClick={() => setSelected(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      <div className="drink-custom">
        <button
          className="drink-row"
          aria-expanded={showCustom}
          onClick={() => {
            setSelected(null);
            setShowCustom((open) => !open);
          }}
        >
          <span className="drink-emoji" aria-hidden="true">
            ➕
          </span>
          <span className="drink-text">
            <span className="drink-label">Custom</span>
            <span className="drink-examples">
              enter the size and ABV: a pint, a double, a strong craft beer
            </span>
          </span>
          <span className="drink-measure">
            <span className="drink-pour">{showCustom ? 'Close' : 'Enter'}</span>
          </span>
        </button>
      </div>

      {showCustom && (
        <div className="stack" style={{ marginTop: '0.75rem' }}>
          <div className="row">
            <label className="field" style={{ flex: 1 }}>
              <span>Ounces</span>
              <input
                type="number"
                inputMode="decimal"
                min="0.5"
                step="0.5"
                value={ounces}
                onChange={(event) => setOunces(event.target.value)}
              />
            </label>
            <label className="field" style={{ flex: 1 }}>
              <span>ABV %</span>
              <input
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                value={abvPercent}
                onChange={(event) => setAbvPercent(event.target.value)}
              />
            </label>
          </div>
          <button className="btn btn-primary btn-full" onClick={addCustom} disabled={customStandard <= 0}>
            Add {customStandard > 0 ? `${formatStandardDrinks(customStandard)} std drinks` : 'drink'}
          </button>
        </div>
      )}

      <div className={`logged${logged ? ' is-shown' : ''}`} role="status">
        <span>{logged?.text}</span>
        {logged?.clientId && (
          <button
            className="logged-undo"
            onClick={() => {
              onUndo(logged.clientId!);
              setLogged(null);
            }}
          >
            Undo
          </button>
        )}
      </div>

    </div>
  );
}
