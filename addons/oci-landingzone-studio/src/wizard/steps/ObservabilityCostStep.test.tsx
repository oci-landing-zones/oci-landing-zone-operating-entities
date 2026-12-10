import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../../model/defaults';
import { WizardProvider } from '../wizardContext';
import ObservabilityCostStep, { GovernanceSummary } from './ObservabilityCostStep';
import { buildConfig } from '../../services/lzConfig';
import { importConfig, resolveImportedFinOps } from '../../services/importConfig';
import { addCostCenters, defaultCostGovernance, importCostGovernance } from '../../services/costGovernance';
import type { GeneratedResourceInventory } from '../../services/generatedResources';
import type { LzModel } from '../../model/types';

function taggedModel() {
  const model = emptyLzModel();
  model.foundation.costGovernance = defaultCostGovernance();
  return model;
}

const unitAssignments = { IT: 'CC12345', Retail: 'CC2' };

function modelWithAssignedUnits() {
  const model = taggedModel();
  const cfg = model.foundation.costGovernance!;
  cfg.tagValueLists = { 'tag-lz-cost-center': 'CC12345, CC2', 'tag-lz-business-unit': 'IT, Retail' };
  cfg.costCenterBusinessUnits = { CC12345: 'IT', CC2: 'Retail' };
  return model;
}

function businessUnitRows(html: string) {
  const list = html.match(/<ul[^>]*aria-label="Business units"[^>]*>[\s\S]*?<\/ul>/)?.[0];
  const rows = list?.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) ?? [];
  expect(rows).toHaveLength(2);
  return rows;
}

function render(model: LzModel) {
  return renderToStaticMarkup(<WizardProvider initialModel={model}><ObservabilityCostStep /></WizardProvider>);
}

