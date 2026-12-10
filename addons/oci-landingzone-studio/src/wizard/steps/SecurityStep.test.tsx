import { afterEach, describe, expect, it, vi } from 'vitest';
import { Children, isValidElement, type ReactNode } from 'react';
import * as wizardContext from '../wizardContext';
import Switch from '../../components/Switch';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { emptyLzModel } from '../../model/defaults';
import type { LzModel } from '../../model/types';
import { WizardProvider, type HomeRegionSource } from '../wizardContext';
import SecurityStep, { SecuritySummary } from './SecurityStep';

function render(model: LzModel, homeSource?: HomeRegionSource) {
  return renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model} homeSource={homeSource}>
    <SecurityStep />
  </WizardProvider></MemoryRouter>);
}

afterEach(() => vi.restoreAllMocks());

function renderControls(): ReactNode {
  let tree: ReactNode;
  function Capture() {
    tree = SecurityStep();
    return tree;
  }
  renderToStaticMarkup(<MemoryRouter><Capture /></MemoryRouter>);
  return tree;
}


function findControl(node: ReactNode, predicate: (props: Record<string, unknown>, type: unknown) => boolean): Record<string, unknown> | undefined {
  let found: Record<string, unknown> | undefined;
  Children.forEach(node, (child) => {
    if (found || !isValidElement<Record<string, unknown>>(child)) return;
    found = predicate(child.props, child.type) ? child.props : findControl(child.props.children as ReactNode, predicate);
  });
  return found;
}

function securitySummary(model: LzModel, homeSource?: HomeRegionSource) {
  return renderToStaticMarkup(<WizardProvider initialModel={model} homeSource={homeSource}>
    <SecuritySummary />
  </WizardProvider>);
}

describe('Security summary', () => {
  it.each([1, 2] as const)('reflects CIS %i and the configured Home security services', (level) => {
    const model = emptyLzModel();
    model.foundation.cisLevel = level;
    const summary = securitySummary(model);
    expect(summary).toContain('aria-label="Security summary"');
    expect(summary).toContain('<dl class="foundation-facts">');
    expect(summary).not.toContain('<dt>CIS benchmark</dt>');
    expect([...summary.matchAll(/<dt>([^<]+)<\/dt>/g)].map((match) => match[1])).toEqual([
      'Cloud Guard', 'Vulnerability Scanning (VSS)', 'Security Zones', ...(level === 2 ? ['OCI Vault'] : []),
    ]);
    expect(summary.includes('<dt>OCI Vault</dt><dd>Creates a vault and an encryption key for the audit bucket.</dd>')).toBe(level === 2);
    expect(summary).toContain('<dt>Cloud Guard</dt><dd>Enabled</dd>');
    expect(summary).toContain(`Recipe 01: CIS Level ${level} · Recipe 02: off`);
    expect(summary).toContain('<dt>Vulnerability Scanning (VSS)</dt><dd>Enabled</dd>');
    expect(summary).not.toContain('Additional identity domain');
    expect(summary).not.toContain('IAM groups');
  });

  it.each([
    [false, 'External management selected. Enablement unconfirmed'],
    [true, 'Enabled and managed externally'],
  ] as const)('distinguishes external Cloud Guard confirmation (%s) and selected environment zones', (confirmed, status) => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { cloudGuardEnabled: false, cloudGuardExistingConfirmed: confirmed,
      landingZoneSecurityZone: false, vulnerabilityScanningEnabled: false });
    model.environments[1].securityZone = true;
    const summary = securitySummary(model);
    expect(summary).toContain(`<dt>Cloud Guard</dt><dd>${status}</dd>`);
    expect(summary).toContain('Recipe 01: off · Recipe 02: preprod');
    expect(summary).toContain('<dt>Vulnerability Scanning (VSS)</dt><dd>Disabled</dd>');
  });

  it('distinguishes the Secondary CIS level from security controls owned by Home', () => {
    const dr = emptyLzModel();
    dr.foundation.stackScope = 'regional';
    dr.foundation.cisLevel = 2;
    const home = emptyLzModel();
    Object.assign(home.foundation, { cisLevel: 1, cloudGuardEnabled: false,
      cloudGuardExistingConfirmed: true, vulnerabilityScanningEnabled: false });
    home.environments[0].securityZone = true;
    const summary = securitySummary(dr, { id: 'primary', model: home });
    expect(summary).toContain('<dt>OCI Vault</dt>');
    expect(summary).toContain('Recipe 01: CIS Level 1 · Recipe 02: prod');
    expect(summary).toContain('Enabled and managed externally');
    expect(summary).toContain('<dt>Vulnerability Scanning (VSS)</dt><dd>Disabled</dd>');
  });

  it('directs a standalone Secondary to Home for Cloud Guard and Security Zones', () => {
    const dr = emptyLzModel();
    dr.foundation.stackScope = 'regional';
    const summary = securitySummary(dr);
    expect(summary).toContain('<dt>Cloud Guard</dt><dd>See the Home Region design</dd>');
    expect(summary).toContain('<dt>Security Zones</dt><dd>See the Home Region design</dd>');
  });
});

