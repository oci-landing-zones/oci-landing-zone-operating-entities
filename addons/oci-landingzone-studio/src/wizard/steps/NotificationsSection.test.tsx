import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../../model/defaults';
import { WizardProvider } from '../wizardContext';
import type { LzModel } from '../../model/types';
import NotificationsSection, { ObservabilitySummary } from './NotificationsSection';
import type { GeneratedResourceInventory } from '../../services/generatedResources';

function render(model: LzModel) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}><NotificationsSection /></WizardProvider>);
}

describe('Observability summary', () => {
  function summary(model: LzModel, inventory?: GeneratedResourceInventory) {
    return renderToStaticMarkup(<WizardProvider initialModel={model}><ObservabilitySummary inventory={inventory} /></WizardProvider>);
  }

  it('validates only regional topics for a Secondary design', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    Object.assign(model.foundation.notifications!, {
      useSingleRecipient: false, network: 'network@example.com', security: 'security@example.com',
    });
    expect(summary(model)).toContain('<dt>Notifications</dt><dd>Recipients by topic</dd>');
    model.foundation.notifications!.network = 'incomplete';
    expect(summary(model)).toContain('<dt>Notifications</dt><dd class="foundation-summary-error">Review recipients</dd>');
  });

  it('counts generated event rules and alarms across compartments when inventory is available', () => {
    const model = emptyLzModel();
    model.foundation.notifications!.default = 'ops@example.com';
    const inventory: GeneratedResourceInventory = { compartments: [], groups: [
      { kind: 'events', id: 'events:a', compartmentKey: 'a', items: [{ key: 'event-1', name: 'IAM events' }] },
      { kind: 'events', id: 'events:b', compartmentKey: 'b', items: [{ key: 'event-2', name: 'Security events' }] },
      { kind: 'alarms', id: 'alarms:b', compartmentKey: 'b', items: [{ key: 'alarm-1', name: 'Status alarm' }] },
    ] };
    const pending = summary(model);
    expect(pending).toContain('<dt>Notifications</dt><dd>Shared recipients</dd>');
    expect(pending).toContain('<dt>Event rules</dt><dd>Pending preview</dd>');
    expect(pending).toContain('<dt>Alarms</dt><dd>Pending preview</dd>');
    expect([...pending.matchAll(/<dt>([^<]+)<\/dt>/g)].map((match) => match[1])).toEqual(['Event rules', 'Alarms', 'Notifications']);
    const html = summary(model, inventory);
    expect([...html.matchAll(/<dt>([^<]+)<\/dt>/g)].map((match) => match[1])).toEqual(['Event rules', 'Alarms', 'Notifications']);
    expect(html).toContain('<dt>Event rules</dt><dd>2</dd>');
    expect(html).toContain('<dt>Alarms</dt><dd>1</dd>');
    expect(summary(model, { compartments: [], groups: [] })).toContain('<dt>Alarms</dt><dd>0</dd>');
  });
});

describe('Observability notifications', () => {
  it('hides excluded Cloud Guard notifications while retaining their saved recipients', () => {
    const model = emptyLzModel();
    model.foundation.cloudGuardEnabled = false;
    model.foundation.notifications!.useSingleRecipient = false;
    model.foundation.notifications!.cloudguard = 'cg@customer.test';
    const html = render(model);
    expect(html).not.toContain('id="lz-observability-cloudguard"');
    for (const topic of ['iam', 'network', 'security']) expect(html).toContain(`id="lz-observability-${topic}"`);
    expect(model.foundation.notifications!.cloudguard).toBe('cg@customer.test');
    model.foundation.cloudGuardEnabled = true;
    expect(render(model)).toContain('value="cg@customer.test"');
  });

  it('starts with the shared recipient checked and a required email field', () => {
    const html = render(emptyLzModel());
    expect(html).toMatch(/type="checkbox"[^>]*checked/);
    expect(html).toMatch(/id="lz-observability-default"[^>]*required/);
    expect(html).toContain('Enter at least one notification email address.');
    expect(html).toContain('aria-describedby="lz-observability-default-error"');
    expect(html).not.toContain('id="lz-observability-cloudguard"');
  });

  it('keeps the switch above topic inputs when separate recipients are selected', () => {
    const model = emptyLzModel();
    model.foundation.notifications!.useSingleRecipient = false;
    const html = render(model);
    const recipientChoice = html.indexOf('Use the same recipients for all topics');
    expect(recipientChoice).toBeGreaterThan(-1);
    expect(recipientChoice).toBeLessThan(html.indexOf('id="lz-observability-cloudguard"'));
    expect(html).not.toContain('id="lz-observability-default"');
    expect(html).not.toMatch(/type="checkbox"[^>]*checked/);
    expect(html).toContain('aria-labelledby="observability-notifications-title"');
    expect(html).toMatch(/<h2[^>]*>Notifications<\/h2>/);
  });

  it('clears the field error for a valid shared recipient', () => {
    const model = emptyLzModel();
    model.foundation.notifications!.default = 'ops@example.com';
    expect(render(model)).not.toContain('id="lz-observability-default-error"');
  });

  it('limits regional DR topics to network and security', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    model.foundation.notifications!.useSingleRecipient = false;
    const html = render(model);
    expect(html).not.toContain('id="lz-observability-cloudguard"');
    expect(html).not.toContain('id="lz-observability-iam"');
    expect(html).toContain('id="lz-observability-network"');
    expect(html).toContain('id="lz-observability-security"');
  });
});
