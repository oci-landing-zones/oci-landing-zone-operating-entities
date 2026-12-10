import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { useState, type ChangeEvent } from 'react';
import * as store from '../../services/lzStore';
import * as context from '../wizardContext';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../../model/defaults';
import { WizardProvider } from '../wizardContext';
import FoundationStep, { DeploymentDescription, DeploymentSection } from './FoundationStep';
import type { LzModel } from '../../model/types';
import { buildConfig } from '../../services/lzConfig';
import { validateIdentityDomain } from '../../services/identityDomains';

function renderFoundation(model: LzModel) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}>
    <FoundationStep name="Test design" onNameChange={() => {}} onNameBlur={() => {}} />
  </WizardProvider>);
}

function renderDeployment(model: LzModel, onConfigureSecondary?: () => void) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}>
    <DeploymentSection onConfigureSecondary={onConfigureSecondary} />
  </WizardProvider>);
}

vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>();
  return { ...actual, useState: vi.fn(actual.useState) };
});

const fields = vi.hoisted(() => new Map<string, Record<string, unknown>>());
vi.mock('react/jsx-dev-runtime', async (original) => {
  const actual = await original<typeof import('react/jsx-dev-runtime')>();
  return { ...actual, jsxDEV: (...args: Parameters<typeof actual.jsxDEV>) => {
    const props = args[1] as Record<string, unknown>;
    if (typeof props.id === 'string') fields.set(props.id, props);
    if (props.role === 'switch' && typeof props['aria-label'] === 'string') fields.set(props['aria-label'], props);
    return actual.jsxDEV(...args);
  } };
});
vi.mock('react/jsx-runtime', async (original) => {
  const actual = await original<typeof import('react/jsx-runtime')>();
  const capture = (render: typeof actual.jsx) => (...args: Parameters<typeof actual.jsx>) => {
    const props = args[1] as Record<string, unknown>;
    if (typeof props.id === 'string') fields.set(props.id, props);
    if (props.role === 'switch' && typeof props['aria-label'] === 'string') fields.set(props['aria-label'], props);
    return render(...args);
  };
  return { ...actual, jsx: capture(actual.jsx), jsxs: capture(actual.jsxs) };
});
afterEach(() => { vi.restoreAllMocks(); fields.clear(); });

