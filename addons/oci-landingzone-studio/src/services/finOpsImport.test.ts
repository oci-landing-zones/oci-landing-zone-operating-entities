import { describe, expect, it } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { buildConfig } from './lzConfig';
import { importConfig, resolveImportedFinOps } from './importConfig';
import { defaultCostGovernance, importCostGovernance } from './costGovernance';

function input(): Omit<ReturnType<typeof buildConfig>, 'cost_governance'> & { cost_governance?: Record<string, unknown> } {
  const config = buildConfig(emptyLzModel());
  return { ...config, cost_governance: { ...config.cost_governance } };
}
function legacy() {
  return { ...input(), cost_governance: {
    owner_email: 'owner@customer.test', budget_recipients: 'budget@customer.test',
    tag_value_lists: { 'tag-lz-cost-center': ['TEAM'], 'tag-lz-business-unit': ['Operations'] },
    cost_center_business_units: { TEAM: 'Operations' },
    cost_center_assignments: { TEAM: { platform: null, environment: null, project: null } },
  } };
}

describe('FinOps config imports', () => {
  it('preserves a legacy config that did not specify governance', () => {
    const config = input();
    delete config.cost_governance;
    const result = importConfig(config);
    expect(result.model.foundation.costGovernance).toBeUndefined();
    expect(buildConfig(resolveImportedFinOps(result, null)).cost_governance).toBeUndefined();
  });

  it('restores base budget alert emails with Governance off', () => {
    const model = emptyLzModel();
    model.foundation.budgetAlertEmail = 'finance@customer.test, operations@customer.test';
    const exported = buildConfig(model);
    expect(exported.cost_governance).toEqual({
      tags_enabled: false,
      default_budget_recipent_emails: ['finance@customer.test', 'operations@customer.test'],
      budgets: { 'BUDGET-LANDINGZONE-KEY': {} },
    });
    const result = importConfig(exported);
    expect(result.model.foundation.costGovernance).toBeUndefined();
    expect(result.model.foundation.budgetAlertEmail?.split(/,\s*/)).toEqual(exported.cost_governance!.default_budget_recipent_emails);
    expect(result.requiresFinOpsChoice).not.toBe(true);
    expect(buildConfig(result.model)).toEqual(exported);
  });

  it('keeps Governance enabled when the base budget has a custom threshold', () => {
    const result = importConfig({ ...input(), cost_governance: {
      tags_enabled: false,
      default_budget_recipent_emails: ['finance@customer.test', 'operations@customer.test'],
      budgets: { 'BUDGET-LANDINGZONE-KEY': { threshold_value: 65 } },
    } });
    expect(result.model.foundation.costGovernance?.useSingleRecipient).toBe(true);
    expect(buildConfig(result.model).cost_governance).toMatchObject({
      default_budget_recipent_emails: ['finance@customer.test', 'operations@customer.test'],
      budgets: { 'BUDGET-LANDINGZONE-KEY': { threshold_value: 65 } },
    });
  });

  it.each(['empty', 'budget-only'])('follows Factory defaults for %s settings', (kind) => {
    const config = input();
    if (kind === 'empty') config.cost_governance = {};
    if (kind === 'budget-only') config.cost_governance = { budgets: { 'BUDGET-LANDINGZONE-KEY': { amount: 1234 } } };
    const result = importConfig(config);
    expect(result.model.foundation.costGovernance?.tagsEnabled).toBe(true);
    expect(result.requiresFinOpsChoice).not.toBe(true);
    const exported = buildConfig(resolveImportedFinOps(result, null)).cost_governance!;
    expect(Object.keys(exported.budgets)).toEqual(kind === 'budget-only' ? ['BUDGET-LANDINGZONE-KEY'] : []);
    if (kind === 'budget-only') expect(exported.budgets['BUDGET-LANDINGZONE-KEY'].amount).toBe(1234);
  });

  it('uses the Factory default for an explicit empty cost-governance block', () => {
    expect(importCostGovernance({}).tagsEnabled).toBe(true);
  });

  it('keeps global budget recipients together with a per-budget override', () => {
    const result = importConfig({ ...input(), cost_governance: {
      default_owner_email: 'owner@customer.test',
      default_budget_recipent_emails: ['finance@customer.test', 'operations@customer.test'],
      budgets: { 'BUDGET-LANDINGZONE-KEY': { recipients: 'manager@customer.test' }, 'BUDGET-ENV-PROD-KEY': {} },
    } });
    expect(result.model.foundation.costGovernance?.tagsEnabled).toBe(true);
    expect(result.requiresFinOpsChoice).not.toBe(true);
    const exported = buildConfig(result.model).cost_governance!;
    expect(exported.cost_center_assignments).toEqual({});
    expect(exported.default_budget_recipent_emails).toEqual(['finance@customer.test', 'operations@customer.test']);
    expect(result.model.foundation.costGovernance?.useSingleRecipient).toBe(false);
    expect(exported.budgets['BUDGET-LANDINGZONE-KEY'].recipients).toBe('manager@customer.test');
    expect(exported.budgets['BUDGET-ENV-PROD-KEY'].recipients).toBe('finance@customer.test,operations@customer.test');
  });

  it('reports a Factory budget target that the Studio editor cannot preserve', () => {
    expect(() => importConfig({ ...input(), cost_governance: { budgets: {
      'BUDGET-ENV-PROD-KEY': { tag: { name: 'tag-lz-environment', value: 'shared' } },
    } } })).toThrow('Studio cannot change the published target');
  });

  it.each([true, false])('exports and restores explicit tags_enabled=%s without prompting', (enabled) => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), tagsEnabled: enabled };
    const exported = buildConfig(model);
    expect(exported.cost_governance!.tags_enabled).toBe(enabled);
    const result = importConfig(exported);
    expect(result.requiresFinOpsChoice).not.toBe(true);
    expect(result.model.foundation.costGovernance!.tagsEnabled).toBe(enabled);
    expect(buildConfig(resolveImportedFinOps(result, null))).toEqual(exported);
  });

  it('requires an explicit choice for legacy metadata while keeping it disabled provisionally', () => {
    const result = importConfig(legacy());
    expect(result.requiresFinOpsChoice).toBe(true);
    expect(result.model.foundation.costGovernance!.tagsEnabled).toBe(false);
    expect(() => resolveImportedFinOps(result, null)).toThrow(/Choose.*FinOps/i);
  });

  it.each([true, false])('resolves legacy choice %s without mutating or losing business mappings', (choice) => {
    const result = importConfig(legacy());
    const before = structuredClone(result);
    const model = resolveImportedFinOps(result, choice);
    expect(model.foundation.costGovernance).toMatchObject({ tagsEnabled: choice, ownerEmail: 'owner@customer.test',
      recipients: 'budget@customer.test', costCenterBusinessUnits: { TEAM: 'Operations' } });
    expect(result).toEqual(before);
    const exported = buildConfig(model);
    expect(exported.cost_governance!.tags_enabled).toBe(choice);
    if (choice) expect(exported.cost_governance!.cost_center_business_units).toEqual({ TEAM: 'Operations' });
    expect(importConfig(exported).requiresFinOpsChoice).not.toBe(true);
  });

  it('recognizes legacy tag-based budget settings even without tag metadata', () => {
    const config = input();
    config.cost_governance = { budgets: { 'BUDGET-COST-CENTER-CC12345-KEY': { amount: 3456, alert_rule: { threshold_value: 95 } } } };
    const result = importConfig(config);
    expect(result.requiresFinOpsChoice).toBe(true);
    expect(resolveImportedFinOps(result, true).foundation.costGovernance!.budgets['BUDGET-COST-CENTER-CC12345-KEY'].amount).toBe(3456);
  });
});
