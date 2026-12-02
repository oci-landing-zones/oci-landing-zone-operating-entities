import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import WizardStepper, { WIZARD_STEPS } from './WizardStepper';

it('places Observability immediately before the final Review', () => {
  const labels = ['Foundation', 'IAM', 'Security', 'Hub Network', 'Projects', 'Platforms', 'Governance', 'Observability', 'Review'];
  expect(WIZARD_STEPS).toEqual(labels.map((label, index) => ({ id: index + 1, label })));
  const html = renderToStaticMarkup(<WizardStepper active={8} onSelect={() => {}} />);
  expect(html).toMatch(/aria-current="step"[^>]*>[\s\S]*?Observability/);
});