describe('Security settings', () => {
  it('starts with Recipe 01 only and additional zones under collapsed Advanced controls', () => {
    const model = emptyLzModel();
    const html = render(model);
    expect(html).toMatch(/<div[^>]*id="lz-security-zones-advanced"[^>]*hidden=""/);
    expect(html).toContain('aria-expanded="false" aria-controls="lz-security-zones-advanced"');
    expect(html).toContain('Advanced');
    expect(html).not.toContain('Recipe 02 — Shared network');
    expect(html).toContain('Recipe 02 — prod');
    expect(html).toContain('separate stack after the Home Region stack');
    expect(html).toContain('Recipe 02 — preprod');
    expect(html).toMatch(/role="switch" aria-checked="false" aria-label="Security zone for prod"/);
    expect(html).toMatch(/role="switch" aria-checked="false" aria-label="Security zone for preprod"/);
    expect(html).not.toContain('aria-label="Security zone for shared network"');
  });

  it.each([1, 2] as const)('defaults Recipe 01 to baseline CIS %s', (level) => {
    const model = emptyLzModel();
    model.foundation.cisLevel = level;
    const html = render(model);
    expect(html).toContain(`Recipe 01 — CIS Level ${level}`);
    expect(html).toMatch(/role="switch" aria-checked="true" aria-label="Enable Recipe 01 Security Zone"/);
    expect(html).not.toContain('id="lz-recipe1-cis-level"');
  });

  it('toggles Recipe 01 without changing the baseline or additional zones', () => {
    const model = emptyLzModel();
    const setField = vi.fn();
    vi.spyOn(wizardContext, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    const control = findControl(renderControls(), (props, type) => type === Switch && props.ariaLabel === 'Enable Recipe 01 Security Zone');
    (control!.onChange as (enabled: boolean) => void)(false);
    expect(setField).toHaveBeenCalledWith('foundation', { ...model.foundation, landingZoneSecurityZone: false });
    expect(model.environments.every((env) => !env.securityZone)).toBe(true);
  });

  it('shows Cloud Guard status in the summary and reserves external confirmation for designs that need it', () => {
    const model = emptyLzModel();
    expect(securitySummary(model)).toContain('<dt>Cloud Guard</dt><dd>Enabled</dd>');
    const form = render(model);
    expect(form).not.toContain('security-cloud-guard-title');
    expect(form).not.toContain('Enable Cloud Guard');
    expect(form).not.toContain('existing-cloud-guard');
    model.foundation.cloudGuardEnabled = false;
    const html = render(model);
    const zones = html.match(/<section[^>]*aria-labelledby="security-zones-title"[\s\S]*?<\/section>/)?.[0];
    expect(zones).toContain('id="existing-cloud-guard"');
    expect(zones).toContain('Cloud Guard is already enabled');
    model.foundation.stackScope = 'regional';
    expect(render(model)).not.toContain('existing-cloud-guard');
  });

  it('updates only the selected environment zone', () => {
    const model = emptyLzModel();
    const original = structuredClone(model);
    const setField = vi.fn();
    vi.spyOn(wizardContext, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    const tree = renderControls();
    const zone = findControl(tree, (props, type) => type === Switch && props.ariaLabel === 'Security zone for prod');
    (zone?.onChange as (enabled: boolean) => void)(true);
    expect(setField).toHaveBeenLastCalledWith('environments', [
      { ...model.environments[0], securityZone: true }, ...model.environments.slice(1),
    ]);
    expect(model).toEqual(original);
  });

  it.each([1, 2] as const)('preserves the saved CIS level %s and environment zone choices', (cisLevel) => {
    const model = emptyLzModel();
    model.foundation.cisLevel = cisLevel;
    model.environments[0].securityZone = true;
    model.environments[1].securityZone = false;
    const original = structuredClone(model);
    const html = render(model);
    expect(html).toContain(`Recipe 01 — CIS Level ${cisLevel}`);
    expect(html).not.toContain('id="lz-cis-level"');
    expect(html).not.toContain('aria-label="About CIS benchmark level"');
    expect(html).toMatch(/role="switch" aria-checked="true" aria-label="Security zone for prod"/);
    expect(html).toMatch(/role="switch" aria-checked="false" aria-label="Security zone for preprod"/);
    expect(html).not.toContain('Environment 1 name');
    expect(model).toEqual(original);
  });

  it('explains how to add environments for an empty design', () => {
    const model = emptyLzModel();
    model.environments = [];
    expect(render(model)).toContain('Add environments in Foundations → Foundation → Environments to configure Security Zones.');
  });

  it('shows Home zone choices as read-only in linked DR', () => {
    const home = emptyLzModel();
    home.environments[0].securityZone = true;
    const dr = emptyLzModel();
    dr.foundation.stackScope = 'regional';
    const html = render(dr, { id: 'saved-home', name: 'Home', model: home });
    expect(html).toContain('Security Zone settings come from the Home Region design');
    expect(html).not.toContain('aria-label="Security zone for');
    expect(html).toContain('prod');
    expect(html).toContain('On');
    expect(html).toContain('href="/lz/saved-home"');
    expect(html).toContain('target="_blank"');
  });

  it('keeps standalone DR zones read-only without a Home link', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    const html = render(model);
    expect(html).toContain('Security Zone settings come from the Home Region design');
    expect(html).not.toContain('aria-label="Security zone for');
    expect(html).not.toContain('Open Home Region design');
  });

  it('retains zone status when the linked Home design is unavailable', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    model.environments[0].securityZone = true;
    const html = render(model, { id: 'missing' });
    expect(html).toContain('Home Region design is unavailable');
    expect(html).toContain('prod');
    expect(html).not.toContain('href="/lz/missing"');
    expect(html).not.toContain('aria-label="Security zone for');
  });
});

it('shows VSS only in the summary for both enabled and disabled designs', () => {
  const model = emptyLzModel();
  for (const enabled of [true, false]) {
    model.foundation.vulnerabilityScanningEnabled = enabled;
    expect(render(model)).not.toContain('Vulnerability Scanning');
    expect(securitySummary(model)).toContain(`<dt>Vulnerability Scanning (VSS)</dt><dd>${enabled ? 'Enabled' : 'Disabled'}</dd>`);
  }
});
