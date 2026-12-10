import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import WizardStepper, { WIZARD_STEPS } from './WizardStepper';
import { WIZARD_STEP } from './wizardSteps';

const steps = [
  [WIZARD_STEP.foundation, 'Foundations'],
  [WIZARD_STEP.network, 'Hub Network'],
  [WIZARD_STEP.projects, 'Projects'],
  [WIZARD_STEP.platforms, 'Platforms'],
  [WIZARD_STEP.review, 'Review'],
] as const;

it('orders the five main wizard steps from Foundations to Review', () => {
  expect(WIZARD_STEPS.map(({ id, label }) => [id, label])).toEqual(steps);
});

it.each(steps)('marks the selected step %i (%s) and numbers the visible steps consecutively', (active, label) => {
  const html = renderToStaticMarkup(<WizardStepper active={active} onSelect={() => {}} />);
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  expect(buttons).toHaveLength(steps.length);
  steps.forEach(([, stepLabel], index) => {
    expect(buttons[index]).toContain(`>${index + 1}</span>${stepLabel}</button>`);
    expect(buttons[index].includes('aria-current="step"')).toBe(stepLabel === label);
  });
});
