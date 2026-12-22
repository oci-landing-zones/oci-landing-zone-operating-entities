import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../../model/defaults';
import { defaultCostGovernance } from '../../services/costGovernance';
import { WizardProvider } from '../wizardContext';
import FoundationStep from './FoundationStep';
import type { LzModel } from '../../model/types';
import { MemoryRouter } from 'react-router-dom';

function render(model: LzModel) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}>
    <FoundationStep name="Test design" onNameChange={() => {}} onNameBlur={() => {}} />
  </WizardProvider>);
}

describe('observability fields', () => {
  it('offers Bastion below Notifications in Foundations, disabled by default', () => {
    const html = render(emptyLzModel());
    expect(html).toContain('aria-label="Enable OCI Bastion"');
    expect(html.indexOf('Enable OCI Bastion')).toBeGreaterThan(html.indexOf('foundation-observability-title'));
    expect(html.indexOf('Enable OCI Bastion')).toBeGreaterThan(html.indexOf('lz-observability-default'));
    expect(html).not.toContain('id="lz-bastion-client-cidrs"');
  });

  it('shows enabled Bastion settings with accessible errors and the access guide', () => {
    const model = emptyLzModel();
    Object.assign(model, { bastion: { enabled: true, clientCidrs: '0.0.0.0/0', maxSessionTtlInSeconds: 3600 } });
    const html = render(model);
    expect(html).toContain('id="lz-bastion-client-cidrs"');
    expect(html).toContain('id="lz-bastion-session-duration"');
    expect(html).toContain('lz-bastion-client-cidrs-error');
    expect(html).toContain('hub management subnet');
    expect(html).toContain('aria-label="About OCI Bastion"');
    expect(html).toContain('popover="auto"');
    expect(html).toContain('Oracle documents access within the Bastion&#x27;s VCN.');
    expect(html).toContain('The service remains deployed until you remove it.');
    expect(html).toContain('approved public IPv4 address OCI sees from your workstation or corporate internet gateway');
    expect(html).toContain('Limit how long each access session can stay open.');
    const intro = html.match(/<p id="foundation-bastion-intro"[^>]*>(.*?)<\/p>/)?.[1];
    expect(intro).toContain('Access private databases and virtual machines');
    expect(intro).toContain('Studio includes the service in your deployment files.');
    expect(intro).not.toContain('SOCKS5');
    expect(html).toContain('/addons/oci-bastion/README.md');
  });

  it('keeps a custom region short name editable', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'fr2';
    const input = render(model).match(/<input\b[^>]*id="lz-region-short-name"[^>]*>/)?.[0];
    expect(input).toContain('value="fr2"');
    expect(input).toContain('maxLength="3"');
    expect(input).not.toContain('required');
    expect(input).not.toMatch(/readOnly|disabled|aria-invalid="true"/i);
  });

  it('associates an invalid short name with its inline error', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = ' fr2';
    const html = render(model);
    expect(html).toMatch(/id="lz-region-short-name"[^>]*aria-invalid="true"/);
    expect(html).toMatch(/id="lz-region-short-name"[^>]*aria-describedby="lz-region-short-name-error"/);
    expect(html).toContain('id="lz-region-short-name-error"');
    expect(html).toContain('Use 3 characters or fewer for the region short name.');
  });

  it.each(['', 'a-b', ' a '])('adds no required or format rule to region short names: %j', (value) => {
    const model = emptyLzModel();
    model.foundation.regionShortName = value;
    const input = render(model).match(/<input\b[^>]*id="lz-region-short-name"[^>]*>/)?.[0];
    expect(input).not.toMatch(/required|pattern=|aria-invalid="true"/);
  });

  it('locks linked DR environments and opens their Home Region design in a new tab', () => {
    const home = emptyLzModel();
    const dr = structuredClone(home);
    dr.foundation.stackScope = 'regional';
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={dr} homeSource={{ id: 'saved-home', name: 'Primary design', model: home }}>
      <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
    </WizardProvider></MemoryRouter>);
    expect(html).toContain('Environments sync automatically from');
    expect(html).toContain('Home Region environments');
    expect(html).toContain('These environments are expected to be deployed in the Home Region.');
    expect(html).toContain('Primary design');
    expect(html).toContain('Environments synced from Home Region');
    expect(html).not.toContain('New environment name');
    expect(html).not.toContain('Remove prod from DR');
    expect(html).not.toContain('Environment 1 name');
    const homeLink = html.match(/<a\b[^>]*>Open Home Region<\/a>/)?.[0];
    expect(homeLink).toContain('href="/lz/saved-home"');
    expect(homeLink).toContain('target="_blank"');
    expect(homeLink).toContain('rel="noopener noreferrer"');
    expect(html).toMatch(/id="lz-deployment-type"[^>]+disabled/);
    expect(html).toMatch(/id="lz-realm"[^>]+disabled/);
    expect(html).toMatch(/id="lz-home-region"[^>]+disabled/);
    expect(html).not.toMatch(/id="lz-region"[^>]+disabled/);
  });

  it('preserves the locked environment snapshot when the Home Region design is unavailable', () => {
    const dr = emptyLzModel();
    dr.foundation.stackScope = 'regional';
    const html = renderToStaticMarkup(<WizardProvider initialModel={dr} homeSource={{ id: 'missing-home' }}>
      <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
    </WizardProvider>);
    expect(html).toContain('Home Region design is unavailable');
    expect(html).toContain('prod');
    expect(html).not.toContain('href="/lz/missing-home"');
    expect(html).not.toContain('New environment name');
  });
  it('offers deployment type without a description or DR starting-point field', () => {
    const complete = render(emptyLzModel());
    expect(complete).toContain('id="lz-deployment-type"');
    expect(complete).toMatch(/<option value="complete"[^>]*>Home Region<\/option>/);
    expect(complete).toMatch(/<option value="regional"[^>]*>DR<\/option>/);
    expect(complete).toContain('Home Region creates compartments, IAM and governance');
    expect(complete).not.toContain('id="lz-dr-source"');
    expect(complete).not.toContain('Description');
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    const regional = render(model);
    expect(regional).toContain('Home Region');
    expect(regional).not.toContain('id="lz-dr-source"');
    expect(regional).not.toContain('Apply starting point');
    expect(regional).not.toContain('Description');
  });
  it('explains DR environment matching and leaves deployment prerequisites to Review', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    model.foundation.notifications!.useSingleRecipient = false;
    const html = render(model);
    expect(html).toContain('Home Region environments');
    expect(html).toContain('aria-label="About Home Region environments"');
    expect(html).toContain('These environments are expected to be deployed in the Home Region.');
    expect(html).toContain('Use the same environment names as your Home Region deployment.');
    expect(html).toMatch(/<details[^>]*><summary[^>]*>How DR uses these environments<\/summary>/);
    expect(html).not.toMatch(/<details[^>]*\bopen/);
    expect(html).toContain('compartments from your Home Region.');
    expect(html).toContain('Changes here affect only this DR design.');
    expect(html).not.toContain('Home-owned');
    expect(html).not.toContain('Home controls');
    expect(html).not.toContain('aria-label="Security zone for');
    expect(render(emptyLzModel())).toContain('role="switch"');
    expect(html).toContain('Home Region');
    expect(html).not.toContain('Home stack owns matching compartments');
    model.environments = [];
    expect(render(model)).toContain('No Home Region environments. Hub and shared services only.');
    expect(html).not.toContain('id="lz-observability-cloudguard"');
    expect(html).not.toContain('id="lz-observability-iam"');
    expect(html).toContain('id="lz-observability-network"');
  });
  it('starts with the shared recipient checked and a required email field', () => {
    const html = render(emptyLzModel());
    expect(html).toMatch(/type="checkbox"[^>]*checked/);
    expect(html).toMatch(/id="lz-observability-default"[^>]*required/);
    expect(html).toContain('Enter at least one notification email address.');
    expect(html.indexOf('Use the same recipients for all topics')).toBeGreaterThan(html.indexOf('id="lz-observability-default"'));
    expect(html.indexOf('Cloud Guard, IAM, Network and Security topics.')).toBeGreaterThan(html.indexOf('Use the same recipients for all topics'));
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
  });
  it('clears the field error for a valid shared recipient', () => {
    const model = emptyLzModel();
    model.foundation.notifications!.default = 'ops@example.com';
    expect(render(model)).not.toContain('id="lz-observability-default-error"');
  });
});