describe('Governance summary', () => {
  function summary(model: LzModel, home?: LzModel, inventory?: GeneratedResourceInventory) {
    return renderToStaticMarkup(<WizardProvider initialModel={model} homeSource={home && { id: 'home', model: home }}>
      <GovernanceSummary inventory={inventory} />
    </WizardProvider>);
  }

  it('counts only the budgets selected for deployment, including imported designs with none', () => {
    const model = emptyLzModel();
    expect(summary(model)).toContain('<dt>Budgets</dt><dd>1</dd>');
    const source = buildConfig(model);
    delete source.cost_governance;
    const imported = resolveImportedFinOps(importConfig(source), null);
    expect(summary(imported)).toContain('<dt>Budgets</dt><dd>0</dd>');
    expect(summary(imported)).toContain('<dt>Notifications</dt><dd>No budgets</dd>');
  });

  it('shows the validity of shared budget recipients independently of operational notifications', () => {
    const model = emptyLzModel();
    const cfg = model.foundation.costGovernance!;
    model.foundation.notifications!.default = 'operations@example.com';
    const warning = '<dt>Notifications</dt><dd class="foundation-summary-error">Review recipients</dd>';
    for (const recipients of ['', 'email.address@example.com', 'invalid', 'one@example.com,two@example.com']) {
      cfg.recipients = recipients;
      expect(summary(model)).toContain(warning);
    }
    model.foundation.notifications!.default = '';
    cfg.recipients = 'finops@example.com';
    const html = summary(model);
    expect([...html.matchAll(/<dt>([^<]+)<\/dt>/g)].map((match) => match[1])).toEqual(['FinOps tags', 'Budgets', 'Notifications', 'Dedicated bucket for audit logs']);
    expect(html).toContain('<dt>Notifications</dt><dd>Configured</dd>');
  });

  it('checks active budgets with imported default recipients and per-budget overrides', () => {
    const model = emptyLzModel();
    const cfg = model.foundation.costGovernance = importCostGovernance({
      default_budget_recipent_emails: ['ops@example.com', 'finops@example.com'],
      budgets: { 'BUDGET-LANDINGZONE-KEY': {}, 'BUDGET-COST-CENTER-CC12345-KEY': { recipients: 'cost-team@example.com' } },
    });
    expect(summary(model)).toContain('<dt>Notifications</dt><dd>Configured</dd>');
    cfg.budgets['BUDGET-COST-CENTER-CC12345-KEY'].recipients = 'invalid';
    expect(summary(model)).toContain('Review recipients');
    cfg.removedBudgets = [...cfg.removedBudgets ?? [], 'BUDGET-COST-CENTER-CC12345-KEY'];
    expect(summary(model)).toContain('<dt>Notifications</dt><dd>Configured</dd>');
  });

  it('lists only audit bucket names in the current region and distinguishes pending and empty previews', () => {
    const home = emptyLzModel();
    const regional = emptyLzModel();
    regional.foundation.stackScope = 'regional';
    const inventory: GeneratedResourceInventory = { compartments: [], groups: [], auditArchive: [
      { id: 'auditconnector:a', kind: 'auditconnector', compartmentKey: 'security', items: [{ key: 'connector', name: 'audit-connector' }] },
    ] };
    const label = '<dt>Dedicated bucket for audit logs</dt><dd>';
    expect(summary(regional, home)).toContain(label + 'Pending preview</dd>');
    expect(summary(regional, home, inventory)).toContain(label + 'None</dd>');
    inventory.auditArchive!.push({ id: 'auditbucket:b', kind: 'auditbucket', compartmentKey: 'security', items: [
      { key: 'first', name: 'audit-region-one' }, { key: 'second', name: 'audit-region-two' },
    ] });
    expect(summary(regional, home, inventory)).toContain(label + 'audit-region-one, audit-region-two</dd>');
  });

  it('uses Home budget recipients in Secondary and identifies an unavailable Home design', () => {
    const home = emptyLzModel();
    const regional = emptyLzModel();
    regional.foundation.stackScope = 'regional';
    const html = summary(regional, home);
    expect(html).toContain('<dt>Budgets</dt><dd>1 in Home</dd>');
    expect(html).toContain('Review recipients');
    home.foundation.costGovernance!.recipients = 'home-finops@example.com';
    expect(summary(regional, home)).toContain('<dt>Notifications</dt><dd>Configured</dd>');
    expect(summary(regional)).toContain('<dt>Notifications</dt><dd>Managed in Home</dd>');
    expect(summary(regional)).toContain('<dt>Budgets</dt><dd>Managed in Home</dd>');
  });
});

function inheritedValues(html: string, tag: string) {
  const list = html.match(new RegExp(`<ul[^>]*aria-label="Values for tag-lz-${tag}"[^>]*>([\\s\\S]*?)</ul>`));
  expect(list, `Inherited values for ${tag}`).not.toBeNull();
  return [...list![1].matchAll(/<li\b[^>]*>([^<]*)<\/li>/g)].map((item) => item[1]);
}

