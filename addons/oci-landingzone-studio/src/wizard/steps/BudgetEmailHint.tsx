import FieldError from '../../components/FieldError';
import { s } from './networkEditorStyles';

const guidance = 'Enter one or more email addresses for budget alerts, separated by commas.';

export default function BudgetEmailHint({ fieldId, invalid }: { fieldId: string; invalid: boolean }) {
  return invalid
    ? <FieldError id={`${fieldId}-error`} error={guidance} />
    : <p id={`${fieldId}-help`} style={s.help}>{guidance}</p>;
}
