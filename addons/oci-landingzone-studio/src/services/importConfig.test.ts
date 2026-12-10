import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, setAssetLoader } from '../generator/jsonnetVm';
import { generateFromConfigCode } from '../generator/generate';
import { environmentSecurityZonesFile } from '../generator/outputNames';
import { emptyLzModel } from '../model/defaults';
import type { HubKind, LzModel } from '../model/types';
import { buildConfig, serializeConfig } from './lzConfig';
import { importConfig } from './importConfig';
import { newPlatform, newSharedPlatform, okeNetworkProfilePatch, applyPlatformPatch } from './platforms';
import { hubKindDefaults } from './hubKinds';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') })));

async function roundTrip(model: LzModel) {
  const source = serializeConfig(model);
  const config = await evaluate('config.jsonnet', { 'config.jsonnet': source });
  const imported = importConfig(config);
  const restored = await evaluate('restored.jsonnet', { 'restored.jsonnet': serializeConfig(imported.model) });
  expect(restored).toEqual(config);
  return imported;
}

describe('Studio config import', () => {
  it.each([
    { source: 'omitted', value: undefined, selected: [] },
    { source: 'null', value: null, selected: [] },
    { source: 'empty', value: [], selected: [] },
    { source: 'selected', value: ['preprod'], selected: ['preprod'] },
  ])('preserves $source environment Security Zone targets through generation', async ({ value, selected }) => {
    const config: Record<string, unknown> = { ...buildConfig(emptyLzModel()) };
    if (value === undefined) delete config.security_targets;
    else config.security_targets = value;

    const { model } = importConfig(config);
    expect(model.environments.filter((env) => env.securityZone).map((env) => env.name)).toEqual(selected);
    expect(buildConfig(model).security_targets).toEqual(selected);
    const files = await generateFromConfigCode(serializeConfig(model));
    const addOn = files[environmentSecurityZonesFile(model.foundation.cisLevel)];
    if (selected.length) expect(addOn).toContain('CMP-LZ-PREPROD-KEY');
    else expect(addOn).toBeUndefined();
  }, 60_000);

  it.each(['complete', 'regional'] as const)('round-trips separate Home, Primary and Secondary regions and generates the %s stack', async (scope) => {
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = 'eu-madrid-1';
    model.foundation.stackScope = scope;
    if (scope === 'complete') {
      model.foundation.region = 'uk-london-1';
      model.foundation.regionShortName = 'L02';
      model.foundation.deploymentMode = 'primary-secondary';
      model.foundation.drRegion = 'eu-amsterdam-1';
    } else {
      model.foundation.homeRegion = 'uk-london-1';
      model.foundation.homeRegionShortName = 'L02';
      model.foundation.region = 'eu-amsterdam-1';
      model.foundation.regionShortName = 'ams';
    }
    const imported = await roundTrip(model);
    expect(imported.model.foundation).toMatchObject({
      tenancyHomeRegion: 'eu-madrid-1', ...(scope === 'complete' ? { drRegion: 'eu-amsterdam-1' } : { homeRegion: 'uk-london-1', homeRegionShortName: 'L02' }),
    });
    if (scope === 'regional') expect(buildConfig(imported.model).primary_region_short_name).toBe('L02');
    const files = await generateFromConfigCode(serializeConfig(imported.model));
    expect(files['network.json']).toContain(scope === 'complete' ? 'vcn-l02-lz-hub' : 'vcn-ams-lz-hub');
    if (scope === 'complete') {
      expect(files['iam.json']).toContain('objectstorage-eu-amsterdam-1');
      expect(files['iam.json']).toContain('objectstorage-uk-london-1');
    } else {
      expect(files['iam.json']).toBeUndefined();
      expect(files['governance.json']).toBeUndefined();
    }
  }, 60_000);

  it('directs imports without notification recipients to Observability', () => {
    const config = buildConfig(emptyLzModel());
    delete config.notification_emails;
    expect(importConfig(config).warnings).toContain(
      'This export has no notification recipients. Enter them in Foundations → Observability → Notifications before generating a new package.',
    );
  });

  it('restores root Bastion settings without changing the exported configuration', async () => {
    const model = emptyLzModel();
    model.bastion = { enabled: true, clientCidrs: '203.0.113.10/32\n198.51.100.0/24', maxSessionTtlInSeconds: 3600 };
    expect((await roundTrip(model)).model.bastion).toEqual(model.bastion);
  });

  it('accepts the default Bastion duration and null disabled form, and rejects invalid settings', () => {
    const base = buildConfig(emptyLzModel());
    const restored = importConfig({ ...base, bastion: { client_cidr_block_allow_list: ['203.0.113.10/32'] } }).model;
    expect(restored.bastion?.maxSessionTtlInSeconds).toBe(3600);
    expect(importConfig({ ...base, bastion: null }).model.bastion).toBeUndefined();
    expect(() => importConfig({ ...base, bastion: { client_cidr_block_allow_list: ['0.0.0.0/0'] } })).toThrow('bastion');
    expect(() => importConfig({ ...base, bastion: { client_cidr_block_allow_list: ['203.0.113.10/32'], unsupported: true } })).toThrow('bastion.unsupported');
  });

  it.each<HubKind>(['hub_a', 'hub_b', 'hub_c', 'hub_e'])('restores %s foundation and project membership', async (hubKind) => {
    const model = emptyLzModel();
    model.foundation.cisLevel = 1;
    model.foundation.notifications = { useSingleRecipient: false, default: '', cloudguard: 'cg@example.com', iam: '', network: 'net@example.com', security: '' };
    model.network = { hubKind, ...hubKindDefaults(hubKind) };
    model.environments[0].name = 'Test stage';
    model.projects.push({ id: 'partial', name: 'App One', environments: [model.environments[0].id] });
    const { model: imported } = await roundTrip(model);
    expect(imported.projects.find((p) => p.name === 'App One')?.environments).toHaveLength(1);
  });

  it('restores custom and OKE parameters and per-environment networks', async () => {
    const model = emptyLzModel();
    for (const type of ['custom', 'oke_simple'] as const) model.platforms.push(newPlatform(type, model.platforms, model.environments));
    model.platforms[1].okeParams!.cniType = 'overlay';
    model.platforms[1].okeParams!.podsCidr = '172.20.0.0/16';
    model.platforms[1].okeParams!.apiAllowedCidrs = ['192.168.2.0/24', '192.168.1.0/24'];
    model.sharedPlatforms.push(newSharedPlatform('custom', []));
    const { model: imported } = await roundTrip(model);
    expect(imported.platforms.some((p) => p.okeParams?.podsCidr === '172.20.0.0/16')).toBe(true);
    expect(imported.sharedPlatforms.map((p) => p.type)).toEqual(['custom']);
  });

  it.each(['environment', 'shared'])('rejects unsupported OCVS extensions in the %s scope', (scope) => {
    const config = buildConfig(emptyLzModel());
    const entry = { network: { vcn: '10.200.0.0/21' }, extension: { type: 'ocvs', params: {} } };
    if (scope === 'shared') config.shared_platforms = { vmw: entry };
    else config.environments.prod.platforms = { vmw: entry };
    expect(() => importConfig(config)).toThrow(/extension\.type.*unsupported/);
  });

  it('preserves manual OKE subnet maps and differing parameters under the same key', async () => {
    const model = emptyLzModel();
    const platform = newPlatform('oke_simple', [], model.environments);
    delete platform.okeParams!.clusterSize;
    platform.subnets = [{ name: 'workers', cidr: '10.0.82.0/23', locked: true }];
    platform.environments = [model.environments[0].id];
    model.platforms = [platform, { ...structuredClone(platform), id: 'second', environments: [model.environments[1].id], okeParams: { ...platform.okeParams!, workerBootVolumeSize: 100 } }];
    await roundTrip(model);
  });

  it('preserves a network-only shared platform whose key is exacc', async () => {
    const model = emptyLzModel();
    const shared = newSharedPlatform('custom', []);
    shared.key = 'exacc';
    model.sharedPlatforms = [shared];
    const imported = await roundTrip(model);
    expect(imported.model.exadata.exacc.enabled).toBe(false);
    expect(imported.model.sharedPlatforms[0].key).toBe('exacc');
  });

  it.each(['exacc', 'exacs'] as const)('restores %s placement, tiers and notification topics', async (type) => {
    for (const placement of ['shared', 'hybrid', 'dedicated'] as const) {
      const model = emptyLzModel();
      const design = model.exadata[type];
      design.enabled = true;
      design.service = 'both';
      design.database = placement === 'shared' ? 'shared' : 'per_environment';
      if (type === 'exacc') model.exadata.exacc.shared = placement !== 'dedicated';
      else model.exadata.exacs.infrastructure = placement === 'dedicated' ? 'per_environment' : 'shared';
      design.environments = model.environments.map((e) => e.id);
      design.projectDb = Object.fromEntries(model.environments.map((env) => [env.id, [model.projects[0].id]]));
      design.notifications = {
        useSingleRecipient: false, default: '', dbWorkloads: 'db@example.com', infraWorkloads: 'infra@example.com',
        projectEmails: Object.fromEntries(model.environments.map((env, index) => [env.id, `project${index}@example.com`])),
        environmentDbEmails: Object.fromEntries(model.environments.map((env) => [env.id, 'dba@example.com'])),
        environmentInfraEmails: Object.fromEntries(model.environments.map((env) => [env.id, 'envinfra@example.com'])),
      };
      expect((await roundTrip(model)).warnings.join(' ')).toContain('VMC');
    }
  });

  it.each(['exacc', 'exacs'] as const)('requires review of the unexported %s service selection', async (type) => {
    const model = emptyLzModel();
    model.exadata[type].enabled = true;
    model.exadata[type].service = 'vmc';
    model.exadata[type].notifications.default = 'ops@example.com';
    const imported = await roundTrip(model);
    expect(imported.model.exadata[type].service).toBe('none');
    expect(imported.warnings).not.toHaveLength(0);
  });

  it('retains Exadata fallback recipients when environment key sorting changes the order', async () => {
    const model = emptyLzModel();
    const design = model.exadata.exacs;
    design.enabled = true;
    design.service = 'vmc';
    design.infrastructure = 'per_environment';
    design.database = 'per_environment';
    design.environments = model.environments.map((env) => env.id);
    design.notifications = { useSingleRecipient: false, default: '',
      environmentInfraEmails: Object.fromEntries(model.environments.map((env) => [env.id, `${env.name}-infra@example.com`])),
      environmentDbEmails: Object.fromEntries(model.environments.map((env) => [env.id, `${env.name}-db@example.com`])),
    };
    await roundTrip(model);
  });

  it('updates the imported Exadata fallback after visible recipients are edited', async () => {
    const model = emptyLzModel();
    model.exadata.exacs.enabled = true;
    model.exadata.exacs.service = 'vmc';
    model.exadata.exacs.notifications = { useSingleRecipient: false, default: '', dbWorkloads: 'old@example.com', infraWorkloads: 'infra@example.com' };
    const imported = (await roundTrip(model)).model;
    imported.exadata.exacs.notifications.dbWorkloads = 'new@example.com';
    const params = buildConfig(imported).shared_platforms.exacs.extension!.params!;
    expect(params.notification_emails).toMatchObject({ default: ['new@example.com'], db_workloads: ['new@example.com'] });
  });

  it('can change an imported OKE network profile and return to manual subnets', async () => {
    const model = emptyLzModel();
    model.platforms = [newPlatform('oke_simple', [], model.environments)];
    const imported = (await roundTrip(model)).model;
    const platform = imported.platforms[0];
    imported.platforms[0] = applyPlatformPatch(platform, okeNetworkProfilePatch(platform, 'medium'), imported.environments, []);
    const vcns = Object.values(buildConfig(imported).environments).map((env) => env.platforms.oke.network!.vcn);
    expect(vcns.every((vcn) => vcn.endsWith('/18'))).toBe(true);
    expect(new Set(vcns).size).toBe(2);
    const resized = imported.platforms[0];
    imported.platforms[0] = applyPlatformPatch(resized, okeNetworkProfilePatch(resized, undefined), imported.environments, []);
    expect(imported.platforms[0].okeParams!.clusterSize).toBeUndefined();
    expect(imported.platforms[0].subnets.length).toBeGreaterThan(0);
  });

  it.each([null, [], 'config', {}, { ...buildConfig(emptyLzModel()), cis_level: '2' }])('rejects malformed config %j', (value) => {
    expect(() => importConfig(value)).toThrow();
  });

  it('rejects unsupported fields and extensions with the configuration path', () => {
    expect(() => importConfig({ ...buildConfig(emptyLzModel()), unsupported: true })).toThrow(/unsupported/);
    const config = buildConfig(emptyLzModel());
    config.shared_platforms.extra = { extension: { type: 'unknown' } };
    expect(() => importConfig(config)).toThrow(/shared_platforms.extra/);
  });

  it('rejects silently dropped project fields', () => {
    const config = buildConfig(emptyLzModel());
    (config.environments.prod.projects.proj1 as Record<string, unknown>).unexpected = true;
    expect(() => importConfig(config)).toThrow(/projects.proj1/);
  });

  it('rejects non-object subnet maps and invalid array values', () => {
    const config = buildConfig(emptyLzModel());
    expect(() => importConfig({ ...config, security_targets: [4] })).toThrow(/security_targets/);
    expect(() => importConfig({ ...config, hub: { ...config.hub, network: { ...config.hub.network, subnets: [] } } })).toThrow(/subnets/);
  });
});