describe('observability and cost settings', () => {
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
  it('keeps budgets for all configured cost centers together without duplicates', () => {
    const model = taggedModel();
    model.foundation.costGovernance = addCostCenters(defaultCostGovernance(), 'CC12346');
    model.foundation.costGovernance.additionalBudgets!['BUDGET-CUSTOM-DRAFT-KEY'] = { name: 'budget-draft', amount: 500, thresholdValue: 80, recipients: '', tagName: 'tag-lz-cost-center', tagValue: '' };
    model.foundation.costGovernance.additionalBudgets!['BUDGET-CUSTOM-MANUAL-KEY'] = { name: 'budget-manual', amount: 500, thresholdValue: 80, recipients: '', tagName: 'tag-lz-cost-center', tagValue: 'CC12346' };
    const html = render(model);
    const first = html.indexOf('Remove budget budget-cost-center-cc12345');
    const second = html.indexOf('Remove budget budget-cost-center-cc12346');
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(second).toBeLessThan(html.indexOf('Remove budget budget-business-unit-it'));
    expect(second).toBeLessThan(html.indexOf('Remove budget budget-draft'));
    expect(html.indexOf('Remove budget budget-manual')).toBeGreaterThan(html.indexOf('Remove budget budget-draft'));
    expect(html.indexOf('Remove budget budget-manual')).toBeGreaterThan(html.indexOf('Remove budget budget-proj1'));
    expect(html.match(/aria-label="Remove budget budget-cost-center-cc12346"/g)).toHaveLength(1);
  });
  it('groups each unit’s actions and assigned cost centers before the closed add editor', () => {
    const html = render(modelWithAssignedUnits());
    expect(html).toMatch(/<button[^>]*>Add business unit<\/button>/);
    expect(html).not.toContain('New business unit');
    const deleteIcon = html.match(/<button[^>]*aria-label="Remove cost center CC12345"[^>]*>(<svg[\s\S]*?<\/svg>)<\/button>/)?.[1];
    expect(deleteIcon).toBeDefined();
    const rows = businessUnitRows(html);
    for (const [unit, center] of Object.entries(unitAssignments)) {
      const edit = `aria-label="Edit business unit ${unit}"`;
      const remove = `aria-label="Remove business unit ${unit}"`;
      const row = rows.find((item) => item.includes(edit));
      expect(row).toBeDefined();
      expect(row!.indexOf(remove)).toBeGreaterThan(row!.indexOf(edit));
      const removeButton = row!.match(new RegExp(`<button[^>]*${remove}[^>]*>([\\s\\S]*?)</button>`));
      expect(removeButton?.[1]).toBe(deleteIcon);
      const selector = `aria-label="Cost centers for ${unit}"`;
      expect(row!.indexOf(selector)).toBeGreaterThan(row!.indexOf(remove));
      expect(row).toMatch(new RegExp(`${selector}[^>]*>${center}</summary>`));
      expect(html.indexOf('>Add business unit</button>')).toBeGreaterThan(html.indexOf(selector));
    }
  });
  it('disables cost centers already assigned to another business unit', () => {
    const model = taggedModel();
    model.foundation.costGovernance = { requireTagValues: false, useSingleRecipient: true, recipients: 'ops@example.com', budgets: {},
      tagValueLists: { 'tag-lz-cost-center': 'CC12345, CC2', 'tag-lz-business-unit': 'IT, Retail' }, costCenterBusinessUnits: { CC12345: 'IT' } };
    const html = render(model);
    expect(html).toMatch(/aria-label="CC12345 for business unit IT" checked=""/);
    expect(html).toMatch(/aria-label="CC12345 for business unit Retail" disabled=""/);
    expect(html).toContain('CC12345 · Assigned to IT');
    expect(html).not.toMatch(/aria-label="CC2 for business unit Retail" disabled/);
  });
  it('lists values from the current platforms, environments and projects despite old manual overrides', () => {
    const model = taggedModel();
    model.environments[0].name = 'staging-custom';
    model.projects[0].name = 'payments';
    model.foundation.costGovernance = { requireTagValues: false, useSingleRecipient: true, recipients: 'ops@example.com', budgets: {}, tagValueLists: { 'tag-lz-environment': 'obsolete', 'tag-lz-project': 'obsolete', 'tag-lz-platform': 'obsolete' } };
    const html = render(model);
    expect(inheritedValues(html, 'platform')).toEqual(['network', 'security', 'observability', 'iam', 'governance']);
    expect(inheritedValues(html, 'environment')).toEqual(['shared', 'staging-custom', 'preprod']);
    expect(inheritedValues(html, 'project')).toEqual(['notapplicable', 'payments']);
    model.environments[0].name = 'production'; model.projects = [];
    const updated = render(model);
    expect(inheritedValues(updated, 'environment')).toEqual(['shared', 'production', 'preprod']);
    expect(inheritedValues(updated, 'project')).toEqual(['notapplicable']);
  });
  it.each([['form', false], ['sidebar', true]] as const)('keeps business unit assignment guidance in the help dialog in the %s', (_view, tagsOnly) => {
    const html = renderToStaticMarkup(
      <WizardProvider initialModel={taggedModel()}><ObservabilityCostStep tagsOnly={tagsOnly} /></WizardProvider>,
    );
    expect(html).not.toContain('aria-label="Cost Centers to Business Unit: N:1 relationship"');
    const rows = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g) ?? [];
    const costCenterRow = rows.find((row) => row.includes('<code>tag-lz-cost-center</code>'));
    const businessUnitRow = rows.find((row) => row.includes('<code>tag-lz-business-unit</code>'));
    expect(costCenterRow).toBeDefined();
    expect(costCenterRow).not.toContain('<figure');
    const [tagCell, valuesCell] = businessUnitRow?.match(/<td\b[^>]*>[\s\S]*?<\/td>/g) ?? [];
    expect(tagCell).toContain('aria-label="About tag-lz-business-unit"');
    expect(tagCell).toContain('role="dialog"');
    expect(valuesCell).toContain('aria-label="Cost centers for IT"');
    for (const text of ['Resources inherit their business unit from their cost center.',
      'Each business unit needs at least one cost center. Each cost center belongs to only one business unit.']) {
      expect(tagCell).toContain(text);
      expect(valuesCell).not.toContain(text);
    }
    expect(valuesCell).not.toMatch(/Business unit values are assigned|Each business unit requires at least one cost center/);
  });
  it('orders FinOps/Governance tags before Budgets without Notifications', () => {
    const model = taggedModel();
    model.environments[0].name = 'staging-custom';
    model.projects[0].name = 'payments';
    const html = render(model);
    const tags = html.match(/<section[^>]*aria-labelledby="cost-governance-tags-title"[\s\S]*?<\/section>/)?.[0];
    const budgets = html.match(/<section[^>]*aria-labelledby="cost-budgets-title"[\s\S]*?<\/section>/)?.[0];
    expect(tags).toBeDefined();
    expect(budgets).toBeDefined();
    expect(html).not.toContain('observability-notifications-title');
    expect(html.indexOf('id="cost-budgets-title"')).toBeGreaterThan(html.indexOf('FinOps/Governance tags'));
    for (const name of ['cost-center', 'business-unit', 'owner', 'platform', 'environment', 'project']) {
      expect(tags).toContain(`tag-lz-${name}`);
    }
    expect(tags).toContain('staging-custom');
    expect(tags).toContain('payments');
    expect(tags).toContain('with required values and their associated tag-based budgets in generated JSON.');
    expect(tags).toMatch(/type="email" aria-label="Owner email"[^>]*value=""/);
    expect(tags).toContain('id="cost-owner-email-error"');
    expect(tags).toMatch(/aria-label="Owner email"[^>]*aria-invalid="true"/);
    expect(tags).not.toContain('LOV for tag-lz-owner');
    expect(tags).toContain('Owner uses one email for all resources.');
    expect(tags).toMatch(/<th[^>]*>Allowed values<\/th>/);
    expect(tags).not.toContain('>Configuration</th>');
    const tagRows = tags!.match(/<tr\b[^>]*>\s*<td\b[\s\S]*?<\/tr>/g) ?? [];
    const costCenterRow = tagRows.find((row) => row.includes('<code>tag-lz-cost-center</code>'));
    const costCenterCells = costCenterRow?.match(/<td\b[^>]*>[\s\S]*?<\/td>/g) ?? [];
    expect(costCenterCells).toHaveLength(2);
    expect(costCenterCells[0]).toContain('aria-label="About tag-lz-cost-center"');
    expect(costCenterCells[0]).toContain('role="dialog"');
    expect(costCenterCells[1]).not.toMatch(/A resource without an explicit cost center|exactly one (?:matching )?(?:cost )?center/i);
    expect(costCenterCells[1]).toContain('Platform for cost center CC12345');
    expect(costCenterCells[1]).toContain('Add cost center');
    expect(costCenterCells[1]).toContain('Environment for cost center CC12345');
    expect(costCenterCells[1]).toContain('Project for cost center CC12345');
    expect(costCenterCells[1]).toContain('Remove cost center CC12345');
    expect(costCenterCells[1]).toMatch(/aria-label="Edit cost center CC12345" aria-expanded="false" aria-controls="cost-center-advanced-0"/);
    expect(costCenterCells[1]).toContain('id="cost-center-advanced-0" hidden=""');
    expect(costCenterCells[1]).toContain('Advanced cost configuration');
    expect(costCenterCells[1].indexOf('Edit cost center CC12345')).toBeLessThan(costCenterCells[1].indexOf('Remove cost center CC12345'));
    expect(costCenterCells[1]).not.toContain('aria-label="New cost center"');
    for (const field of ['Platform', 'Environment', 'Project']) expect(costCenterCells[1]).toMatch(new RegExp(`aria-label="${field} for cost center CC12345"[^>]*>All</summary>`));
    expect(tags).not.toContain('aria-label="Show scope of tag-lz-');
    expect(tags).toMatch(/role="switch" aria-checked="true" aria-label="Enable FinOps tags"/);
    expect(tags).toMatch(/aria-label="Cost center 1"[^>]*value="CC12345"/);
    expect(tags).toContain('Add cost center');
    expect(tags).toContain('Platform for cost center CC12345');
    expect(budgets).toContain('Add tag-based budget');
    expect(tagRows.map((row) => row.match(/<code[^>]*>(tag-lz-[a-z-]+)<\/code>/)?.[1])).toEqual([
      'tag-lz-platform', 'tag-lz-environment', 'tag-lz-project', 'tag-lz-cost-center', 'tag-lz-business-unit', 'tag-lz-owner',
    ]);
    for (const unit of ['IT']) {
      expect(tags).toContain(`Cost centers for ${unit}`);
      expect(tags).toContain(`CC12345 for business unit ${unit}`);
      expect(tags).not.toContain(`Platform for business unit ${unit}`);
    }
    expect(tags).not.toContain('Cost centers for Retail');
    expect(budgets).not.toContain('budget-business-unit-retail');
    expect(budgets).not.toContain('budget-business-unit-finance');
    expect(budgets).toContain('budget-landingzone');
    expect(budgets).toContain('10,000');
    expect(budgets).toContain('Use one email for all budget alerts');
    expect(budgets).toContain('Budget name');
    expect(budgets).toContain('Monthly amount');
    expect(budgets).toContain('Alert threshold (%)');
  });

  it('explains that DR reuses Home Region governance', () => {
    const model = taggedModel();
    model.foundation.stackScope = 'regional';
    const section = render(model).match(/<section[^>]*aria-labelledby="cost-budgets-title"[\s\S]*?<\/section>/)?.[0];
    expect(section).toContain('Tags and budgets are managed in the Home Region.');
  });

  it('locks Home-owned cost governance in DR without notification settings', () => {
    const model = taggedModel(); model.foundation.stackScope = 'regional';
    model.foundation.notifications!.useSingleRecipient = false;
    const html = render(model);
    expect(html).not.toContain('id="lz-observability-network"');
    expect(html).not.toContain('id="lz-observability-security"');
    expect(html).not.toContain('id="lz-observability-cloudguard"');
    expect(html).not.toContain('id="lz-observability-iam"');
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*role="switch"[^>]*aria-label="Enable FinOps tags"[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Remove cost center CC12345"/);
  });

});

