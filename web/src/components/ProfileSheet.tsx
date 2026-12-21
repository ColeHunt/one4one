import { useState } from 'react';
import { MEMBER_COLORS } from '@shared/colors.js';
import type { Member, ProfilePatch, Sex } from '@shared/types.js';

interface ProfileSheetProps {
  me: Member;
  /** Everyone at the table, to show which colours are already taken. */
  members: Member[];
  onSave: (patch: ProfilePatch) => void;
  onClose: () => void;
}

const KG_PER_LB = 0.453592;
const CM_PER_IN = 2.54;

export function ProfileSheet({ me, members, onSave, onClose }: ProfileSheetProps) {
  const [name, setName] = useState(me.name);
  const [color, setColor] = useState(me.color.toLowerCase());
  const holderOf = new Map(
    members.filter((member) => member.id !== me.id).map((member) => [member.color.toLowerCase(), member.name]),
  );
  const [unit, setUnit] = useState<'kg' | 'lb'>('lb');
  const [weight, setWeight] = useState(
    me.weightKg == null ? '' : String(Math.round(me.weightKg / KG_PER_LB)),
  );
  const [sex, setSex] = useState<Sex>(me.sex);
  // Height follows the weight unit: feet and inches with lb, centimetres with kg.
  const totalInches = me.heightCm == null ? null : Math.round(me.heightCm / CM_PER_IN);
  const [feet, setFeet] = useState(totalInches == null ? '' : String(Math.floor(totalInches / 12)));
  const [inches, setInches] = useState(totalInches == null ? '' : String(totalInches % 12));
  const [cm, setCm] = useState(me.heightCm == null ? '' : String(Math.round(me.heightCm)));
  const [age, setAge] = useState(me.ageYears == null ? '' : String(me.ageYears));
  const [shareBac, setShareBac] = useState(me.shareBac);

  function changeUnit(next: 'kg' | 'lb') {
    if (next === unit) return;
    const value = Number(weight);
    if (Number.isFinite(value) && value > 0) {
      setWeight(String(Math.round(next === 'kg' ? value * KG_PER_LB : value / KG_PER_LB)));
    }
    const height = heightCm();
    if (height != null) {
      const total = Math.round(height / CM_PER_IN);
      setCm(String(Math.round(height)));
      setFeet(String(Math.floor(total / 12)));
      setInches(String(total % 12));
    }
    setUnit(next);
  }

  function heightCm(): number | null {
    if (unit === 'kg') {
      const value = Number(cm);
      return cm.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
    }
    const ft = Number(feet || 0);
    const inch = Number(inches || 0);
    if (!Number.isFinite(ft) || !Number.isFinite(inch) || (feet.trim() === '' && inches.trim() === '')) return null;
    const total = ft * 12 + inch;
    return total > 0 ? total * CM_PER_IN : null;
  }

  function save() {
    const enteredAge = Number(age);
    const ageYears = age.trim() !== '' && Number.isFinite(enteredAge) && enteredAge > 0 ? enteredAge : null;
    const entered = Number(weight);
    const weightKg =
      Number.isFinite(entered) && entered > 0
        ? unit === 'kg'
          ? entered
          : entered * KG_PER_LB
        : null;
    onSave({
      name: name.trim() || 'Someone',
      ...(color !== me.color.toLowerCase() && { color }),
      weightKg, sex, heightCm: heightCm(), ageYears, shareBac });
    onClose();
  }

  return (
    <div
      className="sheet-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Your settings"
    >
      <div className="sheet stack" onClick={(event) => event.stopPropagation()}>
        <div className="row between">
          <strong>Your Settings</strong>
          <button className="btn btn-ghost" style={{ minHeight: 36 }} onClick={onClose}>
            Close
          </button>
        </div>

        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={24} />
        </label>

        <div className="field">
          <span>Your colour</span>
          <div className="color-grid" role="radiogroup" aria-label="Your colour">
            {MEMBER_COLORS.map((option) => {
              const holder = holderOf.get(option);
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={color === option}
                  aria-label={holder ? `Taken by ${holder}` : `Colour ${MEMBER_COLORS.indexOf(option) + 1}`}
                  title={holder ? `${holder} has this one` : undefined}
                  disabled={holder != null}
                  className="color-option"
                  style={{ background: option }}
                  onClick={() => setColor(option)}
                />
              );
            })}
          </div>
          <span className="tiny muted">Faded ones are taken by someone else at the table.</span>
        </div>

        <div className="field">
          <span>Body weight (only used for the BAC estimate)</span>
          <div className="row">
            <input
              type="number"
              inputMode="numeric"
              min="1"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              placeholder="Optional"
            />
            <div className="segmented" style={{ flex: 'none' }}>
              <button aria-pressed={unit === 'lb'} onClick={() => changeUnit('lb')}>
                lb
              </button>
              <button aria-pressed={unit === 'kg'} onClick={() => changeUnit('kg')}>
                kg
              </button>
            </div>
          </div>
        </div>

        <div className="field">
          <span>Body type used by the formula</span>
          <div className="segmented">
            <button aria-pressed={sex === 'male'} onClick={() => setSex('male')}>
              Male
            </button>
            <button aria-pressed={sex === 'female'} onClick={() => setSex('female')}>
              Female
            </button>
            <button aria-pressed={sex === 'unspecified'} onClick={() => setSex('unspecified')}>
              Neither
            </button>
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>
            The Widmark formula uses a body-water ratio that differs on average between male and
            female bodies. "Neither" uses a value in between.
          </p>
        </div>

        <div className="field">
          <span>Height and age (optional, for a closer estimate)</span>
          <div className="row">
            {unit === 'lb' ? (
              <>
                <input
                  type="number"
                  inputMode="numeric"
                  min="4"
                  max="7"
                  value={feet}
                  onChange={(event) => setFeet(event.target.value)}
                  placeholder="ft"
                  aria-label="Height, feet"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="11"
                  value={inches}
                  onChange={(event) => setInches(event.target.value)}
                  placeholder="in"
                  aria-label="Height, inches"
                />
              </>
            ) : (
              <input
                type="number"
                inputMode="numeric"
                min="120"
                max="230"
                value={cm}
                onChange={(event) => setCm(event.target.value)}
                placeholder="cm"
                aria-label="Height, centimetres"
              />
            )}
            <input
              type="number"
              inputMode="numeric"
              min="18"
              max="100"
              value={age}
              onChange={(event) => setAge(event.target.value)}
              placeholder="age"
              aria-label="Age in years"
            />
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>
            Height and age estimate how much of your body is water, which is where alcohol
            spreads. Without them the estimate uses an average for your weight.
          </p>
        </div>

        <label className="row between" style={{ gap: '1rem' }}>
          <span>
            Share my estimate with the room
            <br />
            <span className="tiny muted">
              Off means others still see your counts, but not your BAC estimate, and your weight,
              height and age are never sent to their devices.
            </span>
          </span>
          <input
            type="checkbox"
            checked={shareBac}
            onChange={(event) => setShareBac(event.target.checked)}
            style={{ width: 'auto', flex: 'none' }}
          />
        </label>

        <button className="btn btn-primary btn-full" onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}
