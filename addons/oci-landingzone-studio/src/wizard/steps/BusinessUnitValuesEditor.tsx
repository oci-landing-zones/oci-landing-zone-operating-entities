import { useId, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import DeleteButton from '../../components/DeleteButton';
import { governanceButtons } from './costGovernanceStyles';
import { s as form } from './networkEditorStyles';
import FieldError from '../../components/FieldError';
import { parseTagValues } from '../../services/costGovernance';

interface BusinessUnitValuesEditorProps {
  values: string[];
  disabled: boolean;
  renderCostCenters: (unit: string) => ReactNode;
  onChange: (values: string[]) => void;
}

export default function BusinessUnitValuesEditor({ values, disabled, renderCostCenters, onChange }: BusinessUnitValuesEditorProps) {
  const inputId = useId();
  const [entry, setEntry] = useState<{ unit: string | null } | null>(null);
  const editing = entry?.unit ?? null;
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const errorId = `${inputId}-error`;

  function resetEntry() {
    setEntry(null);
    setDraft('');
    setError('');
  }

  function openEntry(unit: string | null) {
    setEntry({ unit });
    setDraft(unit ?? '');
    setError('');
  }

  function save() {
    const [value] = parseTagValues(draft);
    if (!value || /[,\r\n]/.test(draft)) {
      setError('Enter one business unit name.');
      return;
    }
    if (value !== editing && values.includes(value)) {
      setError('This business unit already exists.');
      return;
    }
    if (editing !== value) {
      onChange(editing === null ? [...values, value] : values.map((unit) => unit === editing ? value : unit));
    }
    resetEntry();
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text/plain');
    if (!/[,\r\n]/.test(pasted)) return;
    event.preventDefault();

    const units = parseTagValues(pasted);
    if (editing !== null || !units.length) {
      setError('Enter one business unit name.');
      return;
    }
    const additions = units.filter((unit) => !values.includes(unit));
    if (!additions.length) {
      setError('This business unit already exists.');
      return;
    }
    onChange([...values, ...additions]);
    setError('');
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      resetEntry();
    }
  }

  const editor = <>
    <label htmlFor={inputId}>{editing === null ? 'New business unit' : `Rename business unit ${editing}`}</label>
    <div className="business-unit-entry">
      <input key={editing ?? ''} id={inputId} autoFocus style={form.input} data-governance-value-entry="" value={draft}
        aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
        onChange={(event) => { setDraft(event.target.value); setError(''); }} onKeyDown={handleKey} onPaste={handlePaste} />
      <button type="button" aria-label={editing === null ? 'Add' : 'Save business unit'} style={governanceButtons.add}
        onClick={save}>{editing === null ? 'Add' : 'Save'}</button>
      <button type="button" aria-label={editing === null ? 'Cancel' : 'Cancel edit'} style={governanceButtons.cancel}
        onClick={resetEntry}>Cancel</button>
    </div>
    <FieldError id={errorId} error={error} />
  </>;

  return <div className="business-unit-editor">
    <ul className="business-unit-rows" aria-label="Business units">
      {values.map((unit) => <li key={unit}>
        {!disabled && editing === unit ? editor : <div className="cost-center-actions">
          {disabled ? <span className="business-unit-name" style={form.input}>{unit}</span> :
            <button type="button" className="business-unit-name" style={form.input} aria-label={`Rename ${unit}`}
              onClick={() => openEntry(unit)}>{unit}</button>}
          {!disabled && <>
            <button type="button" aria-label={`Edit business unit ${unit}`} style={governanceButtons.edit}
              onClick={() => openEntry(unit)}>Edit</button>
            <DeleteButton label={`Remove business unit ${unit}`} style={governanceButtons.remove}
              onClick={() => onChange(values.filter((value) => value !== unit))} />
          </>}
        </div>}
        {renderCostCenters(unit)}
      </li>)}
    </ul>
    {!values.length && <span className="business-unit-empty">No business units</span>}
    {!disabled && (entry?.unit === null ? editor :
      <button type="button" className="cost-tag-add" style={governanceButtons.add} onClick={() => openEntry(null)}>Add business unit</button>)}
  </div>;
}