describe('deployment fields', () => {
  it.each([
    [{}, 'Only Primary (default)', undefined, 'Not included'],
    [{ deploymentMode: 'primary-secondary' }, 'Primary + Secondary', undefined, 'Select a secondary region'],
    [{ drRegion: 'eu-madrid-1' }, 'Primary + Secondary', undefined, 'Secondary region: eu-madrid-1'],
    [{ tenancyHomeRegion: 'ca-toronto-1' }, 'Only Primary (default)', 'eu-frankfurt-1', 'Not included'],
    [{ stackScope: 'regional', tenancyHomeRegion: 'ca-toronto-1', homeRegion: 'eu-madrid-1' }, 'Secondary (DR)', 'eu-madrid-1', 'Secondary region: eu-frankfurt-1'],
  ] as const)('shows mode and regions for %j', (settings, mode, primary, dr) => {
    const model = emptyLzModel();
    Object.assign(model.foundation, settings);
    const html = renderToStaticMarkup(<WizardProvider initialModel={model}><DeploymentDescription /></WizardProvider>);
    expect(html).toContain('<dl id="lz-deployment-description" class="foundation-facts">');
    expect(html).toContain(`<dt>Deployment mode</dt><dd>${mode}</dd>`);
    if (primary) expect(html).toContain(`<dt>Primary region</dt><dd>${primary}</dd>`);
    else expect(html).not.toContain('<dt>Primary region</dt>');
    if (dr.startsWith('Secondary region: ')) {
      const region = dr.slice('Secondary region: '.length);
      expect(html).toContain(`<dt>Disaster recovery</dt><dd class="deployment-secondary-value"><span>Secondary region:</span> <span>${region}</span></dd>`);
    } else {
      expect(html).toContain(`<dt>Disaster recovery</dt><dd>${dr}</dd>`);
    }
  });

  it.each([
    ['eu-frankfurt-1', undefined, 1, 1],
    ['eu-madrid-1', undefined, 1, 1],
    ['eu-frankfurt-1', 'eu-amsterdam-1', 2, 2],
    ['eu-madrid-1', 'eu-amsterdam-1', 2, 2],
  ] as const)('summarizes Home=%s and Secondary=%s as %i configurations and %i stacks', (home, secondary, configurations, stacks) => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { tenancyHomeRegion: home, drRegion: secondary,
      deploymentMode: secondary ? 'primary-secondary' : 'primary-only' });
    const html = renderDeployment(model);
    expect(html).toContain(`${configurations} Studio configuration${configurations === 1 ? '' : 's'} · ${stacks} deployment ORM stack${stacks === 1 ? '' : 's'}`);
    const table = html.match(/<table aria-label="ORM deployment stacks">[\s\S]*?<\/table>/)?.[0];
    expect(table).toBeDefined();
    expect(table).toContain('<tr aria-current="true"><th scope="row">Stack 1 · Primary<small class="deployment-current">Current deployment</small></th><td>eu-frankfurt-1</td>');
    expect(table?.match(/Current deployment/g)).toHaveLength(1);
    if (secondary) {
      const row = table?.match(/<tr><th scope="row">Stack 2 · Secondary[\s\S]*?<\/tr>/)?.[0];
      expect(row).toContain('>DR deployment</button>');
      expect(row).toContain(`<td>${secondary}</td>`);
    }
    else expect(table).not.toContain('Stack 2');
    if (home !== model.foundation.region) expect(table).toContain(`Global resources in Home (${home})`);
    expect(html.indexOf('aria-label="Deployment summary"')).toBeGreaterThan(html.indexOf('id="lz-region"'));
    expect(html.indexOf('aria-label="Deployment summary"')).toBeLessThan(html.indexOf('id="lz-region-help"'));
  });

  it('marks Stack 2 as the current deployment in the Secondary configuration', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { stackScope: 'regional', homeRegion: 'eu-madrid-1', region: 'eu-amsterdam-1' });
    const html = renderDeployment(model);
    expect(html).toContain('<tr aria-current="true"><th scope="row">Stack 2 · Secondary<small class="deployment-current">Current deployment</small>');
    expect(html.match(/Current deployment/g)).toHaveLength(1);
  });

  it('waits for all required regions before showing deployment counts', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = 'eu-frankfurt-1';
    model.foundation.deploymentMode = 'primary-secondary';
    expect(renderDeployment(model)).not.toContain('aria-label="Deployment summary"');
    model.foundation.drRegion = model.foundation.region;
    expect(renderDeployment(model)).not.toContain('aria-label="Deployment summary"');
  });

  it('marks Secondary region as required and invalid until a different valid region is selected', () => {
    const model = emptyLzModel();
    model.foundation.deploymentMode = 'primary-secondary';
    const html = renderDeployment(model);
    expect(fields.get('lz-dr-region')).toMatchObject({ required: true, 'aria-invalid': true });
    expect(html).toContain('<option value="" selected="">Select secondary region</option>');
    expect(html).toContain('Select a secondary region.');
    model.foundation.drRegion = model.foundation.region;
    renderDeployment(model);
    expect(fields.get('lz-dr-region')?.['aria-invalid']).toBe(true);
    model.foundation.drRegion = 'eu-amsterdam-1';
    renderDeployment(model);
    expect(fields.get('lz-dr-region')?.['aria-invalid']).toBeUndefined();
  });

  it('marks missing Home and Primary regions as required and invalid', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = undefined;
    model.foundation.region = '';
    const html = renderDeployment(model);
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
    renderDeployment(model);
    for (const id of ['lz-tenancy-home-region', 'lz-region']) {
      expect(fields.get(id)?.['aria-invalid']).toBeUndefined();
    }
  });

  it('marks Home, Primary and Secondary with a shared footnote linking to the region reference', () => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = 'eu-madrid-1';
    model.foundation.region = 'eu-frankfurt-1';
    model.foundation.drRegion = 'eu-amsterdam-1';
    model.foundation.deploymentMode = 'primary-secondary';
    const html = renderDeployment(model);
    const referenceLinks = [...html.matchAll(/<a\b[^>]*aria-label="View region reference \(opens in a new tab\)"[^>]*>[\s\S]*?<\/a>/g)];
    expect(referenceLinks).toHaveLength(1);
    const [link] = referenceLinks[0];
    expect(link).toContain('href="/reference/regions"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain('<svg');
    expect(html).toContain('Home region (input 1)<sup aria-hidden="true"> *</sup>');
    expect(html).toContain('Primary region (input 2)<sup aria-hidden="true"> *</sup>');
    expect(html).not.toContain('Reference guide');
    expect(html).toMatch(/<select[^>]*id="lz-tenancy-home-region"[\s\S]*?<option value="eu-madrid-1" selected="">/);
    expect(html).toContain('Home region (input 1)');
    expect(html).toContain('Primary region (input 2)');
    expect(html).toContain('Secondary region (input 3)<sup aria-hidden="true"> *</sup>');
    const stackRows = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1].split('</tr>');
    expect(stackRows?.[0]).toContain('ORM stack detects Home region automatically. Home and Primary can share a region.');
    expect(stackRows?.[1]).toContain('Recovery resources in a region other than Primary. Run after Stack 1.');
    expect(html).not.toContain('<strong>Primary region:</strong>');
    expect(html.indexOf('id="lz-region-help"')).toBeGreaterThan(html.indexOf('id="lz-dr-region"'));
    expect(html.indexOf(link)).toBeGreaterThan(html.indexOf('id="lz-region-help"'));
    expect(html.indexOf('id="lz-tenancy-home-region"')).toBeLessThan(html.indexOf('id="lz-region"'));
    expect(html.indexOf('id="lz-region"')).toBeLessThan(html.indexOf('id="lz-dr-region"'));
  });

  it('offers only Primary and Primary + Secondary flows and hides Secondary region for Only Primary', () => {
    const html = renderDeployment(emptyLzModel());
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
    renderDeployment(model);
    const select = fields.get('lz-region');
    (select!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void)({ target: { value: 'eu-amsterdam-1' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', expect.objectContaining({ region: 'eu-amsterdam-1', regionShortName: 'ams' }));
  });

  it('keeps the complete stack scope and custom short name when enabling Secondary', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'fr2';
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    renderDeployment(model);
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
    renderDeployment(model);
    const changeMode = fields.get('lz-deployment-type')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changeMode({ target: { value: mode } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', {
      ...model.foundation, stackScope: 'complete', deploymentMode: mode,
      region: 'eu-frankfurt-1', regionShortName: shortName, drRegion,
      homeRegion: undefined, homeRegionShortName: undefined,
    });
  });

  it('uses the chosen Primary and region for the action in an independent regional design', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField: vi.fn(), reset: vi.fn(), vcnErrors: {} });
    const region = 'eu-amsterdam-1';
    const primary = { id: 'selected', name: 'New Primary', realm: 'oc1', region: 'eu-frankfurt-1', secondaryRegion: region };
    const linked = { id: 'linked', name: 'Regional', createdAt: '', updatedAt: '', model };
    const lookup = vi.spyOn(store, 'findLinkedSecondary').mockImplementation((id, target) =>
      id === primary.id && target === region ? linked : null);
    const state = vi.mocked(useState);
    function renderPicker(target: string) {
      state.mockReturnValueOnce([true, vi.fn()])
        .mockReturnValueOnce([primary.id, vi.fn()])
        .mockReturnValueOnce([target, vi.fn()]);
      return renderToStaticMarkup(<DeploymentSection currentDesignId="standalone" primaryDesigns={[primary]} onUsePrimary={vi.fn()} />);
    }
    expect(renderPicker(region)).toContain('>Open Secondary configuration</button>');
    expect(lookup).toHaveBeenCalledWith(primary.id, region);
    expect(renderPicker('eu-madrid-1')).toContain('>Configure secondary deployment</button>');
  });

  it('allows opening Secondary only when the region fields and short name are valid', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { deploymentMode: 'primary-secondary', tenancyHomeRegion: 'eu-madrid-1', drRegion: 'eu-amsterdam-1' });
    const configure = vi.fn();
    const button = () => {
      const row = renderDeployment(model, configure).match(/<tr><th scope="row">Stack 2 · Secondary[\s\S]*?<\/tr>/)?.[0];
      return row?.match(/<button[^>]*>DR deployment<\/button>/)?.[0];
    };
    expect(button()).toContain('aria-label="DR deployment: Configure secondary deployment"');
    expect(button()).toContain('title="Configure secondary deployment"');
    expect(button()).not.toContain('disabled');
    model.foundation.tenancyHomeRegion = '';
    expect(button()).toBeUndefined();
    model.foundation.tenancyHomeRegion = 'eu-madrid-1';
    model.foundation.region = '';
    expect(button()).toBeUndefined();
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
    renderDeployment(model);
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
    renderDeployment(model);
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
    renderDeployment(model);
    const changeHome = fields.get('lz-tenancy-home-region')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changeHome({ target: { value: 'eu-madrid-1' } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', {
      ...model.foundation, tenancyHomeRegion: 'eu-madrid-1',
    });
  });
});

