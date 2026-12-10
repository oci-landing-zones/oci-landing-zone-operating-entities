import { overlaps, parseCidr } from "./cidr";

import { describe, expect, it } from 'vitest';
import {
  PLATFORM_TYPES, okeProfileCidrError, setOkeEnvironmentCidr, applyPlatformPatch, newPlatform, newSharedPlatform, okeDefaultParams, okeDefaultSubnets, okeNetworkProfilePatch,
  okeProfileSubnets, okeServiceSubnetPatch, placementsOverlap, platformEnvInstances, platformSubnetsForEnv, platformVcnForEnv,
} from './platforms';
import { validateOkePlatform } from './okeValidation';

const ENVS = [{ id: 'prod', name: 'prod' }, { id: 'preprod', name: 'preprod' }, { id: 'dev', name: 'dev' }];

describe('platform catalog', () => {
  it('exposes only the currently supported generator extensions', () => {
    const deployable = PLATFORM_TYPES.filter((t) => t.deployable).map((t) => t.type);
    expect(deployable).toEqual(['oke_simple', 'custom']);
    expect(PLATFORM_TYPES.map((t) => t.type)).not.toContain('exacc');
    expect(PLATFORM_TYPES.map((t) => t.type)).not.toContain('exacs');
  });
});

describe('newPlatform', () => {
  it('seeds an OKE platform with the generator-owned small profile', () => {
    const p = newPlatform('oke_simple', []);
    expect(p).toMatchObject({ id: 'oke', key: 'oke', type: 'oke_simple', environments: 'all', vcnCidr: '10.0.80.0/20' });
    expect(p.subnets).toEqual([]);
    expect(p.okeParams?.createNodePools).toBe(false);
    expect(p.okeParams?.clusterSize).toBe('small');
    expect(p.okeParams?.kubernetesVersion).toBe('v1.37.1');
    expect(p.okeParams?.workerImage).toBe('9\\.[0-9]+');
  });

  it('seeds a Custom network-only platform with a required subnet and DNS-safe id', () => {
    const p = newPlatform('custom', []);
    // `cus`, not `custom`: the generated firewall address-list name is capped at 28 characters.
    expect(p).toMatchObject({
      id: 'cus',
      type: 'custom',
      subnets: [{ name: 'core', cidr: '10.0.112.0/24' }],
    });
    expect(p.okeParams).toBeUndefined();
  });

  it('gives each new platform a non-overlapping base VCN + a unique id', () => {
    const a = newPlatform('oke_simple', []);
    const b = newPlatform('oke_simple', [a]);
    expect(a.vcnCidr).toBe('10.0.80.0/20');
    expect(b.vcnCidr).toBe('10.0.144.0/20'); // +16384 addresses (a /18 stride)
    expect(b.id).toBe('ok2');
  });
});

describe('okeDefaultSubnets', () => {
  it('matches the OKE reference layout inside the base VCN', () => {
    expect(okeDefaultSubnets('10.140.0.0/21')).toEqual([
      { name: 'int-lb', cidr: '10.140.0.0/25', locked: true },
      { name: 'control-plane', cidr: '10.140.0.128/25', locked: true },
      { name: 'workers', cidr: '10.140.2.0/23', locked: true },
      { name: 'pods', cidr: '10.140.4.0/23', locked: true },
    ]);
  });
});

describe('newSharedPlatform', () => {
  it('allocates repeatable Custom platforms from the first free /21', () => {
    const custom = newSharedPlatform('custom', [], ['10.0.32.0/21']);
    const second = newSharedPlatform('custom', [custom], ['10.0.32.0/21']);
    const nextCustom = newSharedPlatform('custom', [custom, second], ['10.0.32.0/21']);

    expect(custom).toMatchObject({ id: 'shared-core', key: 'core', type: 'custom', vcnCidr: '10.0.40.0/21' });
    expect(custom.subnets).toEqual([{ name: 'core', cidr: '10.0.40.0/24' }]);
    expect(second).toMatchObject({ id: 'shared-cor2', key: 'cor2', type: 'custom', vcnCidr: '10.0.48.0/21', subnets: [{ name: 'core', cidr: '10.0.48.0/24' }] });
    expect(nextCustom).toMatchObject({ id: 'shared-cor3', key: 'cor3', vcnCidr: '10.0.56.0/21' });
  });
});

describe('okeProfileSubnets', () => {
  it('derives the generator-owned size/CNI/FSS layouts for diagram preview', () => {
    expect(okeProfileSubnets('10.140.0.0/20', 'small', 'native', false).map((sn) => [sn.name, sn.cidr])).toEqual([
      ['pods', '10.140.0.0/21'], ['workers', '10.140.8.0/23'], ['int-lb', '10.140.10.0/26'], ['control-plane', '10.140.10.64/29'],
    ]);
    expect(okeProfileSubnets('10.140.0.0/20', 'small', 'overlay', true).map((sn) => sn.name)).toEqual(['workers', 'int-lb', 'fss', 'control-plane']);
    expect(okeProfileSubnets('10.140.0.0/21', 'small', 'native', false)).toEqual([]);
  });
});

