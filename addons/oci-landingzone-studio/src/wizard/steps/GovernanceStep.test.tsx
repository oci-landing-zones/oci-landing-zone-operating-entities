import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../../model/defaults';
import type { LzModel } from '../../model/types';
import { addCostCenters, defaultCostGovernance } from '../../services/costGovernance';
import { WizardProvider } from '../wizardContext';
import GovernanceStep from './GovernanceStep';

function taggedModel() {
  const model = emptyLzModel();
  model.foundation.costGovernance = { ...defaultCostGovernance(), tagsEnabled: true };
  return model;
}

function render(model: LzModel) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}><GovernanceStep /></WizardProvider>);
}

describe('Governance settings in Foundation', () => {
  it('shows compartment budgets with FinOps disabled in a design without governance settings', () => {
    const model = emptyLzModel();
    delete model.foundation.costGovernance;
    const html = render(model);
    expect(html).toMatch(/role="switch" aria-checked="false" aria-label="Configure and enforce FinOps tags"/);
    expect(html).toContain('budget-landingzone');
    expect(html).not.toContain('Add tag-based budget');
  });
  it('shows an inline repair message for a deleted cost-center environment', () => {
    const model = taggedModel();
    model.foundation.costGovernance!.costCenterFilters = {
      CC12345: { platform: null, environment: ['environment:deleted'], project: null },
    };
    const html = render(model);
    expect(html).toContain('Selection needs review');
    expect(html).toContain('selected environment is no longer available');
    expect(html).toContain('cost-center-reference-CC12345-error');
    expect(html).toContain('aria-describedby="cost-center-reference-CC12345-error"');
  });
  it('preselects CC12345 for IT and shows an inline error for cost centers without a business unit', () => {
    const model = taggedModel();
    expect(render(model)).toMatch(/aria-label="CC12345 for business unit IT" checked=""/);
    model.foundation.costGovernance = addCostCenters(defaultCostGovernance(), 'CC2');
    expect(render(model)).toContain('Cost center CC2: Assign a business unit before downloading.');
    model.foundation.costGovernance.costCenterBusinessUnits = {};
    const html = render(model);
    expect(html).not.toMatch(/aria-label="CC12345 for business unit IT" checked/);
    expect(html).toContain('Assign at least one cost center to this business unit.');
    expect(html).toContain('Cost center CC12345: Assign a business unit before downloading.');
  });
  it('hides inherited budgets for business units absent from the configured LOV', () => {
    const model = taggedModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), tagValueLists: { 'tag-lz-business-unit': 'IT' } };
    const html = render(model);
    expect(html).not.toContain('budget-business-unit-retail');
    expect(html).toContain('budget-business-unit-it');
  });
  it('uses a tag value dropdown and keeps the delete action for custom budgets', () => {
    const model = taggedModel(); const cfg = addCostCenters(defaultCostGovernance(), 'CC12346');
    cfg.additionalBudgets!['BUDGET-CUSTOM-DRAFT-KEY'] = { name: 'budget-custom-3', amount: 500, thresholdValue: 80, recipients: '', tagName: 'tag-lz-cost-center', tagValue: '' };
    model.foundation.costGovernance = cfg;
    const html = render(model);
    const picker = html.match(/<select id="budget-tag-value-BUDGET-CUSTOM-DRAFT-KEY"[\s\S]*?<\/select>/)?.[0];
    expect(picker).toContain('Choose a defined tag value');
    expect(picker).toContain('value="CC12345"');
    expect(picker).toContain('value="CC12346"');
    expect(picker).not.toContain('value="IT"');
    expect(html).toContain('aria-label="Remove budget budget-custom-3"');
  });
});
