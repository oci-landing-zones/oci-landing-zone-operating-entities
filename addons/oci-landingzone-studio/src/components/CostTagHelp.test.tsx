import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CostTagHelp from './CostTagHelp';

it.each([
  ['tag-lz-platform', ['network, security, observability, iam and governance', 'workload extensions']],
  ['tag-lz-environment', ['shared', 'prod and preprod', 'Edit environment names in Foundations → Foundation → Environments.']],
  ['tag-lz-project', ['notapplicable', 'projects configured in Studio', 'read-only']],
  ['tag-lz-owner', ['email.address@example.com', 'all tagged resources']],
  ['tag-lz-cost-center', ['CC12345', 'exactly one cost center', 'Not apply']],
  ['tag-lz-business-unit', ['IT', 'Resources inherit their business unit from their cost center.',
    'Each business unit needs at least one cost center. Each cost center belongs to only one business unit.']],
] as const)('links %s and its help button to a named dialog with assignment guidance', (name, guidance) => {
  const html = renderToStaticMarkup(<CostTagHelp name={name} />);
  const trigger = html.match(new RegExp(`<code[^>]*>${name}</code>\\s*(<button\\b[^>]*>)`))?.[1];
  expect(trigger).toContain(`aria-label="About ${name}"`);
  expect(trigger).toContain('class="studio-info-button"');
  expect(trigger).toContain('aria-haspopup="dialog"');
  const dialogId = trigger?.match(/popoverTarget="([^"]+)"/i)?.[1];
  expect(dialogId).toBeTruthy();
  expect(html).toContain(`id="${dialogId}" popover="auto" role="dialog" aria-labelledby="${dialogId}-title"`);
  expect(html).toContain(`id="${dialogId}-title">${name}</h3>`);
  const close = html.match(new RegExp(`<button[^>]*aria-label="Close ${name}"[^>]*>`))?.[0];
  expect(close).toContain(`popoverTarget="${dialogId}"`);
  expect(close).toContain('popoverTargetAction="hide"');
  const dialogText = html.slice(html.indexOf(`id="${dialogId}"`)).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  for (const text of guidance) expect(dialogText).toContain(text);
});
