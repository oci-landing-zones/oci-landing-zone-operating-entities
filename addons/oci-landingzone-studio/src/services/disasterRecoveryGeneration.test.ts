import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { setAssetLoader } from '../generator/jsonnetVm';
import { newPlatform } from './platforms';
import { defaultCostGovernance } from './costGovernance';
import { emptyLzModel } from '../model/defaults';
import { createDrDraft, createDrHubNetwork } from './disasterRecoveryDesign';
import { buildDrFileConfigs, generateDrFileBundle } from './disasterRecoveryGeneration';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync(resolve('3rd/go-jsonnet/libjsonnet.wasm')) })));

function design() {
  const model = emptyLzModel();
  model.foundation.costGovernance = { ...defaultCostGovernance(), ownerEmail: 'owner@customer.test', recipients: 'finops@example.com' };
  model.foundation.notifications = { useSingleRecipient: true, default: 'home@example.com', cloudguard: '', iam: '', network: '', security: '' };
  const draft = { ...createDrDraft(model), region: 'eu-amsterdam-1', regionConfirmed: true, hubAdded: true, hubNetwork: createDrHubNetwork(model.network.hubKind) };
  draft.notifications = { ...model.foundation.notifications, default: 'dr@example.com' };
  return { model, draft };
}

function vcnCidrs(value: unknown): string[] {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => key === 'cidr_blocks' && Array.isArray(child) ? child : vcnCidrs(child));
}