it('keeps IAM role tags and compartment budgets explained when FinOps tags are disabled', () => {
  const model = taggedModel();
  model.foundation.costGovernance = Object.assign(defaultCostGovernance(), { tagsEnabled: false });
  const html = render(model);
  expect(html).toContain('Enable FinOps tags');
  expect(html).toContain('The blueprint includes IAM role tags for tag-based access control (TBAC) in IAM policies and compartment-based budgets by default. Both remain available with or without FinOps tags.');
  expect(html).not.toContain('aria-label="Cost governance tags"');
  expect(html).not.toContain('Add tag-based budget');
  expect(html).toContain('budget-landingzone');
  expect(html).not.toContain('budget-cost-center-cc12345');
});

it('starts with the FinOps switch off and a direct email field for its single budget', () => {
  const html = render(emptyLzModel());
  const toggle = html.match(/<button[^>]*role="switch"[^>]*aria-label="Enable FinOps tags"[^>]*>/)?.[0];
  expect(toggle).toContain('aria-checked="false"');
  expect(toggle).toContain('aria-describedby="cost-tags-enabled-help"');
  expect(toggle).not.toContain('disabled=""');
  expect(html).not.toContain('Use one email for all budget alerts');
  expect(html).toContain('id="cost-budget-shared-email"');
  expect(html).not.toContain('id="cost-budget-BUDGET-LANDINGZONE-KEY-recipients"');
  expect(html).not.toContain('aria-label="Cost governance tags"');
  expect(html).not.toContain('Add tag-based budget');
});