describe('OKE profile to manual subnets', () => {
  const cases = (['small', 'medium', 'large'] as const).flatMap((size) =>
    (['native', 'overlay'] as const).flatMap((cniType) => [false, true].map((createFss) => ({ size, cniType, createFss }))));
  it.each(cases)('preserves $size / $cniType / FSS=$createFss networks and environment overrides', ({ size, cniType, createFss }) => {
    const created = newPlatform('oke_simple', []);
    const profile = { ...created, ...okeNetworkProfilePatch(created, size) };
    profile.okeParams = { ...profile.okeParams!, cniType, createFss, ...(cniType === 'overlay' ? { podsCidr: '10.244.0.0/16' } : {}) };
    const prefix = profile.vcnCidr.split('/')[1];
    profile.overrides = {
      prod: { vcnCidr: `10.140.0.0/${prefix}`, subnets: [{ name: 'stale', cidr: '10.140.0.0/24' }] },
      preprod: { vcnCidr: `10.141.0.0/${prefix}` },
      dev: { subnets: [{ name: 'stale', cidr: '10.142.0.0/24' }] },
    };
    const environments = [...ENVS, { id: 'uat', name: 'uat' }];
    const before = platformEnvInstances(profile, environments);
    const manual = applyPlatformPatch(profile, okeNetworkProfilePatch(profile, undefined), environments, []);
    expect(manual.okeParams?.clusterSize).toBeUndefined();
    expect(manual.subnets).toEqual(okeProfileSubnets(profile.vcnCidr, size, cniType, createFss));
    expect(platformEnvInstances(manual, environments)).toEqual(before);
    expect(validateOkePlatform(manual)).toEqual([]);
    expect(manual.subnets.some((subnet) => subnet.name === 'fss')).toBe(createFss);
  });
});

it('adds and removes optional OKE subnet rows without moving manual CIDRs', () => {
  const created = newPlatform('oke_simple', []);
  const manual = { ...created, ...okeNetworkProfilePatch(created, undefined) };
  const enabled = {
    ...manual,
    ...okeServiceSubnetPatch(manual, { ...manual.okeParams!, createDbSubnet: true, createMsgSubnet: true }),
  };
  expect(validateOkePlatform(enabled)).toEqual([]);
  expect(enabled.subnets.slice(0, manual.subnets.length)).toEqual(manual.subnets);
  const messaging = enabled.subnets.find(({ name }) => name === 'messaging');
  expect(messaging).toBeDefined();
  const disabled = {
    ...enabled,
    ...okeServiceSubnetPatch(enabled, { ...enabled.okeParams!, createDbSubnet: false }),
  };
  expect(disabled.subnets).toEqual([...manual.subnets, messaging]);
  expect(validateOkePlatform(disabled)).toEqual([]);
});

describe('environment placement overlap', () => {
  it.each([
    ['all', ['prod'], true], [['prod'], 'all', true],
    [['prod'], ['prod', 'dev'], true], [['prod'], ['dev'], false],
  ] as const)('compares %j and %j', (left, right, expected) => {
    expect(placementsOverlap(left === 'all' ? left : [...left], right === 'all' ? right : [...right])).toBe(expected);
  });
});

describe('per-environment derivation', () => {
  it('shifts the VCN by the env index, re-basing the subnets', () => {
    const p = newPlatform('oke_simple', []);
    expect(platformVcnForEnv(p, 'prod', 0)).toBe('10.0.80.0/20');
    expect(platformVcnForEnv(p, 'preprod', 1)).toBe('10.0.96.0/20');
    expect(platformVcnForEnv(p, 'dev', 2)).toBe('10.0.112.0/20');
    expect(platformSubnetsForEnv(p, 'preprod', 1)[0]).toMatchObject({ name: 'pods', cidr: '10.0.96.0/21' });
  });

  it('honours a per-env override over the derived value', () => {
    const p = { ...newPlatform('oke_simple', []), overrides: { preprod: { vcnCidr: '10.200.0.0/20' } } };
    expect(platformVcnForEnv(p, 'preprod', 1)).toBe('10.200.0.0/20');
    const inst = platformEnvInstances(p, ENVS).find((x) => x.name === 'preprod');
    expect(inst).toMatchObject({ vcnCidr: '10.200.0.0/20', overridden: true });
  });

  it('keeps profile-owned OKE subnet previews independent of stale manual overrides', () => {
    const p = {
      ...newPlatform('oke_simple', []),
      overrides: { preprod: { subnets: [{ name: 'wrong', cidr: '10.140.16.0/24' }] } },
    };
    expect(platformSubnetsForEnv(p, 'preprod', 1)[0]).toMatchObject({ name: 'pods', cidr: '10.0.96.0/21' });
  });

  it('only yields instances for the environments the platform targets', () => {
    const p = { ...newPlatform('custom', []), environments: ['prod', 'dev'] };
    expect(platformEnvInstances(p, ENVS).map((x) => x.name)).toEqual(['prod', 'dev']);
  });
});

