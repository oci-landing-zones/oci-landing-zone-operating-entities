import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateOutputs } from '../generator/generate';
import { evaluate, setAssetLoader } from '../generator/jsonnetVm';
import { generatePreview } from '../generator/preview';
import { emptyLzModel, normalizeModel } from '../model/defaults';
import { defaultBastion } from './bastion';
import { createDrDraft, createDrHubNetwork } from './disasterRecoveryDesign';
import { buildDrFileConfigs } from './disasterRecoveryGeneration';
import { identityDomainNameError } from './identityDomains';
import { importConfig } from './importConfig';
import { syncDrEnvironments } from './linkedDr';
import { buildConfig } from './lzConfig';
import { newPlatform } from './platforms';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') })));

function design() {
  const model = emptyLzModel();
  model.foundation.costGovernance!.recipients = 'finops@customer.test';
  model.foundation.notifications!.default = 'ops@customer.test';
  return model;
}

describe('common identity domain in Studio', () => {
  const name = 'customer.domain_01-Prod';
  const domains = { common: { display_name: name } };

  it('previews, generates and reimports a renamed domain with its original resource key', async () => {
    const model = design();
    model.foundation.identityDomainName = name;
    model.platforms = [newPlatform('oke_simple', [], model.environments)];
    model.bastion = { ...defaultBastion(), enabled: true, clientCidrs: '203.0.113.10/32' };
    expect(normalizeModel(structuredClone(model)).foundation.identityDomainName).toBe(name);

    const output = await generateOutputs(model);
    const iam = JSON.parse(output.files['iam.json']);
    expect(iam.identity_domains_configuration.identity_domains['COMMON-DOMAIN'].display_name).toBe(name);
    expect(iam.identity_domain_groups_configuration.default_identity_domain_id).toBe('COMMON-DOMAIN');
    expect(output.files['iam.json']).not.toContain("'id_lz_common'/");
    const policies = Object.values(iam.policies_configuration.supplied_policies) as { statements: string[] }[];
    const statements = policies.flatMap((policy) => policy.statements);
    expect(statements.some((s) => s.includes(`'${name}'/'grp-lz-prod-oke-admins'`))).toBe(true);
    expect(statements.some((s) => s.includes(`'${name}'/`) && s.includes('manage bastion-session'))).toBe(true);
    expect(statements.some((s) => s.includes(`'${name}'/'grp-lz-security-admin' to use key-delegate`))).toBe(true);
    const keys = JSON.parse(output.files['security_cis2.json']).vaults_configuration.keys;
    expect(keys['KEY-LZ-SHARED-OSS-AUDIT-BKT-KEY']).not.toHaveProperty('group_grantees');

    const preview = await generatePreview(model);
    const domain = preview.inventory.groups.find((group) => group.id === 'identitydomain:COMMON-DOMAIN');
    expect(domain?.items[0].name).toBe(name);

    const exported = await evaluate('config.jsonnet', { 'config.jsonnet': output.config });
    expect(exported).toMatchObject({ identity_domains: domains });
    expect(exported).not.toHaveProperty('identity_domain_name');
    expect(importConfig(exported).model.foundation.identityDomainName).toBe(name);
  }, 60_000);

  it('keeps the existing domain when an older saved design has no name', async () => {
    const model = design();
    delete model.foundation.identityDomainName;
    const output = await generateOutputs(normalizeModel(model));
    const iam = JSON.parse(output.files['iam.json']);
    expect(iam.identity_domains_configuration.identity_domains['COMMON-DOMAIN'].display_name).toBe('id_lz_common');
    expect(output.files['iam.json']).toContain("'id_lz_common'/");
  }, 60_000);

  it('converts the legacy Studio field and rejects conflicting or unsupported input', () => {
    const base = buildConfig(design());
    const imported = importConfig({ ...base, identity_domain_name: name }).model;
    expect(imported.foundation.identityDomainName).toBe(name);
    const config = buildConfig(imported);
    expect(config).toMatchObject({ identity_domains: domains });
    expect(config).not.toHaveProperty('identity_domain_name');
    expect(() => importConfig({ ...config, identity_domain_name: 'different' })).toThrow();
    expect(() => importConfig({ ...config, identity_domains: { ...domains, another: {} } })).toThrow();
    expect(() => importConfig({ ...config, identity_domains: { common: { ...domains.common, unknown: true } } })).toThrow();
  });

  it('propagates the latest Home name to linked DR and both paired configuration files', () => {
    const home = design();
    home.foundation.identityDomainName = name;
    const regional = design();
    Object.assign(regional.foundation, { stackScope: 'regional', region: 'eu-amsterdam-1', regionShortName: 'ams', identityDomainName: 'old-name' });
    const linked = syncDrEnvironments(regional, home);
    expect(linked.foundation.identityDomainName).toBe(name);
    expect(buildConfig(linked)).toMatchObject({ identity_domains: domains });
    const draft = { ...createDrDraft(home), region: 'eu-amsterdam-1', regionConfirmed: true, hubAdded: true, hubNetwork: createDrHubNetwork(home.network.hubKind) };
    const paired = buildDrFileConfigs(home, draft);
    expect(paired.home).toMatchObject({ identity_domains: domains });
    expect(paired.dr).toMatchObject({ identity_domains: domains });
  });

  it.each(['', "invalid'name", 'two words', 'a'.repeat(101)])('blocks preview, download and import of an invalid domain %j', async (value) => {
    const model = design();
    model.foundation.identityDomainName = value;
    const error = identityDomainNameError(value);
    expect(error).toBeTruthy();
    await expect(generatePreview(model)).rejects.toThrow(error!);
    await expect(generateOutputs(model)).rejects.toThrow(error!);
    expect(() => importConfig({ ...buildConfig(design()), identity_domains: { common: { display_name: value } } })).toThrow();
  });
});