it('clears the Owner email error state after entering a valid address', () => {
  const model = taggedModel();
  model.foundation.costGovernance!.ownerEmail = 'invalid';
  const invalid = render(model).match(/<input[^>]*aria-label="Owner email"[^>]*>/)?.[0];
  expect(invalid).toContain('aria-invalid="true"');
  expect(invalid).toContain('aria-describedby="cost-owner-email-error"');
  model.foundation.costGovernance!.ownerEmail = 'owner@example.com';
  const valid = render(model).match(/<input[^>]*aria-label="Owner email"[^>]*>/)?.[0];
  expect(valid).toContain('aria-invalid="false"');
  expect(valid).not.toContain('aria-describedby="cost-owner-email-error"');
});

it.each([true, false])('clears budget email errors after entering valid recipients (shared=%s)', (shared) => {
  const model = emptyLzModel();
  const cfg = model.foundation.costGovernance!;
  cfg.useSingleRecipient = shared;
  const id = 'cost-budget-shared-email';
  const input = (html: string) => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0];
  cfg.recipients = 'invalid';
  cfg.budgets['BUDGET-LANDINGZONE-KEY'].recipients = 'invalid';
  expect(input(render(model))).toContain('aria-invalid="true"');
  cfg.recipients = 'finops@example.com';
  cfg.budgets['BUDGET-LANDINGZONE-KEY'].recipients = 'finops@example.com';
  const valid = render(model);
  expect(input(valid)).toContain('aria-invalid="false"');
  expect(input(valid)).not.toContain('border-color:');
  expect(valid).not.toContain('class="field-error">Enter at least one notification email address.');
});

