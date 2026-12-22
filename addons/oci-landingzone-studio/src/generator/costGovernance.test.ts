import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { defaultCostGovernance } from '../services/costGovernance';
import { hubKindDefaults } from '../services/hubKinds';
import { generateOutputs } from './generate';
import { setAssetLoader } from './jsonnetVm';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync(resolve('3rd/go-jsonnet/libjsonnet.wasm')) })));

it('exports the configured budget alert and FinOps tags in the generated governance file', async () => {
  const model = emptyLzModel();
  model.environments = [];
  model.projects = [];
  model.network = { hubKind: 'hub_e', ...hubKindDefaults('hub_e') };
  const governance = { ...defaultCostGovernance(), tagsEnabled: true, ownerEmail: 'owner@example.test', recipients: 'finops@example.test' };
  const budgetKey = 'BUDGET-LANDINGZONE-KEY';
  Object.assign(governance.budgets[budgetKey], { amount: 12500, thresholdValue: 90 });
  model.foundation.costGovernance = governance;

  const generated = await generateOutputs(model);
  const output = JSON.parse(generated.files['governance.json']);
  expect(output.budgets_configuration.budgets[budgetKey]).toMatchObject({
    amount: 12500, alert_rule: { threshold_value: 90, recipients: 'finops@example.test' },
  });
  const tags = output.tags_configuration.namespaces['TAGNS-LZ-COST-GOVERNANCE-KEY'].tags;
  expect(tags['TAG-LZ-BUSINESS-UNIT-KEY'].valid_values).toContain('IT');
  for (const [key, tag] of Object.entries(tags)) {
    expect(tag).toMatchObject({ tag_defaults: { [key + '-REQUIRED']: { is_user_required: true } } });
  }
}, 60_000);

it('generates only the landing-zone budget with the supplied recipients when Governance is off', async () => {
  const model = emptyLzModel();
  model.environments = [];
  model.projects = [];
  model.network = { hubKind: 'hub_e', ...hubKindDefaults('hub_e') };
  model.foundation.budgetAlertEmail = 'finance@customer.test; ops@customer.test';
  const { files } = await generateOutputs(model);
  const output = JSON.parse(files['governance.json']);
  expect(Object.keys(output.budgets_configuration.budgets)).toEqual(['BUDGET-LANDINGZONE-KEY']);
  expect(output.budgets_configuration.budgets['BUDGET-LANDINGZONE-KEY']).toMatchObject({
    amount: 10000, target: { type: 'COMPARTMENT', values: ['CMP-LANDINGZONE-KEY'] },
    alert_rule: { threshold_value: 80, recipients: 'finance@customer.test,ops@customer.test' },
  });
  expect(output.tags_configuration.namespaces).not.toHaveProperty('TAGNS-LZ-COST-GOVERNANCE-KEY');
}, 60_000);
