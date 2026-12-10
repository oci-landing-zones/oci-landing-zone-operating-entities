import { useLayoutEffect, useRef, useState } from 'react';

export default function EditableDesignTitle({ name, onRename }: {
  name: string;
  onRename: (name: string) => void;
}) {
  const [initialEditName, setInitialEditName] = useState<string | null>(null);
  const editing = initialEditName !== null;
  const button = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (!editing && restoreFocus.current) {
      button.current?.focus();
      restoreFocus.current = false;
    }
  }, [editing]);

  return <h1 className="studio-design-title" aria-label={name}>
    {editing ? <input
      autoFocus required aria-label="Design name" defaultValue={initialEditName}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => {
        const next = event.currentTarget.value.trim();
        if (next && next !== initialEditName && next !== name) onRename(next);
        setInitialEditName(null);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
        event.preventDefault();
        const input = event.currentTarget;
        if (event.key === 'Escape') input.value = name;
        if (!input.value.trim()) {
          input.setCustomValidity('Enter a design name.');
          input.reportValidity();
          return;
        }
        restoreFocus.current = true;
        input.blur();
      }}
      onInput={(event) => event.currentTarget.setCustomValidity('')}
    /> : <button ref={button} type="button" aria-label={`Rename design: ${name}`}
      title="Rename design" onClick={() => setInitialEditName(name)}>
      <span>{name}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m14.5 5.5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z" />
      </svg>
    </button>}
  </h1>;
}
