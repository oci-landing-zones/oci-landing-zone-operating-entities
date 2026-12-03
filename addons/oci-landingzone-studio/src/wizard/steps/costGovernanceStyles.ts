import type { CSSProperties } from 'react';
import { oracle } from '../../theme';
import { s as form } from './networkEditorStyles';

export const governanceButtons = {
  add: form.addBtn,
  edit: { ...form.addBtn, background: oracle.surface, color: oracle.redDark, padding: '9px 0', width: '100%' },
  remove: { width: 44, height: 44, flexShrink: 0 },
  cancel: { ...form.addBtn, background: oracle.surface, color: oracle.text },
} satisfies Record<string, CSSProperties>;

/** Keep CSS-based Governance surfaces on the same palette as the wizard forms. */
export const governanceTheme = {
  '--oracle-border': oracle.border,
  '--oracle-border-strong': oracle.borderStrong,
  '--oracle-text': oracle.text,
  '--oracle-text-muted': oracle.textMuted,
  '--oracle-white': oracle.surface,
  '--governance-surface-alt': oracle.surfaceAlt,
  '--governance-red-dark': oracle.redDark,
} as CSSProperties;