it('provides the existing tag editor and six eye controls without budgets in tags-only mode', () => {
  const model = taggedModel();
  const html = renderToStaticMarkup(<WizardProvider initialModel={model}><ObservabilityCostStep tagsOnly selectedTag="tag-lz-owner" onTagSelect={() => {}} /></WizardProvider>);
  expect(html).toContain('aria-label="Cost governance tags"');
  expect(html).toContain('>Configuration</th>');
  expect(html.match(/class="cost-tag-locator"/g)).toHaveLength(6);
  expect(html).toMatch(/aria-label="Show scope of tag-lz-owner"[^>]*aria-pressed="true"/);
  expect(html).toContain('aria-label="Owner email"');
  expect(html).not.toContain('id="cost-budgets-title"');
  expect(html).not.toContain('cost-tags-enabled-help');
});

it('keeps each unit and its inherited assignments together in the regional tags-only editor', () => {
  const model = modelWithAssignedUnits();
  model.foundation.stackScope = 'regional';
  const html = renderToStaticMarkup(<WizardProvider initialModel={model}><ObservabilityCostStep tagsOnly onTagSelect={() => {}} /></WizardProvider>);
  expect(html).toMatch(/aria-label="Owner email"[^>]*disabled=""/);
  expect(inheritedValues(html, 'platform')).toContain('network');
  const rows = businessUnitRows(html);
  for (const [unit, center] of Object.entries(unitAssignments)) {
    const row = rows.find((item) => item.includes(`>${unit}<`));
    expect(row).toBeDefined();
    expect(row).not.toContain('<button');
    const selector = row!.match(/<fieldset[^>]*>[\s\S]*?<\/fieldset>/)?.[0];
    expect(selector).toMatch(/<fieldset[^>]*disabled=""/);
    expect(selector).toMatch(new RegExp(`aria-label="Cost centers for ${unit}"[^>]*>${center}</summary>`));
  }
  expect(html).not.toContain('New business unit');
  expect(html).not.toMatch(/<button[^>]*>Add business unit<\/button>/);
  const businessUnitRow = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)?.find((row) => row.includes('<code>tag-lz-business-unit</code>'));
  const valuesCell = businessUnitRow?.match(/<td\b[^>]*>[\s\S]*?<\/td>/g)?.[1];
  expect(valuesCell).toContain('Business units are read-only in DR.');
  expect(valuesCell).toContain('aria-label="Cost centers for IT"');
  expect(html).toContain('aria-label="Show scope of tag-lz-owner"');
  expect(html).not.toContain('id="cost-budgets-title"');
});