describe('Foundation', () => {
  it('groups General and Environments in Foundation and keeps location fields in Deployment', () => {
    const model = emptyLzModel();
    const foundation = renderFoundation(model);
    const deployment = renderDeployment(model);
    expect(foundation).toContain('id="saved-lz-name"');
    expect(foundation).toContain('id="lz-realm"');
    expect(foundation).toContain('id="foundation-environments-title"');
    expect(foundation.indexOf('id="lz-general-title"')).toBeLessThan(foundation.indexOf('id="foundation-environments-title"'));
    expect(foundation).not.toContain('id="lz-deployment-type"');
    expect(foundation).not.toContain('id="lz-region"');
    expect(deployment).toContain('id="lz-deployment-type"');
    expect(deployment).toContain('id="lz-region"');
    expect(deployment).not.toContain('id="lz-general-title"');
    expect(deployment).not.toContain('id="foundation-environments-title"');
  });

  it.each([1, 2] as const)('edits saved CIS level %i in General with its benchmark help', (level) => {
    const model = emptyLzModel();
    model.foundation.cisLevel = level;
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    const html = renderFoundation(model);
    const general = html.match(/<section[^>]*aria-labelledby="lz-general-title"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    expect(general?.match(/id="lz-cis-level"/g)).toHaveLength(1);
    expect(general).toContain('aria-label="About CIS benchmark level"');
    expect(general).toContain('About CIS benchmark profiles');
    const select = general?.match(/<select[^>]*id="lz-cis-level"[^>]*>([\s\S]*?)<\/select>/)?.[1];
    expect(select).toContain(`<option value="${level}" selected="">`);
    const nextLevel = level === 1 ? 2 : 1;
    const changeLevel = fields.get('lz-cis-level')!.onChange as (event: ChangeEvent<HTMLSelectElement>) => void;
    changeLevel({ target: { value: String(nextLevel) } } as ChangeEvent<HTMLSelectElement>);
    expect(setField).toHaveBeenCalledWith('foundation', { ...model.foundation, cisLevel: nextLevel });
    expect(setField).toHaveBeenCalledTimes(1);
    expect(renderDeployment(model)).not.toContain('id="lz-cis-level"');
  });

  it('shows the environment fields without IAM, Security or notification controls', () => {
    const html = renderFoundation(emptyLzModel());
    expect(html).toContain('Environment 1 name');
    expect(html).toContain('New environment name');
    expect(html).not.toContain('Identity domain name');
    expect(html).not.toContain('Notification emails');
    expect(html).not.toContain('Enable OCI Bastion');
    expect(html).not.toContain('Security zone for');
  });

  it('pairs each region with its code and separates catalog values from the editable Primary prefix', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { tenancyHomeRegion: 'eu-frankfurt-1', regionShortName: 'FR2',
      deploymentMode: 'primary-secondary', drRegion: 'eu-amsterdam-1' });
    const html = renderDeployment(model);
    const fieldOrder = ['lz-tenancy-home-region', 'lz-tenancy-home-short-name', 'lz-region', 'lz-region-short-name', 'lz-dr-region', 'lz-secondary-region-short-name'];
    expect([...html.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]).filter((id) => fieldOrder.includes(id))).toEqual(fieldOrder);
    expect(fields.get('lz-tenancy-home-short-name')).toMatchObject({ readOnly: true, value: 'fra' });
    expect(fields.get('lz-region-short-name')).toMatchObject({ readOnly: false, value: 'FR2' });
    expect(fields.get('lz-secondary-region-short-name')).toMatchObject({ readOnly: true, value: 'ams' });
    const summary = renderToStaticMarkup(<WizardProvider initialModel={model}><DeploymentDescription /></WizardProvider>);
    expect(summary).not.toContain('<dt>Primary region</dt>');
    expect(summary).not.toContain('FR2');
    for (const code of ['fra', 'ams']) {
      expect(summary).toContain(`<span>Short name</span> ${code}</dd>`);
    }
  });

  it('shows the imported or inherited Primary prefix in Secondary and lets the operator edit its own prefix', () => {
    const dr = emptyLzModel();
    Object.assign(dr.foundation, { stackScope: 'regional', tenancyHomeRegion: 'eu-madrid-1', homeRegion: 'eu-frankfurt-1',
      homeRegionShortName: 'FR2', region: 'eu-amsterdam-1', regionShortName: 'AM2' });
    renderDeployment(dr);
    expect(fields.get('lz-tenancy-home-short-name')).toMatchObject({ value: 'mad', readOnly: true });
    expect(fields.get('lz-primary-region-short-name')).toMatchObject({ value: 'FR2', readOnly: true });
    expect(fields.get('lz-region-short-name')).toMatchObject({ value: 'AM2', readOnly: false });
    delete dr.foundation.homeRegionShortName;
    renderDeployment(dr);
    expect(fields.get('lz-primary-region-short-name')).toMatchObject({ value: 'fra' });
    const home = emptyLzModel();
    Object.assign(home.foundation, { tenancyHomeRegion: 'eu-paris-1', region: 'eu-frankfurt-1', regionShortName: 'FX3' });
    renderToStaticMarkup(<WizardProvider initialModel={dr} homeSource={{ id: 'primary', model: home }}><DeploymentSection /></WizardProvider>);
    expect(fields.get('lz-tenancy-home-short-name')).toMatchObject({ value: 'cdg', readOnly: true });
    expect(fields.get('lz-primary-region-short-name')).toMatchObject({ value: 'FX3', readOnly: true });
    expect(fields.get('lz-region-short-name')).toMatchObject({ value: 'AM2', readOnly: false });
  });

  it('keeps a custom region short name editable', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'fr2';
    const input = renderDeployment(model).match(/<input\b[^>]*id="lz-region-short-name"[^>]*>/)?.[0];
    expect(input).toContain('value="fr2"');
    expect(input).toContain('maxLength="3"');
    expect(input).not.toContain('required');
    expect(input).not.toMatch(/readOnly|disabled|aria-invalid="true"/i);
  });

  it('associates an invalid short name with its inline error', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = ' fr2';
    const html = renderDeployment(model);
    expect(html).toMatch(/id="lz-region-short-name"[^>]*aria-invalid="true"/);
    expect(html).toMatch(/id="lz-region-short-name"[^>]*aria-describedby="lz-region-short-name-error"/);
    expect(html).toContain('id="lz-region-short-name-error"');
    expect(html).toContain('Use 3 characters or fewer for the region short name.');
  });

  it.each(['', 'a-b', ' a '])('adds no required or format rule to region short names: %j', (value) => {
    const model = emptyLzModel();
    model.foundation.regionShortName = value;
    const input = renderDeployment(model).match(/<input\b[^>]*id="lz-region-short-name"[^>]*>/)?.[0];
    expect(input).not.toMatch(/required|pattern=|aria-invalid="true"/);
  });

  it('edits the existing domain and regional scanning in a standalone Secondary', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { stackScope: 'regional', homeRegion: 'eu-madrid-1', identityDomainName: 'identity.primary' });
    const setField = vi.fn();
    vi.spyOn(context, 'useWizard').mockReturnValue({ model, setField, reset: vi.fn(), vcnErrors: {} });
    const html = renderFoundation(model);
    expect(html).toContain('Secondary settings');
    const domain = fields.get('secondary-identity-domain-name')!;
    expect(domain.value).toBe('identity.primary');
    (domain.onChange as (e: ChangeEvent<HTMLInputElement>) => void)({ target: { value: 'finance-domain' } } as ChangeEvent<HTMLInputElement>);
    expect(buildConfig({ ...model, foundation: setField.mock.lastCall![1] }).identity_domains?.common.display_name).toBe('finance-domain');
    const scanning = fields.get('Enable Vulnerability Scanning in Secondary')!;
    expect(scanning['aria-checked']).toBe(true);
    (scanning.onClick as () => void)();
    expect(buildConfig({ ...model, foundation: setField.mock.lastCall![1] }).enable_vulnerability_scanning).toBe(false);
    model.foundation.identityDomainName = 'bad domain';
    expect(renderFoundation(model)).toContain('id="secondary-identity-domain-name-error"');
    expect(validateIdentityDomain(model)[0]).toContain('Foundation → Secondary settings');
  });

  it('keeps standalone Secondary settings out of Primary and linked Secondary configurations', () => {
    const primary = emptyLzModel();
    expect(renderFoundation(primary)).not.toContain('id="secondary-settings-heading"');
    const dr = structuredClone(primary);
    dr.foundation.stackScope = 'regional';
    for (const homeSource of [{ id: 'source', model: primary }, { id: 'source' }]) {
      const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={dr} homeSource={homeSource}>
        <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
      </WizardProvider></MemoryRouter>);
      expect(html).not.toContain('id="secondary-identity-domain-name"');
      expect(html).not.toContain('Enable Vulnerability Scanning in Secondary');
    }
  });

  it('inherits and locks all three region inputs for a linked Secondary draft', () => {
    const home = emptyLzModel();
    const dr = structuredClone(home);
    Object.assign(dr.foundation, { stackScope: 'regional', region: '', regionShortName: '' });
    Object.assign(home.foundation, { deploymentMode: 'primary-secondary', drRegion: 'ca-toronto-1' });
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={dr} homeSource={{ id: 'saved-home', model: home }}>
      <FoundationStep name="Recovery" onNameChange={() => {}} onNameBlur={() => {}} />
      <DeploymentSection />
    </WizardProvider></MemoryRouter>);
    expect(html).toMatch(/id="lz-deployment-type"[^>]+disabled/);
    expect(html).toMatch(/id="lz-realm"[^>]+disabled/);
    expect(html).toMatch(/id="lz-home-region"[^>]+disabled/);
    expect(html).toMatch(/id="lz-tenancy-home-region"[^>]+disabled/);
    expect(fields.get('lz-region')).toMatchObject({ value: 'ca-toronto-1', disabled: true });
    expect(fields.get('lz-region-short-name')).toMatchObject({ value: 'yyz', readOnly: false });
    renderDeployment(dr);
    expect(fields.get('lz-region')?.disabled).toBeFalsy();
  });

});

describe('Foundation environments', () => {
  it('associates duplicate names with their inline validation', () => {
    const model = emptyLzModel();
    model.environments[1].name = 'PROD';
    const html = renderFoundation(model);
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
    const html = renderFoundation(model);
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
    expect(renderFoundation(model)).toContain('No Primary environments. Hub and shared services only.');
  });
});
