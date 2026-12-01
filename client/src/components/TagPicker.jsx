import { useState } from 'react';
import { Plus, X } from 'lucide-react';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

// withLevel=true: items are [{ name, level }]; otherwise items are strings.
export default function TagPicker({ label, hint, presets, items, onChange, withLevel = false, customPlaceholder }) {
  const [draft, setDraft] = useState('');
  const nameOf = (i) => (withLevel ? i.name : i);
  const has = (name) => items.some((i) => nameOf(i).toLowerCase() === name.toLowerCase());

  const add = (raw) => {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 50 || has(name)) return;
    onChange([...items, withLevel ? { name, level: '' } : name]);
  };
  const remove = (name) => onChange(items.filter((i) => nameOf(i).toLowerCase() !== name.toLowerCase()));
  const toggle = (name) => (has(name) ? remove(name) : add(name));
  const setLevel = (name, level) => onChange(items.map((i) => (i.name === name ? { ...i, level } : i)));

  const submitDraft = () => { add(draft); setDraft(''); };
  const onKeyDown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submitDraft(); } };

  const custom = items.filter((i) => !presets.some((p) => p.toLowerCase() === nameOf(i).toLowerCase()));

  return (
    <fieldset className="picker">
      <legend>{label}</legend>
      {hint && <p className="muted small">{hint}</p>}

      <div className="chips" role="group" aria-label={`${label} suggestions`}>
        {presets.map((p) => (
          <button type="button" key={p} className={`chip ${has(p) ? 'on' : ''}`} aria-pressed={has(p)} onClick={() => toggle(p)}>{p}</button>
        ))}
      </div>

      <div className="add-row">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} maxLength={50}
          placeholder={customPlaceholder || 'Add your own'} aria-label={`Add custom ${label.toLowerCase()}`} />
        <button type="button" className="btn ghost" onClick={submitDraft} disabled={!draft.trim()}><Plus size={16} /> Add</button>
      </div>

      {withLevel && items.length > 0 && (
        <ul className="leveled">
          {items.map((i) => (
            <li key={i.name}>
              <span>{i.name}</span>
              <select value={i.level} onChange={(e) => setLevel(i.name, e.target.value)} aria-label={`Proficiency for ${i.name}`} className={i.level ? '' : 'unset'}>
                <option value="" disabled>Select level</option>
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
              <button type="button" className="icon-btn" onClick={() => remove(i.name)} aria-label={`Remove ${i.name}`}><X size={16} /></button>
            </li>
          ))}
        </ul>
      )}

      {!withLevel && custom.length > 0 && (
        <ul className="tags">
          {custom.map((t) => (
            <li key={t}>{t}<button type="button" className="icon-btn" onClick={() => remove(t)} aria-label={`Remove ${t}`}><X size={14} /></button></li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