it('round-trips a cluster-only OKE design', async () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams!.createNodePools = false;
  model.platforms = [platform];
  const restored = await roundTrip(model);
  expect(restored.model.platforms[0].okeParams?.createNodePools).toBe(false);
});

it('round-trips separate disabled worker and pod internet settings', async () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, workerInternetAccess: false, podInternetAccess: false };
  model.platforms = [platform];
  const restored = await roundTrip(model);
  expect(restored.model.platforms[0].okeParams?.workerInternetAccess).toBe(false);
  expect(restored.model.platforms[0].okeParams?.podInternetAccess).toBe(false);
});

it('round-trips independent worker and pod spoke connectivity selections', async () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, workerSpokeAccess: true, podSpokeAccess: true, peerVcnCidrs: ['10.50.0.0/16'] };
  model.platforms = [platform];
  const restored = await roundTrip(model);
  expect(restored.model.platforms[0].okeParams?.workerSpokeAccess).toBe(true);
  expect(restored.model.platforms[0].okeParams?.podSpokeAccess).toBe(true);
  expect(restored.model.platforms[0].okeParams?.peerVcnCidrs).toEqual(['10.50.0.0/16']);
});


it.each(['8', '9'])('round-trips released OKE worker OS version %s', (version) => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', [], model.environments);
  platform.okeParams!.createNodePools = true;
  platform.okeParams!.workerImage = version;
  model.platforms = [platform];
  const config = buildConfig(model);
  const params = config.environments.prod.platforms.oke.extension!.params!;
  expect(params.worker_image).toBe(version);
  expect(params).not.toHaveProperty('module_version');
  expect(buildConfig(importConfig(config).model)).toEqual(config);
});

it('normalizes earlier Studio OKE image expressions into the released contract', () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', [], model.environments);
  platform.okeParams!.createNodePools = true;
  model.platforms = [platform];
  const config = buildConfig(model);
  for (const env of Object.values(config.environments)) {
    env.platforms.oke.extension!.params!.worker_image = platform.okeParams!.workerImage;
    env.platforms.oke.extension!.params!.module_version = '0.3.0';
  }
  const current = buildConfig(importConfig(config).model);
  expect(current.environments.prod.platforms.oke.extension!.params!.worker_image).toBe('9');
  expect(current.environments.prod.platforms.oke.extension!.params!).not.toHaveProperty('module_version');
});
