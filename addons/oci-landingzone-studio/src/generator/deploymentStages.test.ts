import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { buildConfig } from '../services/lzConfig';
import { completionNetwork } from '../services/deployment';
import { hubKindDefaults } from '../services/hubKinds';
import { newPlatform } from '../services/platforms';
import { generateOutputs } from './generate';
import { setAssetLoader } from './jsonnetVm';
import { deploymentStages, environmentSecurityZonesFile } from './outputNames';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync(resolve('3rd/go-jsonnet/libjsonnet.wasm')) })));

const cases = [
  { regional: false, cis: 2, hub: 'hub_a', oke: false, zones: false },
  { regional: false, cis: 2, hub: 'hub_c', oke: true, zones: true },
  { regional: true, cis: 1, hub: 'hub_b', oke: false, zones: true },
  { regional: false, cis: 1, hub: 'hub_b', oke: true, zones: true },
  { regional: true, cis: 2, hub: 'hub_c', oke: false, zones: true },
  { regional: false, cis: 2, hub: 'hub_c', oke: false, zones: false },
] as const;

describe('canonical deployment file sets', () => {
  it.each(cases)('keeps each root family unique for $regional/$cis/$hub/$oke/$zones', async ({ regional, cis, hub, oke, zones }) => {
    const model = emptyLzModel();
    model.foundation.costGovernance!.recipients = 'finops@example.com';
    model.foundation.cisLevel = cis;
    model.environments[0].securityZone = zones;
    if (regional) Object.assign(model.foundation, { stackScope: 'regional', region: 'eu-amsterdam-1', regionShortName: 'ams', homeRegion: 'eu-frankfurt-1' });
    model.network = { hubKind: hub, ...hubKindDefaults(hub) };
    if (oke) model.platforms = [newPlatform('oke_simple', [])];
    const result = await generateOutputs(model);
    const securityZones = environmentSecurityZonesFile(cis);
    expect(Object.hasOwn(result.files, securityZones)).toBe(!regional && zones);
    expect(Object.keys(result.files).filter((file) => /^(security|observability)_cis/.test(file)).sort()).toEqual([
      `security_cis${cis}.json`,
      `observability_cis${cis}.json`,
    ].sort());
    const stages = deploymentStages(Object.keys(result.files), completionNetwork(buildConfig(model)));
    expect(stages).toHaveLength(oke || hub === 'hub_c' ? 2 : 1);
    for (const stage of stages) {
      const roots = stage.files.flatMap((file) => Object.keys(JSON.parse(result.files[file])));
      expect(new Set(roots).size).toBe(roots.length);
      expect(stage.files.includes('iam.json')).toBe(!regional);
      expect(stage.files.includes('governance.json')).toBe(!regional);
      expect(stage.files).toContain(`security_cis${cis}.json`);
      expect(stage.files).toContain(`observability_cis${cis}.json`);
      expect(stage.files).not.toContain(securityZones);
    }
    expect(stages[stages.length - 1].files.includes('oke.json')).toBe(oke);
    expect(stages[stages.length - 1].files).not.toContain('oke_clusters.json');
    expect(stages[stages.length - 1].files).not.toContain('oke_workers.json');
    expect(stages[stages.length - 1].files.includes('network_backends.json')).toBe(hub === 'hub_c');
  }, 60_000);
});
