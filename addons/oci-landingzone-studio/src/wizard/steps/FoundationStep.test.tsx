import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { ChangeEvent } from 'react';
import * as context from '../wizardContext';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../../model/defaults';
import { WizardProvider } from '../wizardContext';
import FoundationStep from './FoundationStep';
import type { LzModel } from '../../model/types';

function render(model: LzModel, onConfigureSecondary?: () => void) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}>
    <FoundationStep name="Test design" onNameChange={() => {}} onNameBlur={() => {}} onConfigureSecondary={onConfigureSecondary} />
  </WizardProvider>);
}

const fields = vi.hoisted(() => new Map<string, Record<string, unknown>>());
vi.mock('react/jsx-dev-runtime', async (original) => {
  const actual = await original<typeof import('react/jsx-dev-runtime')>();
  return { ...actual, jsxDEV: (...args: Parameters<typeof actual.jsxDEV>) => {
    const props = args[1] as Record<string, unknown>;
    if (typeof props.id === 'string') fields.set(props.id, props);
    return actual.jsxDEV(...args);
  } };
});
vi.mock('react/jsx-runtime', async (original) => {
  const actual = await original<typeof import('react/jsx-runtime')>();
  const capture = (render: typeof actual.jsx) => (...args: Parameters<typeof actual.jsx>) => {
    const props = args[1] as Record<string, unknown>;
    if (typeof props.id === 'string') fields.set(props.id, props);
    return render(...args);
  };
  return { ...actual, jsx: capture(actual.jsx), jsxs: capture(actual.jsxs) };
});
afterEach(() => { vi.restoreAllMocks(); fields.clear(); });