it.each([false, true])('shows the tag configuration action only alongside enabled FinOps tags (enabled=%s)', (enabled) => {
  const model = taggedModel(); model.foundation.costGovernance!.tagsEnabled = enabled;
  const html = renderToStaticMarkup(<WizardProvider initialModel={model}><ObservabilityCostStep tagConfigurationAction={<button type="button">Show tag configuration</button>} /></WizardProvider>);
  expect(html.includes('Show tag configuration')).toBe(enabled);
  if (enabled) expect(html.indexOf('Show tag configuration')).toBeGreaterThan(html.indexOf('Enable FinOps tags'));
});

it('keeps budget errors visible while the editor is collapsed and separates the remove action', () => {
  const model = emptyLzModel();
  const cfg = model.foundation.costGovernance!;
  cfg.recipients = 'finops@example.com';
  cfg.budgets['BUDGET-LANDINGZONE-KEY'].amount = 0;
  const html = render(model);
  const summary = html.match(/<summary class="cost-budget-summary"[\s\S]*?<\/summary>/)?.[0];
  expect(summary).toBeDefined();
  expect(summary).toContain('1 field needs attention');
  expect(summary).not.toContain('<button');
  expect(html).toContain('aria-label="Remove budget budget-landingzone"');
  cfg.budgets['BUDGET-LANDINGZONE-KEY'].amount = 10000;
  expect(render(model)).not.toContain('field needs attention');
});

it('associates missing business-unit assignments with their cost-center selector', () => {
  const model = taggedModel();
  model.foundation.costGovernance!.costCenterBusinessUnits = {};
  const html = render(model);
  const selector = html.match(/<summary[^>]*aria-label="Cost centers for IT"[^>]*>/)?.[0];
  expect(selector).toContain('aria-invalid="true"');
  expect(selector).toContain('aria-describedby="cost-business-unit-IT-error"');
  expect(html).toContain('id="cost-business-unit-IT-error"');
});

it('keeps a single budget’s individual recipients editable below the budget when shared emails are disabled', () => {
  const model = emptyLzModel();
  const cfg = model.foundation.costGovernance!;
  cfg.useSingleRecipient = false;
  cfg.budgets['BUDGET-LANDINGZONE-KEY'] = { ...defaultCostGovernance().budgets['BUDGET-LANDINGZONE-KEY'], recipients: 'budget-owner@customer.test' };
  const html = render(model);
  expect(html).not.toContain('Use one email for all budget alerts');
  expect(html).toMatch(/id="cost-budget-shared-email"[^>]*value="budget-owner@customer.test"/);
  expect(html).not.toContain('id="cost-budget-BUDGET-LANDINGZONE-KEY-recipients"');
});

it('offers shared or individual email configuration when multiple budgets are present', () => {
  const model = taggedModel();
  model.foundation.costGovernance!.useSingleRecipient = false;
  const html = render(model);
  expect(html).toContain('Use one email for all budget alerts');
  expect(html).toContain('id="cost-budget-BUDGET-LANDINGZONE-KEY-recipients"');
  expect(html).not.toContain('id="cost-budget-shared-email"');
});