describe('DR file generation', () => {
  it('rejects invalid common domain names before creating paired Home and DR configs', () => {
    const { model, draft } = design();
    model.foundation.identityDomainName = "invalid'name";
    expect(() => buildDrFileConfigs(model, draft)).toThrow('Identity domain');
  });

  it('requires Home confirmation and exports only regional scanning to the DR package', () => {
    const { model, draft } = design();
    Object.assign(model.foundation, { cloudGuardEnabled: false, landingZoneSecurityZone: false, vulnerabilityScanningEnabled: false });
    model.environments[0].securityZone = true;
    expect(() => buildDrFileConfigs(model, draft)).toThrow('Confirm that Cloud Guard is already enabled');
    model.foundation.cloudGuardExistingConfirmed = true;
    const { home, dr } = buildDrFileConfigs(model, draft);
    expect(home).toMatchObject({ enable_cloud_guard: false, enable_landing_zone_security_zone: false, enable_vulnerability_scanning: false, security_targets: ['prod'] });
    expect(dr).toMatchObject({ enable_vulnerability_scanning: false, security_targets: [] });
    expect(dr).not.toHaveProperty('enable_cloud_guard');
    expect(dr).not.toHaveProperty('enable_landing_zone_security_zone');
  });

  it.each(['', 'email.address@example.com'])('blocks a combined download with incomplete Home Owner %j', async (ownerEmail) => {
    const { model, draft } = design();
    model.foundation.costGovernance!.ownerEmail = ownerEmail;
    await expect(generateDrFileBundle(model, draft)).rejects.toThrow('tag-lz-owner: Enter one valid owner email address.');
  });

  it('keeps Home complete and builds only selected regional networks with independent recipients', () => {
    const { model, draft } = design();
    const { home, dr } = buildDrFileConfigs(model, draft);
    expect(home).toMatchObject({ stack_scope: 'complete', dr_region: 'eu-amsterdam-1', region: 'eu-frankfurt-1' });
    expect(dr).toMatchObject({ stack_scope: 'regional', region: 'eu-amsterdam-1', region_short_name: 'ams', notification_emails: { default: ['dr@example.com'] } });
    expect(home).toHaveProperty('cost_governance');
    expect(dr.cost_governance).toMatchObject({ tags_enabled: true, budgets: {} });
    expect(dr.cost_governance).not.toHaveProperty('default_budget_recipent_emails');
    expect(Object.keys(dr.environments)).toEqual(['prod']);
    expect(dr.environments.prod.project_network?.network.vcn).toBe('10.0.200.0/21');
    expect(home.environments.prod.project_network?.network.vcn).toBe('10.0.64.0/21');
    expect(model.foundation.notifications?.default).toBe('home@example.com');
  });

  it('exports a two-directory bundle from the real generator with no DR IAM or governance', async () => {
    const { model, draft } = design();
    model.environments[0].securityZone = true;
    const files = await generateDrFileBundle(model, draft);
    expect(files['Home/config.jsonnet']).toBeDefined();
    expect(files['DR/config.jsonnet']).toBeDefined();
    expect(files['Home/iam.json']).toBeDefined();
    expect(files['Home/governance.json']).toBeDefined();
    expect(files['DR/iam.json']).toBeUndefined();
    expect(files['DR/governance.json']).toBeUndefined();
    expect(files['DR/network.json']).toContain('10.0.200.0/21');
    expect(files['DR/network.json']).not.toContain('10.0.128.0/21');
    expect(files['DR/security_cis2.json']).not.toContain('cloud_guard_configuration');
    expect(files['DR/observability_cis2.json']).toContain('dr@example.com');
    const optionalZones = 'security_zones_environment_cis2.json';
    expect(files[`Home/${optionalZones}`]).toBeDefined();
    expect(files[`DR/${optionalZones}`]).toBeUndefined();
    expect(files['Home/README.txt'].split('Deploy optional environment Security Zones')[1]).toContain(optionalZones);
    expect(files['DR/README.txt']).not.toContain('Deploy optional environment Security Zones');
    for (const scope of ['Home', 'DR']) {
      expect(Object.keys(files).filter((path) => path.startsWith(`${scope}/`) && /\/(?:security|observability)_cis/.test(path)).sort())
        .toEqual([`${scope}/observability_cis2.json`, `${scope}/security_cis2.json`]);
      const guide = files[`${scope}/README.txt`];
      expect(guide.match(/^ {2}security_cis2\.json$/gm)).toHaveLength(1);
      expect(guide.match(/^ {2}observability_cis2\.json$/gm)).toHaveLength(1);
    }
    expect(files['README.txt']).toContain('Home');
    expect(files['Home/README.txt']).toContain('Primary deployment');
    expect(files['Home/README.txt']).toContain('save_output = true');
    expect(files['DR/README.txt']).toContain('Secondary (DR) deployment');
    expect(files['DR/README.txt']).toContain('compartments_output.json and network_output.json');
    expect(files['DR/README.txt']).toContain('oci_dependency_objects');
  }, 60000);

  it('keeps customer FinOps labels in the regional bundle with only selected scope rules', async () => {
    const { model, draft } = design();
    const [prod, preprod] = model.environments;
    const project = model.projects[0];
    Object.assign(model.foundation.costGovernance!, {
      ownerEmail: 'owner@customer.test',
      tagValueLists: { 'tag-lz-cost-center': 'SHARED, WORKLOAD, HOME_ONLY', 'tag-lz-business-unit': 'Operations' },
      costCenterBusinessUnits: { SHARED: 'Operations', WORKLOAD: 'Operations', HOME_ONLY: 'Operations' },
      costCenterFilters: {
        SHARED: { platform: null, environment: ['shared'], project: null },
        WORKLOAD: { platform: null, environment: [`environment:${prod.id}`], project: null },
        HOME_ONLY: { platform: null, environment: [`environment:${preprod.id}`], project: [`project:${project.id}`] },
      },
    });
    const files = await generateDrFileBundle(model, draft);
    const regional = JSON.parse(files['DR/config.jsonnet']).cost_governance;
    expect(regional.cost_center_assignments).not.toHaveProperty('HOME_ONLY');
    expect(regional.budgets).toEqual({});
    expect(regional).not.toHaveProperty('exclude_budgets');
    const maps = (value: unknown): Record<string, string>[] => {
      if (!value || typeof value !== 'object') return [];
      return Object.entries(value).flatMap(([key, child]) => key === 'defined_tags' ? [child as Record<string, string>] : maps(child));
    };
    const tags = maps(JSON.parse(files['DR/network.json']));
    const prefix = 'tagns-lz-cost-governance.tag-lz-';
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.every((tag) => tag[prefix + 'owner'] === 'owner@customer.test' && tag[prefix + 'business-unit'] === 'Operations')).toBe(true);
    expect(new Set(tags.map((tag) => tag[prefix + 'cost-center']))).toEqual(new Set(['SHARED', 'WORKLOAD']));
    expect(files['DR/governance.json']).toBeUndefined();
    expect(files['DR/governance_pre.json']).toBeUndefined();
    expect(files['Home/governance.json']).toBeDefined();
  }, 60000);

  it('includes selected EXACS networks, edited subnets and matched RPC peer keys', async () => {
    const { model, draft } = design();
    model.exadata.exacs.enabled = true;
    model.exadata.exacs.database = 'per_environment';
    model.exadata.exacs.service = 'vmc';
    model.exadata.exacs.environments = model.environments.map((env) => env.id);
    model.exadata.exacs.notifications.default = 'exacs@example.com';
    const id = `extension:environment:${model.environments[0].id}:exacs`;
    draft.platformIds = ['extension:shared:exacs', id];
    draft.platformVcnCidrs = { [id]: '10.0.240.0/21' };
    draft.platformSubnets = { [id]: [{ name: 'db', cidr: '10.0.242.0/24' }, { name: 'backup', cidr: '10.0.243.0/24' }] };
    draft.rpcEnabled = true;
    const files = await generateDrFileBundle(model, draft);
    expect(files['DR/network.json']).toContain('10.0.240.0/21');
    expect(files['DR/network.json']).toContain('10.0.242.0/24');
    expect(vcnCidrs(JSON.parse(files['DR/network.json']))).not.toContain('10.0.168.0/21');
    expect(JSON.parse(files['DR/config.jsonnet']).environments.preprod).toBeUndefined();
    expect(files['DR/config.jsonnet']).toContain('RPC-FRA-LZ-HUB-DR-KEY');
    expect(files['Home/network.json']).toContain('RPC-FRA-LZ-HUB-DR-KEY');
    expect(files['DR/network.json']).toContain('"peer_key": "RPC-FRA-LZ-HUB-DR-KEY"');
    expect(JSON.parse(files['DR/config.jsonnet']).environments.prod.platforms.exacs.network.vcn).toBe('10.0.240.0/21');
  }, 60000);



  it('generates independently edited OKE DR cluster and manual /21 networking', async () => {
    const { model, draft } = design();
    const platform = newPlatform('oke_simple', [], model.environments);
    platform.environments = [model.environments[0].id];
    model.platforms = [platform];
    const id = `platform:${platform.id}:${model.environments[0].id}`;
    draft.platformIds = [id];
    draft.platformOkeParams = { [id]: { ...platform.okeParams!, createNodePools: true, clusterSize: undefined, servicesCidr: '172.30.0.0/16', workerBootVolumeSize: 80 } };
    const { home, dr } = buildDrFileConfigs(model, draft);
    const entry = dr.environments.prod.platforms[platform.key];
    expect(entry.network?.vcn).toBe('10.0.216.0/21');
    expect(entry.network?.subnets?.workers).toBe('10.0.218.0/23');
    expect(entry.extension?.params).toMatchObject({ worker_boot_volume_size: 80, services_cidr: '172.30.0.0/16' });
    expect(entry.extension?.params).not.toHaveProperty('cluster_size');
    expect(home.environments.prod.platforms[platform.key].network?.vcn).toBe('10.0.80.0/20');
    const files = await generateDrFileBundle(model, draft);
    expect(files['DR/network.json']).toContain('10.0.216.0/21');
    const okeFiles = Object.entries(files).filter(([name]) => name.startsWith('DR/') && name.includes('oke'));
    expect(okeFiles.length).toBeGreaterThan(0);
    expect(okeFiles.map(([, value]) => value).join('\n')).toContain('172.30.0.0/16');
    draft.platformOkeParams[id].servicesCidr = '10.0.216.0/21';
    expect(() => buildDrFileConfigs(model, draft)).toThrow(/service CIDR.*overlap/i);
  }, 60000);

  it('rejects incomplete or overlapping DR addressing before generating', () => {
    const { model, draft } = design();
    expect(() => buildDrFileConfigs(model, { ...draft, region: '' })).toThrow(/region/i);
    expect(() => buildDrFileConfigs(model, { ...draft, hubNetwork: { ...draft.hubNetwork, hubVcnCidr: '10.0.0.0/21' } })).toThrow(/overlap/i);
  });
});