describe('foundation fields', () => {
  it.each([
    ['eu-frankfurt-1', undefined, 1, 1],
    ['eu-madrid-1', undefined, 1, 1],
    ['eu-frankfurt-1', 'eu-amsterdam-1', 2, 2],
    ['eu-madrid-1', 'eu-amsterdam-1', 2, 2],
  ] as const)('summarizes Home=%s and Secondary=%s as %i configurations and %i stacks', (home, secondary, configurations, stacks) => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { tenancyHomeRegion: home, drRegion: secondary,
      deploymentMode: secondary ? 'primary-secondary' : 'primary-only' });
    const html = render(model);
    expect(html).toContain(`${configurations} Studio configuration${configurations === 1 ? '' : 's'} · ${stacks} deployment stack${stacks === 1 ? '' : 's'}`);
    expect(html.indexOf('aria-label="Deployment summary"')).toBeGreaterThan(html.indexOf('id="lz-region"'));
    expect(html.indexOf('aria-label="Deployment summary"')).toBeLessThan(html.indexOf('id="lz-region-help"'));
  });

  it('waits for all required regions before showing deployment counts', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = 'eu-frankfurt-1';
    model.foundation.deploymentMode = 'primary-secondary';
    expect(render(model)).not.toContain('aria-label="Deployment summary"');
    model.foundation.drRegion = model.foundation.region;
    expect(render(model)).not.toContain('aria-label="Deployment summary"');
  });

  it('marks Secondary region as required and invalid until a different valid region is selected', () => {
    const model = emptyLzModel();
    model.foundation.deploymentMode = 'primary-secondary';
    const html = render(model);
    expect(fields.get('lz-dr-region')).toMatchObject({ required: true, 'aria-invalid': true });
    expect(html).toContain('<option value="" selected="">Select secondary region</option>');
    expect(html).toContain('Select a secondary region.');
    model.foundation.drRegion = model.foundation.region;
    render(model);
    expect(fields.get('lz-dr-region')?.['aria-invalid']).toBe(true);
    model.foundation.drRegion = 'eu-amsterdam-1';
    render(model);
    expect(fields.get('lz-dr-region')?.['aria-invalid']).toBeUndefined();
  });

  it('marks missing Home and Primary regions as required and invalid', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = undefined;
    model.foundation.region = '';
    const html = render(model);
    for (const id of ['lz-tenancy-home-region', 'lz-region']) {
      expect(fields.get(id)).toMatchObject({ required: true, 'aria-invalid': true });
    }
    expect(html).toContain('<option value="" selected="">Select tenancy home region</option>');
    expect(html).toContain('<option value="" selected="">Select primary region</option>');
    expect(html).toContain('Select a tenancy home region.');
    expect(html).toContain('Select a primary region.');
  });

  it('clears region errors when valid Home and Primary regions are selected', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = 'eu-madrid-1';
    model.foundation.region = 'eu-frankfurt-1';
    render(model);
    for (const id of ['lz-tenancy-home-region', 'lz-region']) {
      expect(fields.get(id)?.['aria-invalid']).toBeUndefined();
    }
  });

  it('links the region reference from Home and Primary labels and retains shared help', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = 'eu-madrid-1';
    model.foundation.region = 'eu-frankfurt-1';
    model.foundation.drRegion = 'eu-amsterdam-1';
    model.foundation.deploymentMode = 'primary-secondary';
    const html = render(model);
    const referenceLinks = [...html.matchAll(/<a\b[^>]*aria-label="View region reference for [^"]*"[^>]*>[\s\S]*?<\/a>/g)].map((match) => match[0]);
    expect(referenceLinks).toHaveLength(2);
    for (const [index, link] of referenceLinks.entries()) {
      expect(link).toContain(`aria-label="View region reference for ${index === 0 ? 'Home' : 'Primary'} region (opens in a new tab)"`);
      expect(link).toContain('href="/reference/regions"');
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
      expect(link).toContain('<svg');
    }
    expect(html).not.toContain('Reference guide');
    expect(html).toMatch(/<select[^>]*id="lz-tenancy-home-region"[\s\S]*?<option value="eu-madrid-1" selected="">/);
    expect(html).toContain('Home region (input 1)');
    expect(html).toContain('Primary region (input 2)');
    expect(html).toContain('Secondary region (input 3)');
    expect(html).toContain('<strong>Secondary region:</strong> The region where disaster recovery resources are deployed. It must be different from the Primary region.');
    expect(html).toContain("<strong>Primary region:</strong> The region where this landing zone&#x27;s regional resources are deployed. Home and Primary may be the same region.");
    expect(html.indexOf('Home and Primary may be the same region.')).toBeLessThan(html.indexOf('<strong>Secondary region:</strong>'));
    expect(html.indexOf('id="lz-region-help"')).toBeGreaterThan(html.indexOf('id="lz-dr-region"'));
    expect(html.indexOf('aria-label="View region reference for Home')).toBeLessThan(html.indexOf('id="lz-tenancy-home-region"'));
    expect(html.indexOf('aria-label="View region reference for Primary')).toBeLessThan(html.indexOf('id="lz-region"'));
    expect(html.indexOf('id="lz-tenancy-home-region"')).toBeLessThan(html.indexOf('id="lz-region"'));
    expect(html.indexOf('id="lz-region"')).toBeLessThan(html.indexOf('id="lz-dr-region"'));
  });

  it('offers only Primary and Primary + Secondary flows and hides Secondary region for Only Primary', () => {
    const html = render(emptyLzModel());
    expect(html).toMatch(/<select[^>]*id="lz-deployment-type"/);
    expect(html).toContain('Only Primary</option>');
    expect(html).toContain('Primary + Secondary</option>');
    expect(html).not.toContain('Secondary from an existing primary');
    expect(html).not.toContain('value="secondary-existing"');
    expect(html).not.toContain('id="lz-dr-region"');
    expect(html).not.toContain('Secondary region (input 3)');
  });

  it('automatically updates the short name when selecting a Primary region', () => {
    const model = emptyLzModel();
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    render(model);
    const select = fields.get('lz-region');
    (select!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void)({ target: { value: 'eu-amsterdam-1' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', expect.objectContaining({ region: 'eu-amsterdam-1', regionShortName: 'ams' }));
  });

  it('keeps the complete stack scope and custom short name when enabling Secondary', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'fr2';
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    render(model);
    const select = fields.get('lz-deployment-type');
    (select!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void)({ target: { value: 'primary-secondary' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', expect.objectContaining({ stackScope: 'complete', deploymentMode: 'primary-secondary', regionShortName: 'fr2' }));
  });

  it.each([
    ['primary-only', 'eu-frankfurt-1', 'FR2', undefined],
    ['primary-secondary', 'eu-frankfurt-1', 'FR2', 'eu-amsterdam-1'],
    ['primary-only', 'unknown-region', 'fra', undefined],
  ] as const)('converts an independent Secondary to %s for %s with short name %s', (mode, originalPrimary, shortName, drRegion) => {
    const model = emptyLzModel();
    Object.assign(model.foundation, {
      stackScope: 'regional', tenancyHomeRegion: 'eu-madrid-1', homeRegion: originalPrimary,
      homeRegionShortName: 'FR2', region: 'eu-amsterdam-1', regionShortName: 'AM2',
    });
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    render(model);
    const changeMode = fields.get('lz-deployment-type')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changeMode({ target: { value: mode } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', {
      ...model.foundation, stackScope: 'complete', deploymentMode: mode,
      region: 'eu-frankfurt-1', regionShortName: shortName, drRegion,
      homeRegion: undefined, homeRegionShortName: undefined,
    });
  });

  it('allows opening Secondary only when the region fields and short name are valid', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { deploymentMode: 'primary-secondary', tenancyHomeRegion: 'eu-madrid-1', drRegion: 'eu-amsterdam-1' });
    const configure = vi.fn();
    const button = () => render(model, configure).match(/<button[^>]*>Configure secondary deployment<\/button>/)?.[0];
    expect(button()).toBeDefined();
    expect(button()).not.toContain('disabled');
    model.foundation.tenancyHomeRegion = '';
    expect(button()).toContain('disabled');
    model.foundation.tenancyHomeRegion = 'eu-madrid-1';
    model.foundation.region = '';
    expect(button()).toContain('disabled');
    model.foundation.region = 'eu-frankfurt-1';
    model.foundation.regionShortName = 'abcd';
    expect(button()).toContain('disabled');
  });

  it('keeps Secondary visible when clearing its region in a design saved before deployment modes', () => {
    const model = emptyLzModel();
    model.foundation.drRegion = 'eu-amsterdam-1';
    delete model.foundation.deploymentMode;
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    render(model);
    const changeSecondary = fields.get('lz-dr-region')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changeSecondary({ target: { value: '' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', expect.objectContaining({ deploymentMode: 'primary-secondary', drRegion: undefined }));
  });

  it('clears the imported Primary short name after changing Primary in a standalone Secondary', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, {
      stackScope: 'regional', tenancyHomeRegion: 'eu-madrid-1', homeRegion: 'eu-frankfurt-1',
      homeRegionShortName: 'fr2', region: 'eu-amsterdam-1', regionShortName: 'am2',
    });
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    render(model);
    const changePrimary = fields.get('lz-home-region')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changePrimary({ target: { value: 'eu-paris-1' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', {
      ...model.foundation, homeRegion: 'eu-paris-1', homeRegionShortName: undefined,
    });
  });

  it('changes the tenancy Home without changing the user-selected Primary region or its naming prefix', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'fr2';
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    render(model);
    const changeHome = fields.get('lz-tenancy-home-region')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changeHome({ target: { value: 'eu-madrid-1' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', {
      ...model.foundation, tenancyHomeRegion: 'eu-madrid-1',
    });
  });
});

describe('Foundation', () => {
  it('groups the configuration name and realm under General, followed by Deployment and Environments', () => {
    const html = render(emptyLzModel());
    const general = html.match(/<section[^>]*aria-labelledby="lz-general-title"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    const deployment = html.match(/<section[^>]*aria-labelledby="lz-deployment-title"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    expect(general).toContain('Configuration name');
    expect(general).toContain('id="lz-realm"');
    expect(deployment).toContain('id="lz-deployment-type"');
    expect(deployment).toContain('id="lz-region"');
    expect(html.indexOf('id="lz-general-title"')).toBeLessThan(html.indexOf('id="lz-deployment-title"'));
    expect(html.indexOf('id="lz-deployment-title"')).toBeLessThan(html.indexOf('Environment 1 name'));
  });

  it('shows the deployment fields without IAM, Security or notification controls', () => {
    const html = render(emptyLzModel());
    expect(html).toContain('Environment 1 name');
    expect(html).toContain('New environment name');
    expect(html).not.toContain('Identity domain name');
    expect(html).not.toContain('Notification emails');
    expect(html).not.toContain('lz-cis-level');
    expect(html).not.toContain('Enable OCI Bastion');
    expect(html).not.toContain('Security zone for');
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

  it('keeps realm and Home Region settings locked in linked DR designs', () => {
    const home = emptyLzModel();
    const dr = structuredClone(home);
    dr.foundation.stackScope = 'regional';
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={dr} homeSource={{ id: 'saved-home', model: home }}>
      <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
    </WizardProvider></MemoryRouter>);
    expect(html).toMatch(/id="lz-deployment-type"[^>]+disabled/);
    expect(html).toMatch(/id="lz-realm"[^>]+disabled/);
    expect(html).toMatch(/id="lz-home-region"[^>]+disabled/);
    expect(html).toMatch(/id="lz-tenancy-home-region"[^>]+disabled/);
    expect(html).not.toMatch(/id="lz-region"[^>]+disabled/);
  });

});

describe('Foundation environments', () => {
  it('associates duplicate names with their inline validation', () => {
    const model = emptyLzModel();
    model.environments[1].name = 'PROD';
    const html = render(model);
    expect(html).toContain('This name is already used. Enter a unique name.');
    expect(html).toContain('aria-describedby="environment-environment-2-error"');
  });

  it('locks linked DR environments and opens their Primary configuration in a new tab', () => {
    const home = emptyLzModel();
    const dr = structuredClone(home);
    dr.foundation.stackScope = 'regional';
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={dr} homeSource={{ id: 'saved-home', name: 'Primary design', model: home }}>
      <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
    </WizardProvider></MemoryRouter>);
    expect(html).toContain('Environments sync automatically from');
    expect(html).toContain('Primary environments');
    expect(html).toContain('The Primary deployment creates the environment compartments, IAM and governance that Secondary reuses.');
    expect(html).toContain('Primary design');
    expect(html).toContain('Environments synced from Primary');
    expect(html).not.toContain('New environment name');
    expect(html).not.toContain('Remove prod from DR');
    expect(html).not.toContain('Environment 1 name');
    const primaryLink = html.match(/<a\b[^>]*>Open Primary configuration<\/a>/)?.[0];
    expect(primaryLink).toContain('href="/lz/saved-home"');
    expect(primaryLink).toContain('target="_blank"');
    expect(primaryLink).toContain('rel="noopener noreferrer"');
  });

  it('preserves the locked environment snapshot when the Primary configuration is unavailable', () => {
    const dr = emptyLzModel();
    dr.foundation.stackScope = 'regional';
    const html = renderToStaticMarkup(<WizardProvider initialModel={dr} homeSource={{ id: 'missing-home' }}>
      <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
    </WizardProvider>);
    expect(html).toContain('Primary configuration is unavailable');
    expect(html).toContain('prod');
    expect(html).not.toContain('href="/lz/missing-home"');
    expect(html).not.toContain('New environment name');
  });
  it('explains DR environment matching and leaves deployment prerequisites to Review', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    const html = render(model);
    expect(html).toContain('Primary environments');
    expect(html).toContain('aria-label="About Primary environments"');
    expect(html).toContain('The Primary deployment creates the environment compartments, IAM and governance that Secondary reuses.');
    expect(html).toContain('Use the same environment names as your Primary configuration.');
    expect(html).toMatch(/<details[^>]*><summary[^>]*>How DR uses these environments<\/summary>/);
    expect(html).not.toMatch(/<details[^>]*\bopen[^>]*><summary[^>]*>How DR uses these environments/);
    expect(html).toContain('compartments created by the Primary deployment.');
    expect(html).toContain('Changes here affect only this DR design.');
    expect(html).not.toContain('Home-owned');
    expect(html).not.toContain('Home controls');
    expect(html).not.toContain('aria-label="Security zone for');
    expect(html).toContain('Manage IAM permissions and Security Zones in the Primary configuration.');
    expect(html).not.toContain('Home stack owns matching compartments');
    model.environments = [];
    expect(render(model)).toContain('No Primary environments. Hub and shared services only.');
  });
});
