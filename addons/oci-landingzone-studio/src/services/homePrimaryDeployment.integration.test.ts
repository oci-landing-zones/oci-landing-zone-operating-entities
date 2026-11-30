import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, setAssetLoader } from '../generator/jsonnetVm';
import { emptyLzModel as emptyModel } from '../model/defaults';
import { deploymentDownloadFiles } from './homePrimaryDeployment';
import { defaultCostGovernance } from './costGovernance';
import { importConfig } from './importConfig';
import { generateOutputs } from '../generator/generate';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync(resolve('3rd/go-jsonnet/libjsonnet.wasm')) })));

function emptyLzModel() {
  const model = emptyModel();
  model.foundation.costGovernance!.recipients = 'budgets@customer.test';
  return model;
}

describe('real single Primary stack generation', () => {
  it.each([1, 2] as const)('keeps global and regional resources together for CIS%d when Home differs', async (cisLevel) => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { cisLevel, region: 'eu-amsterdam-1', regionShortName: 'ams', tenancyHomeRegion: 'eu-frankfurt-1' });
    const generated = await generateOutputs(model);
    const files = await deploymentDownloadFiles(model, generated);
    expect(files['config.jsonnet']).toBe(generated.config);
    expect(files['iam.json']).toContain('compartments_configuration');
    expect(files['governance.json']).toContain('budgets_configuration');
    expect(files['network.json']).toContain('network_configuration');
    expect(files[`security_cis${cisLevel}.json`]).toContain('cloud_guard_configuration');
    expect(files[`observability_cis${cisLevel}.json`]).toContain('home_region_events_configuration');
    expect(Object.keys(files).some((path) => path.includes('/'))).toBe(false);
    const imported = importConfig(await evaluate('config.jsonnet', { 'config.jsonnet': files['config.jsonnet'] }));
    expect(imported.model.foundation).toMatchObject({ region: 'eu-amsterdam-1', tenancyHomeRegion: 'eu-frankfurt-1' });
  }, 60000);

  it('keeps FinOps governance in the same Primary package without a Home phase', async () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { region: 'eu-amsterdam-1', regionShortName: 'ams', tenancyHomeRegion: 'eu-frankfurt-1' });
    model.foundation.costGovernance = { ...defaultCostGovernance(), tagsEnabled: true, tagResourceLabels: true, ownerEmail: 'owner@customer.test', recipients: 'budgets@customer.test' };
    const files = await deploymentDownloadFiles(model, await generateOutputs(model));
    expect(files['governance.json']).toContain('tags_configuration');
    expect(files['governance_pre.json']).toBeUndefined();
    expect(files['README.txt']).not.toContain('Create Home controls');
    expect(files['README.txt']).not.toContain('governance_pre.json');
  }, 60000);

  it('preserves Secondary source metadata and takes runtime prerequisites from Primary', async () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { stackScope: 'regional', region: 'eu-madrid-1', regionShortName: 'mad', homeRegion: 'eu-amsterdam-1', tenancyHomeRegion: 'eu-frankfurt-1' });
    const generated = await generateOutputs(model);
    const files = await deploymentDownloadFiles(model, generated);
    expect(files['network.json']).toBe(generated.files['network.json']);
    expect(files['iam.json']).toBeUndefined();
    expect(files['governance.json']).toBeUndefined();
    expect(Object.keys(files).some((path) => path.includes('/'))).toBe(false);
    const source = await evaluate('config.jsonnet', { 'config.jsonnet': files['config.jsonnet'] });
    expect(source).toMatchObject({ region: 'eu-madrid-1', primary_region: 'eu-amsterdam-1', tenancy_home_region: 'eu-frankfurt-1' });
    expect(files['README.txt']).toContain('compartments_output.json and network_output.json from the completed Primary');
  }, 60000);

  it('retains a distinct Secondary region in the single complete Primary source', async () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { region: 'eu-amsterdam-1', regionShortName: 'ams', tenancyHomeRegion: 'eu-frankfurt-1', deploymentMode: 'primary-secondary', drRegion: 'eu-madrid-1' });
    const generated = await generateOutputs(model);
    const files = await deploymentDownloadFiles(model, generated);
    const source = await evaluate('config.jsonnet', { 'config.jsonnet': files['config.jsonnet'] });
    expect(source).toMatchObject({ region: 'eu-amsterdam-1', dr_region: 'eu-madrid-1' });
    expect(source.stack_scope ?? 'complete').toBe('complete');
    expect(files['iam.json']).toBeDefined();
    expect(files['network.json']).toBeDefined();
    expect(files['README.txt']).toContain('Deploy Secondary (eu-madrid-1) second');
  }, 60000);
});
