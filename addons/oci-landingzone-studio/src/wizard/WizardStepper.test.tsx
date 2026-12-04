import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import WizardStepper, { WIZARD_STEPS } from './WizardStepper';

it('orders the seven wizard sections from Foundation to Review', () => {
  const labels = ['Foundation', 'Security', 'Hub Network', 'Projects', 'Platforms', 'Governance', 'Review'];
  expect(WIZARD_STEPS).toEqual(labels.map((label, index) => ({ id: index + 1, label })));
});

it.each([[2, 'Security'], [6, 'Governance'], [7, 'Review']] as const)('marks only step %i (%s) as current', (active, label) => {
  const html = renderToStaticMarkup(<WizardStepper active={active} onSelect={() => {}} />);
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  expect(buttons).toHaveLength(7);
  const current = buttons.filter((button) => button.includes('aria-current="step"'));
  expect(current).toHaveLength(1);
  expect(current[0]).toContain(`>${active}</span>${label}</button>`);
});