describe('Foundation budget alert recipients', () => {
  it('requires an address below the Governance help when customization is off', () => {
    const model = emptyLzModel();
    const html = render(model);
    expect(html.indexOf('id="foundation-budget-alert-email"')).toBeGreaterThan(html.indexOf('id="foundation-governance-intro"'));
    const field = html.match(/<input id="foundation-budget-alert-email"[^>]+>/)?.[0];
    expect(field).toContain('required');
    expect(field).toContain('value=""');
    expect(field).toContain('placeholder="ops@example.com"');
    expect(html).toMatch(/id="foundation-budget-alert-email-error"[^>]*><div>Enter one or more email addresses for budget alerts, separated by commas\./);
    expect(field).toContain('aria-invalid="true"');
    expect(field).toContain('foundation-budget-alert-email-error');
    model.foundation.budgetAlertEmail = 'finance@example.com, ops@example.com';
    expect(render(model)).not.toContain('id="foundation-budget-alert-email-error"');
    model.foundation.budgetAlertEmail = 'invalid';
    expect(render(model)).toContain('id="foundation-budget-alert-email-error"');
  });

  it('provides one shared field with Governance on and hides the field in DR', () => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), recipients: 'ops@example.com, finance@example.com' };
    const html = render(model);
    expect(html).not.toContain('id="foundation-budget-alert-email"');
    expect(html).toContain('id="cost-budget-shared-email"');
    expect(html).toMatch(/id="cost-budget-shared-email-help"[^>]*>Enter one or more email addresses for budget alerts, separated by commas\./);
    expect(html).not.toContain('id="cost-budget-shared-email-error"');
    model.foundation.stackScope = 'regional';
    const regional = render(model);
    expect(regional).not.toContain('id="foundation-budget-alert-email"');
    expect(regional).not.toContain('id="cost-budget-shared-email"');
  });
});