describe('OKE profile resizing avoids configured networks', () => {
  const occupied = ['10.0.0.0/21', '10.0.64.0/21', '10.0.128.0/21', '10.0.192.0/18'];

  it.each(['medium', 'large'] as const)('allocates distinct %s VCNs clear of hub, projects and other platforms', (size) => {
    const original = newPlatform('oke_simple', []);
    const oldNetworks = platformEnvInstances(original, ENVS).map((p) => p.vcnCidr);
    const updated = applyPlatformPatch(original, okeNetworkProfilePatch(original, size), ENVS, [...occupied, ...oldNetworks]);
    const instances = platformEnvInstances(updated, ENVS);
    expect(instances).toHaveLength(3);
    const all = [...occupied];
    for (const instance of instances) {
      expect(parseCidr(instance.vcnCidr)?.prefix).toBe(size === 'medium' ? 18 : 16);
      expect(all.some((cidr) => overlaps(cidr, instance.vcnCidr))).toBe(false);
      expect(instance.subnets.length).toBeGreaterThan(0);
      all.push(instance.vcnCidr);
    }
    expect(original.vcnCidr).toBe('10.0.80.0/20');
  });

  it('repairs an already overlapping medium profile and only allocates selected environments', () => {
    const original = { ...newPlatform('oke_simple', []), environments: ['prod'], vcnCidr: '10.0.64.0/18' };
    const updated = applyPlatformPatch(original, okeNetworkProfilePatch(original, 'medium'), ENVS, [...occupied, original.vcnCidr]);
    expect(platformEnvInstances(updated, ENVS).map((p) => p.vcnCidr)).toEqual(['10.1.0.0/18']);
    expect(Object.keys(updated.overrides!)).toEqual(['prod']);
  });

  it('preserves a nonconflicting resized range and stays stable when reapplied', () => {
    const original = { ...newPlatform('oke_simple', []), environments: ['prod'], vcnCidr: '10.140.0.0/20' };
    const updated = applyPlatformPatch(original, okeNetworkProfilePatch(original, 'medium'), ENVS, [...occupied, original.vcnCidr]);
    expect(updated.vcnCidr).toBe('10.140.0.0/18');
    expect(applyPlatformPatch(updated, okeNetworkProfilePatch(updated, 'medium'), ENVS, [...occupied, updated.vcnCidr])).toEqual(updated);
  });

  it('does not release another resource with the same CIDR', () => {
    const original = { ...newPlatform('oke_simple', []), environments: ['prod'] };
    const updated = applyPlatformPatch(original, okeNetworkProfilePatch(original, 'small'), ENVS, [original.vcnCidr, original.vcnCidr]);
    expect(overlaps(updated.vcnCidr, original.vcnCidr)).toBe(false);
  });

  it('leaves an exhausted private range empty rather than allocating overlapping addresses', () => {
    const original = { ...newPlatform('oke_simple', []), environments: ['prod'], vcnCidr: '192.168.80.0/20' };
    const updated = applyPlatformPatch(original, okeNetworkProfilePatch(original, 'large'), ENVS, ['192.168.0.0/16', original.vcnCidr]);
    expect(updated.vcnCidr).toBe('');
    expect(platformEnvInstances(updated, ENVS)[0].vcnCidr).toBe('');
  });
});


describe('editing profile-owned OKE VCNs', () => {
  it('changes only the selected environment, retaining the profile and recalculating its subnets', () => {
    const original = newPlatform('oke_simple', []);
    const before = platformEnvInstances(original, ENVS);
    const updated = { ...original, ...setOkeEnvironmentCidr(original, ENVS, 'prod', '10.140.0.0/20') };
    const after = platformEnvInstances(updated, ENVS);
    expect(updated.okeParams?.clusterSize).toBe('small');
    expect(after[0].subnets).toEqual(okeProfileSubnets('10.140.0.0/20', 'small', 'native', false));
    expect(after.slice(1).map((instance) => [instance.vcnCidr, instance.subnets])).toEqual(before.slice(1).map((instance) => [instance.vcnCidr, instance.subnets]));
    expect(original.vcnCidr).toBe('10.0.80.0/20');
  });
  it('requires the selected prefix and a canonical network address', () => {
    expect(okeProfileCidrError('10.140.0.0/16', 'large')).toBeNull();
    expect(okeProfileCidrError('10.140.1.0/16', 'large')).toContain('10.140.0.0/16');
    expect(okeProfileCidrError('10.140.0.0/20', 'large')).toContain('/16');
    expect(okeProfileCidrError('', 'large')).toContain('/16');
  });
});


it('defaults API Server access to only the current hub management subnet', () => {
  expect(okeDefaultParams().apiAllowedCidrs).toEqual(['10.0.3.0/24']);
  const network = { subnets: [{ name: 'lb', cidr: '172.20.1.0/24' }, { name: 'mgmt', cidr: '172.20.3.0/24' }] };
  expect(newPlatform('oke_simple', [], ENVS, [], network).okeParams!.apiAllowedCidrs).toEqual(['172.20.3.0/24']);
  expect(okeDefaultParams({ subnets: [] }).apiAllowedCidrs).toEqual([]);
});
