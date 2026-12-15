import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, setAssetLoader } from './jsonnetVm';
import { GeneratorError, generateFromConfigCode, generateFromUpstreamDefaults, generateOutputs } from './generate';
import { buildVirtualFs } from './virtualFs';
import { emptyLzModel, envNetworkDefaults } from '../model/defaults';
import { applyPlatformPatch, newPlatform, newSharedPlatform, okeNetworkProfilePatch, platformEnvInstances } from '../services/platforms';
import { configuredVcnCidrs } from '../services/exadata';
import { getHubKind, hubKindDefaults } from '../services/hubKinds';
import { generatorNames } from '../services/generatorNaming';
import { emptyHybridConnectivity, newVpn } from '../services/hybridConnectivity';
import type { HubKind, LzModel } from '../model/types';
import { createRegionalModel } from '../services/regionalDeployment';
import { buildRouteTables } from '../services/routeTables';
import { buildGraph } from '../diagram/buildGraph';
import { importConfig } from '../services/importConfig';
import { buildConfig } from '../services/lzConfig';
import ipsecOptions from '../../../../gen/addons/oci-hybrid-connectivity/ipsec-options.json';

/** The browser fetches the engine over HTTP; under vitest we read it off disk. */
beforeAll(() => {
  setAssetLoader(async () => ({
    wasmBinary: readFileSync(resolve('3rd/go-jsonnet/libjsonnet.wasm')),
  }));
});

const fixture = (name: string) =>
  JSON.parse(readFileSync(resolve('../../blueprints/one-oe/runtime/one-stack', name), 'utf8'));

const PUBLIC_HUB_SUBNETS: Record<HubKind, string[]> = {
  hub_a: ['fw-dmz', 'lb'],
  hub_b: ['lb'],
  hub_c: ['untrust', 'lb'],
  hub_e: ['lb'],
};

function collectObjects(value: unknown, output: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!value || typeof value !== 'object') return output;
  if (!Array.isArray(value)) output.push(value as Record<string, unknown>);
  Object.values(value).forEach((child) => collectObjects(child, output));
  return output;
}

function expectHubGeneratorContract(files: Record<string, string>, hubKind: HubKind) {
  const network = JSON.parse(files['network.json']);
  const objects = collectObjects(network);
  expect(objects.some((entry) => entry.display_name === generatorNames.hubVcn('fra'))).toBe(true);
  expect(objects.some((entry) => entry.display_name === generatorNames.hubDrg('fra'))).toBe(true);
  expect(objects.some((entry) => entry.display_name === generatorNames.hubAttachment('fra'))).toBe(true);

  for (const subnet of getHubKind(hubKind)!.defaultSubnets) {
    const name = generatorNames.hubSubnet('fra', subnet.name);
    const generated = objects.find((entry) => entry.display_name === name && entry.cidr_block === subnet.cidr);
    expect(generated, `${hubKind} ${name}`).toBeDefined();
    const isPublic = generated?.prohibit_internet_ingress === false
      && generated?.prohibit_public_ip_on_vnic === false;
    expect(isPublic, `${hubKind} ${name} public classification`).toBe(PUBLIC_HUB_SUBNETS[hubKind].includes(subnet.name));
  }
}

describe('virtualFs', () => {
  it('uses repository-relative generator paths without rewriting imports', () => {
    const { files, entry, defaults } = buildVirtualFs();
    expect(entry).toBe('landing_zone_multi.jsonnet');
    expect(defaults).toBe('defaults.libsonnet');
    expect(files[entry]).toBeDefined();
    expect(files[defaults]).toBeDefined();
    expect(files['workload-extensions/oke/simple/oke_network_resources.libsonnet']).toBeDefined();
  });
});

describe('hybrid IPSec proposal contract', () => {
  const fields = Object.entries(ipsecOptions).flatMap(([phase, fields]) =>
    Object.entries(fields).map(([field, values]) => ({ phase, field, values })),
  );
  async function normalizeTunnels(tunnels: Record<string, unknown>[]) {
    const { files } = buildVirtualFs();
    files['ipsec-check.jsonnet'] = `local c = import 'addons/oci-hybrid-connectivity/config.libsonnet'; [c.normalize({
      ipsecs: { office: { cpe_id: 'ocid1.cpe.oc1..example', remote_cidrs: ['172.20.0.0/16'],
        tunnels_management: { tunnel_1: tunnel, tunnel_2: { routing: 'STATIC' } },
      } },
    }).ipsecs.office.tunnels_management.tunnel_1 for tunnel in ${JSON.stringify(tunnels)}]`;
    return evaluate('ipsec-check.jsonnet', files);
  }

  it.each(fields)('accepts every allowed $phase.$field value without enabling custom proposals', async ({ phase, field, values }) => {
    const flag = phase === 'phase_one_details' ? 'is_custom_phase_one_config' : 'is_custom_phase_two_config';
    const tunnels = values.map((value) => ({ routing: 'STATIC', [phase]: { [flag]: false, [field]: value } }));
    await expect(normalizeTunnels(tunnels)).resolves.toEqual(tunnels.map((tunnel) => ({ ...tunnel, ike_version: 'V2' })));
  });

  it.each(fields)('rejects malformed or cross-phase $phase.$field values with the allowed choices', async ({ phase, field, values }) => {
    const flag = phase === 'phase_one_details' ? 'is_custom_phase_one_config' : 'is_custom_phase_two_config';
    const wrongPhase = phase === 'phase_one_details' ? 'HMAC_SHA1_128' : 'SHA1_96';
    for (const value of [wrongPhase, 'not-an-option', 42]) {
      await expect(normalizeTunnels([{ routing: 'STATIC', [phase]: { [flag]: false, [field]: value } }]))
        .rejects.toThrow(`${phase}.${field} must be one of: ${values.join(', ')}`);
    }
  });

  it('retains omitted and null proposal settings without selecting algorithms', async () => {
    const tunnels = [
      { routing: 'STATIC' },
      { routing: 'STATIC', phase_one_details: null, phase_two_details: null },
      { routing: 'STATIC', phase_one_details: { custom_authentication_algorithm: null }, phase_two_details: { dh_group: null } },
    ];
    await expect(normalizeTunnels(tunnels)).resolves.toEqual(tunnels.map((tunnel) => ({ ...tunnel, ike_version: 'V2' })));
  });
});

describe('hybrid VPN identity contract', () => {
  async function normalizeIdentity(identity: Record<string, unknown>) {
    const { files } = buildVirtualFs();
    files['identity-check.jsonnet'] = `local c = import 'addons/oci-hybrid-connectivity/config.libsonnet'; c.normalize({
      ipsecs: { office: { cpe_id: 'ocid1.cpe.oc1..example', remote_cidrs: ['172.20.0.0/16'],
        tunnels_management: { [key]: { routing: 'STATIC' } for key in ['tunnel_1', 'tunnel_2'] },
      } + ${JSON.stringify(identity)} },
    }).ipsecs.office`;
    return evaluate('identity-check.jsonnet', files);
  }

  it.each([
    {},
    { cpe_local_identifier_type: 'IP_ADDRESS' },
    { cpe_local_identifier_type: 'IP_ADDRESS', cpe_local_identifier: '203.0.113.10' },
    { cpe_local_identifier_type: 'HOSTNAME', cpe_local_identifier: 'vpn.example.com' },
  ])('keeps ordinary IP fallback or an explicit matching identity: %j', async (identity) => {
    const normalized = await normalizeIdentity(identity);
    expect(normalized).toMatchObject(identity);
    if (!('cpe_local_identifier' in identity)) expect(normalized).not.toHaveProperty('cpe_local_identifier');
  });

  it.each([undefined, '', '   '])('requires a nonblank HOSTNAME identifier: %s', async (cpe_local_identifier) => {
    await expect(normalizeIdentity({ cpe_local_identifier_type: 'HOSTNAME', cpe_local_identifier }))
      .rejects.toThrow('cpe_local_identifier is required when cpe_local_identifier_type is HOSTNAME');
  });

  it('rejects an unsupported identity type', async () => {
    await expect(normalizeIdentity({ cpe_local_identifier_type: 'OTHER' }))
      .rejects.toThrow('cpe_local_identifier_type must be IP_ADDRESS or HOSTNAME');
  });
});

describe('hybrid generic CPE contract', () => {
  async function normalizeDevice(selector: Record<string, unknown>) {
    const { files } = buildVirtualFs();
    files['cpe-check.jsonnet'] = `(import 'addons/oci-hybrid-connectivity/config.libsonnet').normalize({
      customer_premises_equipments: { office: { ip_address: '203.0.113.10' } + ${JSON.stringify(selector)} },
    }).customer_premises_equipments.office`;
    return evaluate('cpe-check.jsonnet', files);
  }

  it('accepts only the public IP for newly registered equipment', async () => {
    await expect(normalizeDevice({})).resolves.toEqual({ ip_address: '203.0.113.10' });
  });

  it.each([
    { cpe_device_shape_id: '51d06bb2-cbf6-44df-8e7b-3e8bf1750c47' },
    { cpe_device_shape_vendor_name: 'Fortinet' },
    { cpe_device_shape_vendor_name: 'Other' },
    { cpe_device_shape_id: 'shape-id', cpe_device_shape_vendor_name: 'Fortinet' },
  ])('rejects configurable device selectors: %j', async (selector) => {
    await expect(normalizeDevice(selector)).rejects.toThrow('unsupported');
  });
});

describe('hybrid FastConnect provider selector', () => {
  const circuit = { type: 'PRIVATE', remote_cidrs: ['172.20.0.0/16'], provider_service_id: 'ocid1.providerservice.oc1.eu-frankfurt-1.example' };
  async function renderCircuits(circuits: Record<string, unknown>, realm = 'oc1', region = 'eu-frankfurt-1', short = 'fra') {
    const { files } = buildVirtualFs();
    const config = {
      region, region_short_name: short, realm, cis_level: 1,
      hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
      environments: { production: { project_network: { network: { vcn: '10.0.64.0/21' } } } },
      hybrid_connectivity: { fast_connect_virtual_circuits: circuits },
    };
    files['provider-check.jsonnet'] = `(import 'landing_zone.libsonnet')(${JSON.stringify(config)}).network.network_configuration.network_configuration_categories['0-shared'].non_vcn_specific_gateways.fast_connect_virtual_circuits`;
    return evaluate('provider-check.jsonnet', files) as Promise<Record<string, Record<string, unknown>>>;
  }

  it('rejects public FastConnect in Blueprint Factory source', async () => {
    await expect(renderCircuits({ primary: { ...circuit, type: 'PUBLIC' } }))
      .rejects.toThrow('only private FastConnect circuits are supported');
  });

  it.each(['public_prefixes', 'routing_policy'])('rejects the removed public-circuit field %s', async (field) => {
    await expect(renderCircuits({ primary: { ...circuit, [field]: {} } })).rejects.toThrow('unsupported keys');
  });

  it('preserves explicit provider OCIDs without creating a name lookup key', async () => {
    const rendered = await renderCircuits({ primary: { type: 'PRIVATE', remote_cidrs: ['172.20.0.0/16'], provider_service_id: 'ocid1.providerservice.oc1..example', provider_service_key_name: 'ACTIVATION-REFERENCE' } });
    expect(rendered['FCVC-FRA-LZ-HUB-PRIMARY-KEY'].provider_service_id).toBe('ocid1.providerservice.oc1..example');
    expect(rendered['FCVC-FRA-LZ-HUB-PRIMARY-KEY']).not.toHaveProperty('provider_service_key');
    expect(rendered['FCVC-FRA-LZ-HUB-PRIMARY-KEY'].provider_service_key_name).toBe('ACTIVATION-REFERENCE');
  });

  it('rejects the removed name-based provider selector', async () => {
    await expect(renderCircuits({ primary: { ...circuit, provider_service: { provider_name: 'Equinix', provider_service_name: 'Fabric' } } }))
      .rejects.toThrow('unsupported keys');
  });
});

describe('generator (go-jsonnet wasm)', () => {
  it.each(['abcd', ' fr2', 'fr2 ', 'fr-2'])('rejects a custom region short name over three characters: %j', async (regionShortName) => {
    const model = emptyLzModel();
    model.foundation.regionShortName = regionShortName;
    const output = generateOutputs(model);
    await expect(output).rejects.toBeInstanceOf(GeneratorError);
    await expect(output).rejects.toThrow('Use 3 characters or fewer for the region short name.');
  });

  it('normalizes a custom region short name in generated resource names', async () => {
    const regionShortName = 'FR2';
    const model = emptyLzModel();
    model.foundation.regionShortName = regionShortName;
    const out = await generateOutputs(model);
    expect(out.config).toContain(`region_short_name: '${regionShortName}'`);
    expect(out.files['network.json']).toContain('vcn-fr2-lz-hub');
    expect(out.files['network.json']).not.toContain('vcn-fra-lz-hub');
  }, 60_000);

  it('rejects an oversized saved short name before evaluating topology naming limits', async () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'custom';
    model.sharedPlatforms = [{ ...newSharedPlatform('custom', []), key: 'core' }];
    await expect(generateOutputs(model)).rejects.toThrow('Use 3 characters or fewer for the region short name.');
  }, 60_000);

  it('generates complete cross-tenancy acceptor and requester IAM from Studio RPC inputs', async () => {
    const model = emptyLzModel();
    model.environments = []; model.projects = [];
    model.remotePeeringConnections = [
      { id: 'accept', name: 'accept', role: 'acceptor', peerRegionName: 'eu-amsterdam-1', remoteCidrs: ['10.4.0.0/21'], peerTenancyOcid: 'ocid1.tenancy.oc1..requester', requestorGroupOcid: 'ocid1.group.oc1..networkadmin' },
      { id: 'request', name: 'request', role: 'requester', peerRegionName: 'eu-paris-1', remoteCidrs: ['10.5.0.0/21'], peerId: 'RPC-PEER-KEY', peerTenancyOcid: 'ocid1.tenancy.oc1..acceptor' },
    ];
    const out = await generateOutputs(model);
    expect(out.files['iam.json']).toContain('ocid1.tenancy.oc1..requester');
    expect(out.files['iam.json']).toContain('ocid1.group.oc1..networkadmin');
    expect(out.files['iam.json']).toContain('ocid1.tenancy.oc1..acceptor');
    expect(out.files['network.json']).toContain('RPC-PEER-KEY');
  }, 60_000);
  it.each<HubKind>(['hub_a', 'hub_b', 'hub_c', 'hub_e'])('generates %s regional DR with X-RPC and no environments', async (hubKind) => {
    const model = createRegionalModel();
    model.network = { hubKind, ...hubKindDefaults(hubKind) };
    Object.assign(model.foundation, { homeRegion: 'eu-frankfurt-1', region: 'eu-amsterdam-1', regionShortName: 'ams' });
    model.remotePeeringConnections = [{ id: 'home', name: 'home', role: 'requester', remoteCidrs: ['10.3.0.0/21'], peerRegionName: 'eu-frankfurt-1', peerId: 'RPC-HOME-KEY' }];
    const out = await generateOutputs(model);
    expect(out.files['iam.json']).toBeUndefined();
    expect(out.files['governance.json']).toBeUndefined();
    expect(out.files['security_cis2.json']).toContain('vaults');
    const security = JSON.stringify(JSON.parse(out.files['security_cis2.json']));
    expect(security).not.toContain('security_zones');
    expect(security).not.toContain('cloud_guard');
    const objects = collectObjects(JSON.parse(out.files['network.json']));
    expect(objects.some((object) => object.peer_key === 'RPC-HOME-KEY')).toBe(true);
    expect(objects.some((object) => object.type === 'REMOTE_PEERING_CONNECTION')).toBe(true);
    const rpcTable = objects.find((object) => object.display_name === 'drgrt-ams-lz-rpc-home')!;
    const diagramTable = buildRouteTables(model, JSON.parse(out.files['network.json'])).find((table) => table.name === rpcTable.display_name)!;
    expect(diagramTable.name).toBe(rpcTable.display_name);
    expect(diagramTable.rules.some((rule) => rule.destination === '0.0.0.0/0')).toBe(hubKind !== 'hub_e');
    expect(buildGraph(model, 5).nodes.some((node) => node.id === 'rpc-home')).toBe(true);
  }, 60_000);
  it.each<HubKind>(['hub_a', 'hub_b', 'hub_c', 'hub_e'])('generates %s without environments', async (hubKind) => {
    const model = emptyLzModel();
    model.environments = [];
    model.projects = [];
    model.network = { hubKind, ...hubKindDefaults(hubKind) };
    const out = await generateOutputs(model);
    expect(out.files['network.json']).toContain('0-shared');
    expect(out.files['iam.json']).toBeDefined();
    expect(out.config).toContain('environments: {}');
  }, 60_000);
  it.each(['hub_a', 'hub_b', 'hub_c', 'hub_e'] as const)('%s assigns VPN and private circuits to one HC ingress table', async (hubKind) => {
    const model = emptyLzModel();
    model.network = { hubKind, ...hubKindDefaults(hubKind) };
    const hybrid = model.hybridConnectivity = emptyHybridConnectivity();
    hybrid.customer_premises_equipments.office = { ip_address: '203.0.113.10' };
    hybrid.ipsecs.office = { ...newVpn('office'), remote_cidrs: ['172.20.0.0/16'] };
    hybrid.fast_connect_virtual_circuits.primary = {
      type: 'PRIVATE', remote_cidrs: ['172.20.0.0/16'], provider_service_id: 'ocid1.providerservice.oc1..example',
    };
    hybrid.fast_connect_virtual_circuits.draft = {
      ...hybrid.fast_connect_virtual_circuits.primary, provision_fc_virtual_circuit: false,
    };
    const out = await generateOutputs(model);
    const gateways = JSON.parse(out.files['network.json']).network_configuration.network_configuration_categories['0-shared'].non_vcn_specific_gateways;
    const drg = gateways.dynamic_routing_gateways['DRG-FRA-LZ-HUB-KEY'];
    const key = 'DRGRT-FRA-LZ-HUB-HC-KEY';
    expect(drg).not.toHaveProperty('default_drg_route_tables');
    for (const tunnel of ['tunnel_1', 'tunnel_2']) {
      expect(gateways.ipsecs['IPSEC-FRA-LZ-HUB-OFFICE-KEY'].tunnels_management[tunnel].drg_route_table_id).toBe(key);
    }
    expect(gateways.fast_connect_virtual_circuits['FCVC-FRA-LZ-HUB-PRIMARY-KEY'].drg_route_table_id).toBe(key);
    expect(gateways.fast_connect_virtual_circuits['FCVC-FRA-LZ-HUB-DRAFT-KEY']).not.toHaveProperty('drg_route_table_id');
    expect(drg.drg_route_tables).not.toHaveProperty('DRGRT-FRA-LZ-HUB-VPN-KEY');
    expect(drg.drg_route_tables).not.toHaveProperty('DRGRT-FRA-LZ-HUB-FASTCONNECT-KEY');
    const table = drg.drg_route_tables[key];
    expect(table.display_name).toBe('drgrt-fra-lz-hc');
    expect(table.is_ecmp_enabled).toBe(false);
    if (hubKind === 'hub_e') {
      expect(table.import_drg_route_distribution_key).toBe('DRGRD-FRA-LZ-HUB-HYBRID-LOCAL-KEY');
      expect(table.route_rules).toEqual({});
    } else {
      const rules = Object.values<Record<string, unknown>>(table.route_rules);
      expect(rules.length).toBeGreaterThan(1);
      expect(rules.every((rule) => rule.destination !== '0.0.0.0/0' && rule.next_hop_drg_attachment_key === 'DRGATT-FRA-LZ-HUB-VCN-KEY')).toBe(true);
    }
    expect(Object.keys(gateways.ipsecs)).toHaveLength(1);
    expect(Object.keys(gateways.fast_connect_virtual_circuits)).toHaveLength(2);
  }, 60_000);

  it('generates direct physical FastConnect after the provider OCID is cleared', async () => {
    const model = emptyLzModel();
    const hybrid = model.hybridConnectivity = emptyHybridConnectivity();
    hybrid.fast_connect_virtual_circuits.direct = {
      type: 'PRIVATE', remote_cidrs: ['172.20.0.0/16'], provider_service_id: '', customer_asn: '65001',
      cross_connect_mappings: { primary: {
        cross_connect_or_cross_connect_group_id: 'ocid1.crossconnectgroup.oc1..example', vlan: '100',
        customer_bgp_peering_ip: '192.168.254.1/30', oracle_bgp_peering_ip: '192.168.254.2/30',
      } },
    };
    const out = await generateOutputs(model);
    const gateways = JSON.parse(out.files['network.json']).network_configuration.network_configuration_categories['0-shared'].non_vcn_specific_gateways;
    const circuit = gateways.fast_connect_virtual_circuits['FCVC-FRA-LZ-HUB-DIRECT-KEY'];
    expect(circuit).not.toHaveProperty('provider_service_id');
    expect(circuit.cross_connect_mappings.primary.cross_connect_or_cross_connect_group_id).toBe('ocid1.crossconnectgroup.oc1..example');
  }, 60_000);

  it('rejects OCI-reserved inside-tunnel addresses before producing configuration', async () => {
    const { files } = buildVirtualFs();
    files['check.jsonnet'] = `local c = import 'addons/oci-hybrid-connectivity/config.libsonnet'; c.normalize({
      ipsecs: { office: { cpe_id: 'ocid1.cpe.oc1..example', remote_cidrs: ['172.20.0.0/16'],
        tunnels_management: { [k]: { routing: 'BGP', bgp_session_info: {
          customer_bgp_asn: 65001, customer_interface_ip: '169.254.10.1/30', oracle_interface_ip: '169.254.10.2/30',
        } } for k in ['tunnel_1', 'tunnel_2'] },
      } },
    })`;
    await expect(evaluate('check.jsonnet', files)).rejects.toThrow(/OCI-reserved/);
  }, 60_000);
  it('keeps canonical identities for repeated and same-named relative imports', async () => {
    const files = {
      'main.jsonnet': `
        local left = import 'a/use.jsonnet';
        local right = import 'b/use.jsonnet';
        [left, right, left]
      `,
      'a/use.jsonnet': `{
        profile: import './profiles.libsonnet',
        shared: import '../shared.libsonnet',
      }`,
      'a/profiles.libsonnet': "'profile-a'",
      'b/use.jsonnet': `{
        profile: import './profiles.libsonnet',
        shared: import '../shared.libsonnet',
      }`,
      'b/profiles.libsonnet': "'profile-b'",
      'shared.libsonnet': "'shared'",
    };

    await expect(evaluate('main.jsonnet', files)).resolves.toEqual([
      { profile: 'profile-a', shared: 'shared' },
      { profile: 'profile-b', shared: 'shared' },
      { profile: 'profile-a', shared: 'shared' },
    ]);
  }, 60_000);

  // Booting the wasm engine and evaluating the full generator takes a second or two.
  it('reproduces the published Hub A network and keeps generic defaults untagged', async () => {
    const published = await generateFromConfigCode(
      "(import 'blueprints/one-oe/runtime/one-stack/profiles.libsonnet').hub_a.config",
    );
    expect(JSON.parse(published['network.json'])).toEqual(fixture('oneoe_network_hub_a.json'));

    const defaults = await generateFromUpstreamDefaults('hub_a');
    expect(defaults['network.json']).not.toContain('tagns-lz-cost-governance.');
  }, 60_000);

  it('emits the full artifact set for a default wizard model', async () => {
    const out = await generateOutputs(emptyLzModel());
    expect(out.primary).toEqual(['network.json']);
    expect(out.secondary).toEqual(['governance.json', 'iam.json', 'observability_cis2.json', 'security_cis2.json', 'security_zones_environment_cis2.json']);
    expect(Object.keys(out.files).sort()).toEqual([...out.primary, ...out.secondary].sort());
    expect(out.config).toContain("kind: 'hub_a'");

    const net = JSON.parse(out.files['network.json']).network_configuration;
    expect(Object.keys(net.network_configuration_categories)).toContain('0-shared');
    const hub = net.network_configuration_categories['0-shared'].vcns['VCN-FRA-LZ-HUB-KEY'];
    expect(hub.cidr_blocks).toEqual(['10.0.0.0/21']);
    expectHubGeneratorContract(out.files, 'hub_a');
  }, 60_000);

  it('writes configured One-OE recipients to their notification topics', async () => {
    const base = emptyLzModel();
    const out = await generateOutputs({
      ...base,
      foundation: { ...base.foundation, notifications: { useSingleRecipient: false,
        default: 'ops@example.com, noc@example.com', cloudguard: 'security@example.com',
        iam: 'iam@example.com', network: 'network@example.com', security: 'soc@example.com',
      } },
    });
    const topics = JSON.parse(out.files['observability_cis2.json']).notifications_configuration.topics;
    const recipients = (key: string) => topics[`NOTT-LZ-${key}-KEY`].subscriptions[0].values;
    expect(recipients('CLOUDGUARD')).toEqual(['security@example.com']);
    expect(recipients('IAM')).toEqual(['iam@example.com']);
    expect(recipients('NETWORK')).toEqual(['network@example.com']);
    expect(recipients('SECURITY')).toEqual(['soc@example.com']);
  }, 60_000);

  it('uses one recipient for all One-OE topics in single-email mode', async () => {
    const model = emptyLzModel();
    model.foundation.notifications = {
      useSingleRecipient: true, default: 'ops@example.com',
      cloudguard: 'old@example.com', iam: '', network: '', security: '',
    };
    const out = await generateOutputs(model);
    const topics = JSON.parse(out.files['observability_cis2.json']).notifications_configuration.topics;
    for (const topic of Object.values(topics) as Array<{ subscriptions: Array<{ values: string[] }> }>) {
      expect(topic.subscriptions[0].values).toEqual(['ops@example.com']);
    }
  }, 60_000);

  it('uses the One-OE Network recipients when ExaCS is enabled', async () => {
    const model = emptyLzModel();
    model.foundation.notifications = {
      useSingleRecipient: false,
      default: 'ops@example.com', cloudguard: '', iam: '', network: 'network@example.com', security: '',
    };
    model.exadata.exacs.enabled = true;
    model.exadata.exacs.service = 'vmc';
    model.exadata.exacs.notifications.default = 'db@example.com';
    const out = await generateOutputs(model);
    const topics = JSON.parse(out.files['observability_cis2.json']).notifications_configuration.topics;
    expect(topics['NOTT-LZ-NETWORK-KEY'].subscriptions[0].values).toEqual(['network@example.com']);
    expect(out.files['observability_cis2.json']).toContain('NOTT-LZ-EXACS-DB-WORKLOADS-KEY');
  }, 60_000);

  it.each(['exacc', 'exacs'] as const)('routes %s project topics to different environment teams', async (type) => {
    const model = emptyLzModel();
    const design = model.exadata[type];
    design.enabled = true;
    design.service = 'autonomous';
    design.projectDb = { 'environment-1': ['project-1'], 'environment-2': ['project-1'] };
    design.notifications = {
      useSingleRecipient: false, default: '', dbWorkloads: 'dba@example.com', infraWorkloads: 'infra@example.com',
      projectEmails: { 'environment-1': 'prod-dba@example.com', 'environment-2': 'preprod-dba@example.com' },
    };
    const out = await generateOutputs(model);
    const topics = JSON.parse(out.files['observability_cis2.json']).notifications_configuration.topics;
    const code = type.toUpperCase();
    expect(topics[`NOTT-LZ-PROD-${code}-PROJECTS-KEY`].subscriptions[0].values).toEqual(['prod-dba@example.com']);
    expect(topics[`NOTT-LZ-PREPROD-${code}-PROJECTS-KEY`].subscriptions[0].values).toEqual(['preprod-dba@example.com']);
    expect(topics[`NOTT-LZ-${code}-DB-WORKLOADS-KEY`].subscriptions[0].values).toEqual(['dba@example.com']);
    expect(topics[`NOTT-LZ-${code}-SHARED-INFRA-WORKLOADS-KEY`].subscriptions[0].values).toEqual(['infra@example.com']);
  }, 60_000);

  it.each([['exacc', 2], ['exacc', 3], ['exacs', 2], ['exacs', 3]] as const)(
    'separates %s UC%s infrastructure and DBA topics without AVMC tiers', async (type, useCase) => {
    const model = emptyLzModel();
    const design = model.exadata[type];
    design.enabled = true;
    design.service = 'vmc';
    design.environments = ['environment-1'];
    if (type === 'exacc') {
      model.exadata.exacc.database = 'per_environment';
      model.exadata.exacc.shared = useCase === 2;
    } else {
      model.exadata.exacs.database = 'per_environment';
      model.exadata.exacs.infrastructure = useCase === 2 ? 'shared' : 'per_environment';
    }
    design.notifications = {
      useSingleRecipient: false, default: '', infraWorkloads: 'shared-infra@example.com',
      environmentInfraEmails: { 'environment-1': 'prod-infra@example.com' },
      environmentDbEmails: { 'environment-1': 'prod-dba@example.com' },
    };
    const out = await generateOutputs(model);
    const topics = JSON.parse(out.files['observability_cis2.json']).notifications_configuration.topics;
    const code = type.toUpperCase();
    expect(Object.keys(topics)).toContain(`NOTT-LZ-PROD-${code}-INFRA-WORKLOADS-KEY`);
    expect(topics[`NOTT-LZ-PROD-${code}-INFRA-WORKLOADS-KEY`].subscriptions[0].values).toEqual(['prod-infra@example.com']);
    expect(topics[`NOTT-LZ-PROD-${code}-DB-WORKLOADS-KEY`].subscriptions[0].values).toEqual(['prod-dba@example.com']);
    expect(topics[`NOTT-LZ-PROD-${code}-PROJECTS-KEY`]).toBeUndefined();
    const observability = JSON.parse(out.files['observability_cis2.json']);
    const rules = observability.events_configuration.event_rules;
    expect(rules[`RUL-LZ-PROD-NOTIFICATION-PLATFORM-${code}-DB-KEY`].destination_topic_ids)
      .toEqual([`NOTT-LZ-PROD-${code}-DB-WORKLOADS-KEY`]);
    expect(rules[`RUL-LZ-PROD-NOTIFICATION-PLATFORM-${code}-VMC-KEY`].destination_topic_ids)
      .toEqual([`NOTT-LZ-PROD-${code}-INFRA-WORKLOADS-KEY`]);
    const platformAlarms = Object.values(observability.alarms_configuration.alarms) as Array<{
      compartment_id: string; destination_topic_ids: string[];
    }>;
    const destinations = platformAlarms.filter((alarm) => alarm.compartment_id === `CMP-LZ-PROD-${code}-DB-KEY`)
      .flatMap((alarm) => alarm.destination_topic_ids);
    expect(destinations.filter((topic) => topic === `NOTT-LZ-PROD-${code}-DB-WORKLOADS-KEY`)).toHaveLength(3);
    expect(destinations.filter((topic) => topic === `NOTT-LZ-PROD-${code}-INFRA-WORKLOADS-KEY`)).toHaveLength(4);
  }, 60_000);

  it('generates Hub E as a final-only no-firewall bundle', async () => {
    const base = emptyLzModel();
    const model: LzModel = {
      ...base,
      network: { ...base.network, hubKind: 'hub_e', ...hubKindDefaults('hub_e') },
    };
    const out = await generateOutputs(model);

    expect(out.config).toContain("kind: 'hub_e'");
    expect(out.files['network.json']).toBeDefined();
    expect(out.files['network_pre.json']).toBeUndefined();
    expect(out.files['network.json']).toContain('SN-FRA-LZ-HUB-LB-KEY');
    expect(out.files['network.json']).not.toContain('NFW-FRA-LZ-HUB');
    expectHubGeneratorContract(out.files, 'hub_e');
  }, 60_000);

  it.each(['hub_b', 'hub_c'] as const)('generates the canonical %s hub layout', async (hubKind) => {
    const base = emptyLzModel();
    const out = await generateOutputs({
      ...base,
      network: { ...base.network, hubKind, ...hubKindDefaults(hubKind) },
    });

    expect(out.config).toContain(`kind: '${hubKind}'`);
    expect(out.files['network.json']).toBeDefined();
    expectHubGeneratorContract(out.files, hubKind);
    if (hubKind === 'hub_c') {
      expect(out.files['network_backends.json']).toContain('NETWORK FIREWALL-1 PRIVATE IP OCID IN TRUST SUBNET');
      expect(out.files['network_backends.json']).toContain('NETWORK FIREWALL-1 PRIVATE IP OCID IN UNTRUST SUBNET');
    }
  }, 60_000);

  it.each(['hub_a', 'hub_b', 'hub_c', 'hub_e'] as const)('omits the %s example hub load balancer alongside OKE', async (hubKind) => {
    const base = emptyLzModel();
    const model: LzModel = {
      ...base,
      network: { hubKind, ...hubKindDefaults(hubKind) },
      environments: [{ id: 'environment-1', name: 'prod', securityZone: true, network: envNetworkDefaults(0) }],
      platforms: [newPlatform('oke_simple', [])],
    };
    const out = await generateOutputs(model);
    const body = out.files['network.json'];
    // The platform's per-environment VCN lands in the prod category.
    expect(body).toContain('10.0.80.0/20');
    const shared = JSON.parse(body).network_configuration.network_configuration_categories['0-shared'];
    expect(shared.non_vcn_specific_gateways.l7_load_balancers).toBeUndefined();
    // And OKE contributes its own extension artifacts alongside the core files.
    expect(Object.keys(out.files).some((f) => f.includes('oke'))).toBe(true);
  }, 60_000);

  it('uses generator-owned OKE profile subnets when cluster_size is selected', async () => {
    const base = emptyLzModel();
    const oke = newPlatform('oke_simple', []);
    const model: LzModel = {
      ...base,
      environments: [{ id: 'environment-1', name: 'prod', securityZone: true, network: envNetworkDefaults(0) }],
      platforms: [{ ...oke, subnets: [], vcnCidr: '10.140.0.0/20', okeParams: { ...oke.okeParams!, clusterSize: 'small', cniType: 'overlay', podsCidr: '10.244.0.0/16', createFss: true, publicLoadBalancer: true } }],
    };
    const out = await generateOutputs(model);
    expect(out.config).toContain("cluster_size: 'small'");
    expect(out.config).not.toContain('subnets: {}');
    expect(out.files['network.json']).toContain('SN-FRA-LZ-PROD-PLATFORM-OKE-FSS-KEY');
  }, 60_000);

  it('shows the generated OKE database and messaging subnet CIDRs in the diagram', async () => {
    const model = emptyLzModel();
    model.environments = [{ id: 'environment-1', name: 'prod', securityZone: false, network: envNetworkDefaults(0) }];
    const oke = newPlatform('oke_simple', [], model.environments);
    model.platforms = [{
      ...oke,
      okeParams: { ...oke.okeParams!, createDbSubnet: true, createMsgSubnet: true },
    }];
    const out = await generateOutputs(model);
    expect(out.config).toContain('create_db_subnet: true');
    expect(out.config).toContain('create_msg_subnet: true');
    const network = JSON.parse(out.files['network.json']).network_configuration;
    const subnets = network.network_configuration_categories['prod-platform-oke']
      .vcns['VCN-FRA-LZ-PROD-PLATFORM-OKE-KEY'].subnets;
    const preview = platformEnvInstances(model.platforms[0], model.environments)[0].subnets;
    const { nodes } = buildGraph(model);
    for (const role of ['database', 'messaging']) {
      const cidr = subnets[`SN-FRA-LZ-PROD-PLATFORM-OKE-${role.toUpperCase()}-KEY`].cidr_block;
      expect(preview.find(({ name }) => name === role)?.cidr).toBe(cidr);
      expect(nodes.some((node) => JSON.stringify(node).includes(cidr))).toBe(true);
    }
  }, 60_000);

  it.each([
    { cniType: 'native', role: 'pods', client: 'Pod NSG', messagingSubnet: false, separate: false },
    { cniType: 'overlay', role: 'workers', client: 'Worker NSG', messagingSubnet: true, separate: false },
    { cniType: 'native', role: 'pods', client: 'Streaming client NSG', messagingSubnet: true, separate: true },
    { cniType: 'overlay', role: 'workers', client: 'Streaming client NSG', messagingSubnet: false, separate: true },
  ] as const)('generates and diagrams OCI Streaming connections for $cniType OKE with separate=$separate', async ({ cniType, role, client, messagingSubnet, separate }) => {
    const model = emptyLzModel();
    model.environments = [{ id: 'environment-1', name: 'prod', securityZone: false, network: envNetworkDefaults(0) }];
    const oke = newPlatform('oke_simple', [], model.environments);
    model.platforms = [{
      ...oke,
      okeParams: {
        ...oke.okeParams!, cniType, createStreamingNsg: true, createMsgSubnet: messagingSubnet, separateStreamingNsg: separate,
        createDatabaseNsgs: true, dbServiceList: ['postgres'],
        ...(cniType === 'overlay' ? { podsCidr: '10.244.0.0/16' } : {}),
      },
    }];
    const config = buildConfig(model);
    const imported = importConfig(config).model;
    expect(buildConfig(imported)).toEqual(config);
    const { nodes, edges } = buildGraph(imported);
    const panel = nodes.find(({ id }) => id.endsWith('-streaming-access'))!;
    const database = nodes.find(({ id }) => id.endsWith('-database-access'))!;
    expect(panel.y).toBeGreaterThan(database.y + database.height);
    expect(panel.resourceItems?.map(({ name }) => name)).toEqual([
      `${client} → Kafka (TCP 9092)`,
      `${client} → REST (TCP 443)`,
      'Attach the Streaming NSG to your OCI Streaming private endpoint.',
      ...(separate ? ['Attach the client NSG to the intended workload network interfaces.'] : []),
    ]);
    const link = edges.find(({ target }) => target === panel.id);
    if (separate) expect(link).toBeUndefined();
    else expect(nodes.find(({ id }) => id === link?.source)?.label).toContain(`-${role}`);

    const out = await generateOutputs(imported);
    const vcn = JSON.parse(out.files['network.json']).network_configuration.network_configuration_categories['prod-platform-oke']
      .vcns['VCN-FRA-LZ-PROD-PLATFORM-OKE-KEY'];
    const sharedKey = `NSG-FRA-LZ-PROD-PLATFORM-OKE-${role.toUpperCase()}-KEY`;
    const dedicatedKey = 'NSG-FRA-LZ-PROD-PLATFORM-OKE-STREAMING-CLIENT-KEY';
    const clientKey = separate ? dedicatedKey : sharedKey;
    const endpointKey = 'NSG-FRA-LZ-PROD-PLATFORM-OKE-STREAMING-KEY';
    const endpoint = vcn.network_security_groups[endpointKey];
    const clientNsg = vcn.network_security_groups[clientKey];
    expect(Object.keys(endpoint.ingress_rules)).toEqual(['streaming_kafka', 'streaming_rest']);
    expect(Object.keys(endpoint.egress_rules)).toEqual(['streaming_kafka', 'streaming_rest']);
    const sharedNsg = vcn.network_security_groups[sharedKey];
    expect(sharedNsg.egress_rules.db_postgres_5432_5432).toBeDefined();
    if (separate) {
      expect(sharedNsg.egress_rules.streaming_kafka).toBeUndefined();
      expect(sharedNsg.ingress_rules.streaming_rest).toBeUndefined();
      expect(out.files['oke.json']).not.toContain(dedicatedKey);
    } else expect(vcn.network_security_groups[dedicatedKey]).toBeUndefined();
    for (const [api, port] of [['kafka', 9092], ['rest', 443]] as const) {
      const key = `streaming_${api}`;
      const base = { protocol: 'TCP', stateless: true };
      expect(endpoint.ingress_rules[key]).toMatchObject({ ...base, src: clientKey, src_type: 'NETWORK_SECURITY_GROUP', dst_port_min: String(port), dst_port_max: String(port) });
      expect(endpoint.egress_rules[key]).toMatchObject({ ...base, dst: clientKey, dst_type: 'NETWORK_SECURITY_GROUP', src_port_min: String(port), src_port_max: String(port) });
      expect(clientNsg.egress_rules[key]).toMatchObject({ ...base, dst: endpointKey, dst_type: 'NETWORK_SECURITY_GROUP', dst_port_min: String(port), dst_port_max: String(port) });
      expect(clientNsg.ingress_rules[key]).toMatchObject({ ...base, src: endpointKey, src_type: 'NETWORK_SECURITY_GROUP', src_port_min: String(port), src_port_max: String(port) });
    }
    expect(Boolean(vcn.subnets['SN-FRA-LZ-PROD-PLATFORM-OKE-MESSAGING-KEY'])).toBe(messagingSubnet);
    imported.platforms[0].okeParams!.createStreamingNsg = false;
    expect(buildGraph(imported).nodes.some(({ id }) => id.endsWith('-streaming-access'))).toBe(false);
  }, 60_000);

  it('exports named One-OE networks and distinct additional networks through Jsonnet', async () => {
    const model = emptyLzModel();
    model.network = { hubKind: 'hub_e', ...hubKindDefaults('hub_e') };
    model.foundation.cisLevel = 1;
    model.environments = ['dev', 'uat', 'dr', 'sandbox', 'demo'].map((name, index) => ({
      id: name, name, securityZone: false,
      network: envNetworkDefaults(index, name, index === 4 ? ['10.1.192.0/21'] : []),
    }));
    model.exadata.exacs = { ...model.exadata.exacs, enabled: true, service: 'vmc',
      database: 'per_environment', environments: model.environments.map((env) => env.id),
      notifications: { default: 'team@example.com' } };
    const out = await generateOutputs(model);
    const network = out.files['network.json'];
    for (const cidr of ['10.1.64.0/21', '10.1.128.0/21', '10.0.200.0/21',
      '10.1.104.0/21', '10.1.168.0/21', '10.0.240.0/22',
      '10.1.192.0/21', '10.1.200.0/21', '10.1.208.0/21', '10.1.216.0/21']) expect(network).toContain(cidr);
    expect(network).not.toContain('10.172.');
  }, 60_000);

  it('generates a Custom network-only platform without an unsupported extension', async () => {
    const base = emptyLzModel();
    const model: LzModel = {
      ...base,
      environments: [{ id: 'environment-1', name: 'prod', securityZone: true, network: envNetworkDefaults(0) }],
      platforms: [newPlatform('custom', [], [{ id: 'environment-1', name: 'prod' }])],
    };
    const out = await generateOutputs(model);
    expect(out.config).not.toContain("type: 'custom'");
    expect(out.files['network.json']).toContain('10.0.112.0/21');
    expect(out.files['network.json']).toContain('10.0.112.0/24');
  }, 60_000);

  it('attaches every environment and shared platform VCN to the DRG', async () => {
    const base = emptyLzModel();
    const sharedOne = newSharedPlatform('custom', []);
    const sharedTwo = newSharedPlatform('custom', [sharedOne]);
    const environmentPlatform = newPlatform('custom', [], [{ id: 'environment-1', name: 'prod' }]);
    const model: LzModel = {
      ...base,
      environments: [{ id: 'environment-1', name: 'prod', securityZone: true, network: envNetworkDefaults(0) }],
      platforms: [environmentPlatform],
      sharedPlatforms: [sharedOne, sharedTwo],
    };
    const out = await generateOutputs(model);
    const body = out.files['network.json'];

    expect(body).toContain(generatorNames.environmentPlatformAttachment('fra', 'prod', environmentPlatform.key));
    expect(body).toContain(generatorNames.sharedPlatformAttachment('fra', sharedOne.key));
    expect(body).toContain(generatorNames.sharedPlatformAttachment('fra', sharedTwo.key));
  }, 60_000);

  it('surfaces a generator assertion as a GeneratorError instead of crashing', async () => {
    const base = emptyLzModel();
    // The prod spoke VCN deliberately overlaps the hub VCN; config.libsonnet asserts
    // that every VCN CIDR is disjoint.
    const model: LzModel = {
      ...base,
      environments: [{
        id: 'environment-1',
        name: 'prod',
        securityZone: false,
        network: { ...envNetworkDefaults(0), vcnCidr: base.network.hubVcnCidr },
      }],
      projects: [],
      platforms: [],
    };
    await expect(generateOutputs(model)).rejects.toThrow(GeneratorError);
  }, 60_000);
});

it.each(['medium', 'large'] as const)('generates OKE %s after resizing alongside default project networks', async (size) => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  model.platforms = [platform];
  model.platforms = [applyPlatformPatch(platform, okeNetworkProfilePatch(platform, size), model.environments, configuredVcnCidrs(model))];
  const out = await generateOutputs(model);
  for (const instance of platformEnvInstances(model.platforms[0], model.environments)) {
    expect(out.files['network.json']).toContain(instance.vcnCidr);
  }
  expect(Object.keys(out.files).some((file) => file.includes('oke'))).toBe(true);
}, 60_000);

it('generates a cluster without worker pools when node pool creation is disabled', async () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams!.createNodePools = false;
  model.platforms = [platform];
  const out = await generateOutputs(model);
  expect(out.config).toContain('create_node_pools: false');
  expect(out.config).not.toContain('worker_image:');
  expect(out.files['oke.json']).toBeDefined();
  const deployments = JSON.parse(out.files['oke.json']).oke_configuration;
  expect(Object.values(deployments).every((value) => !Object.hasOwn(value as object, 'workers_configuration'))).toBe(true);
  expect(out.files['oke_workers.json']).toBeUndefined();
  expect(out.files['network.json']).toBeDefined();
}, 60_000);

it.each([1, 2] as const)('generates native OKE 0.3.0 deployments for CIS%d with explicit worker defaults', async (cisLevel) => {
  const model = emptyLzModel();
  model.foundation.cisLevel = cisLevel;
  const platform = newPlatform('oke_simple', []);
  platform.okeParams!.createNodePools = true;
  model.platforms = [platform];
  const out = await generateOutputs(model);
  expect(out.files['oke_clusters.json']).toBeUndefined();
  expect(out.files['oke_workers.json']).toBeUndefined();
  const deployments = JSON.parse(out.files['oke.json']).oke_configuration;
  expect(Object.keys(deployments)).toHaveLength(model.environments.length);
  for (const key of Object.keys(deployments)) {
    const deployment = deployments[key];
    const cluster = deployment.cluster_configuration;
    const workers = deployment.workers_configuration;
    const pool = workers.worker_pools[Object.keys(workers.worker_pools)[0]];
    expect(cluster.cluster_type).toBe('enhanced');
    expect(cluster.cni_type).toBe('native');
    expect(cluster.options.kubernetes_network_config.pods_cidr).toBeUndefined();
    expect(cluster.networking.service_lb_subnet_ids).toHaveLength(1);
    expect(pool.shape).toBe('VM.Standard.E5.Flex');
    expect(pool.os_version).toBe('9');
    expect(pool.ocpus).toBe(1);
    expect(pool.memory).toBe(8);
    expect(pool.pod_subnet_id).toBeDefined();
    expect(pool.disable_default_cloud_init).toBeUndefined();
    expect(pool.cloud_init?.[0]?.content ?? '').not.toContain('oke_init_script');
    expect(pool.pv_transit_encryption).toBe(cisLevel === 2);
    expect(!!cluster.encryption).toBe(cisLevel === 2);
    expect(!!pool.volume_kms_key_id).toBe(cisLevel === 2);
    expect(Object.keys(workers.worker_pools)).toHaveLength(1);
  }
}, 60_000);

it('generates OKE 0.3.0 Flannel with Oracle Linux 8 and no native pod subnet', async () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, createNodePools: true, cniType: 'overlay', podsCidr: '10.244.0.0/16', workerImage: '8\\.[0-9]+' };
  model.platforms = [platform];
  const out = await generateOutputs(model);
  const deployments = JSON.parse(out.files['oke.json']).oke_configuration;
  for (const key of Object.keys(deployments)) {
    const { cluster_configuration: cluster, workers_configuration: workers } = deployments[key];
    const pool = workers.worker_pools[Object.keys(workers.worker_pools)[0]];
    expect(cluster.cni_type).toBe('flannel');
    expect(cluster.options.kubernetes_network_config.pods_cidr).toBe('10.244.0.0/16');
    expect(pool.os_version).toBe('8');
    expect(pool.pod_subnet_id).toBeUndefined();
    expect(pool.pod_nsg_ids).toBeUndefined();
  }
}, 60_000);

it.each(['hub_a', 'hub_b', 'hub_c', 'hub_e'] as const)('independently controls worker and native pod internet routes and NSGs in %s', async (hubKind) => {
  for (const [workerInternetAccess, podInternetAccess] of [[true, true], [false, true], [true, false], [false, false]]) {
    const model = emptyLzModel();
    model.environments = model.environments.slice(0, 1);
    model.network = { ...model.network, hubKind, ...hubKindDefaults(hubKind) };
    const platform = newPlatform('oke_simple', []);
    platform.okeParams = { ...platform.okeParams!, workerInternetAccess, podInternetAccess };
    model.platforms = [platform];
    const out = await generateOutputs(model);
    const objects = collectObjects(JSON.parse(out.files['network.json']));
    for (const [role, enabled] of [['workers', workerInternetAccess], ['pods', podInternetAccess]] as const) {
      const table = objects.find((entry) => entry.display_name === `rt-fra-lz-prod-oke-${role}`)!;
      const routes = Object.values(table.route_rules as Record<string, Record<string, unknown>>);
      expect(routes.some((route) => route.destination === '0.0.0.0/0')).toBe(enabled);
      expect(routes.some((route) => route.destination_type === 'SERVICE_CIDR_BLOCK')).toBe(true);
      if (!enabled) expect(routes.filter((route) => route.destination_type === 'CIDR_BLOCK')).toEqual([]);
      const nsg = objects.find((entry) => entry.display_name === `nsg-fra-lz-prod-oke-${role}`)!;
      const egress = Object.values(nsg.egress_rules as Record<string, Record<string, unknown>>);
      expect(egress.some((rule) => rule.dst === '0.0.0.0/0' && rule.protocol === 'ALL')).toBe(enabled);
      expect(egress.some((rule) => rule.dst_type === 'SERVICE_CIDR_BLOCK')).toBe(true);
    }
  }
}, 60_000);

it('attaches the additional peering NSG independently to workers and native pods', async () => {
  for (const [workerSpokeAccess, podSpokeAccess] of [[false, false], [true, false], [false, true], [true, true]]) {
    const model = emptyLzModel();
    model.environments = model.environments.slice(0, 1);
    const platform = newPlatform('oke_simple', []);
    platform.okeParams = { ...platform.okeParams!, createNodePools: true, workerInternetAccess: false, podInternetAccess: false, workerSpokeAccess, podSpokeAccess, peerVcnCidrs: ['10.0.64.0/21', '10.50.0.0/16'] };
    model.platforms = [platform];
    const out = await generateOutputs(model);
    const objects = collectObjects(JSON.parse(out.files['network.json']));
    const peering = objects.find((entry) => entry.display_name === 'nsg-fra-lz-prod-oke-peering');
    expect(!!peering).toBe(workerSpokeAccess || podSpokeAccess);
    const deployments = JSON.parse(out.files['oke.json']).oke_configuration;
    const workers = deployments[Object.keys(deployments)[0]].workers_configuration;
    const pool = workers.worker_pools[Object.keys(workers.worker_pools)[0]];
    expect(pool.nsg_ids.some((key: string) => key.includes('PEERING'))).toBe(workerSpokeAccess);
    expect(pool.pod_nsg_ids.some((key: string) => key.includes('PEERING'))).toBe(podSpokeAccess);
    expect(pool.nsg_ids).toContain('NSG-FRA-LZ-PROD-PLATFORM-OKE-WORKERS-KEY');
    expect(pool.pod_nsg_ids).toContain('NSG-FRA-LZ-PROD-PLATFORM-OKE-PODS-KEY');
    if (peering) {
      const ingress = Object.values(peering.ingress_rules as Record<string, Record<string, unknown>>);
      const egress = Object.values(peering.egress_rules as Record<string, Record<string, unknown>>);
      expect(ingress.map((rule) => rule.src)).toEqual(['10.0.64.0/21', '10.50.0.0/16']);
      expect(egress.map((rule) => rule.dst)).toEqual(ingress.map((rule) => rule.src));
      expect(egress.every((rule) => rule.dst !== '0.0.0.0/0' && rule.dst !== platform.vcnCidr && rule.protocol === 'ALL' && rule.stateless === true)).toBe(true);
    }
  }
}, 60_000);

it('ignores pod peering for Flannel and omits unused peering NSGs', async () => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, createNodePools: true, cniType: 'overlay', podsCidr: '10.244.0.0/16', podSpokeAccess: true };
  model.platforms = [platform];
  const out = await generateOutputs(model);
  expect(out.config).not.toContain('pod_spoke_access');
  expect(out.files['network.json']).not.toContain('peering');
}, 60_000);

it('does not create or attach a peering NSG when no peer CIDRs are selected', async () => {
  const model = emptyLzModel();
  model.environments = model.environments.slice(0, 1).map((env) => ({ ...env, projectNetworkEnabled: false }));
  model.projects = [];
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, createNodePools: true, workerSpokeAccess: true, podSpokeAccess: true, peerVcnCidrs: [] };
  model.platforms = [platform];
  const out = await generateOutputs(model);
  expect(out.files['network.json']).not.toContain('peering');
  const deployments = JSON.parse(out.files['oke.json']).oke_configuration;
  const workers = deployments[Object.keys(deployments)[0]].workers_configuration;
  const pool = workers.worker_pools[Object.keys(workers.worker_pools)[0]];
  expect(pool.nsg_ids).toHaveLength(1);
  expect(pool.pod_nsg_ids).toHaveLength(1);
}, 60_000);

it.each(['0.0.0.0/0', '10.50.1.0/16', '10.0.80.0/20'])('rejects unsafe or malformed explicit peer CIDR %s', async (cidr) => {
  const model = emptyLzModel();
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, workerSpokeAccess: true, peerVcnCidrs: [cidr] };
  model.platforms = [platform];
  await expect(generateOutputs(model)).rejects.toThrow(/[Pp]eer|canonical/);
}, 60_000);

it.each(['hub_a', 'hub_b', 'hub_c', 'hub_e'] as const)('limits worker and pod DRG routes to their configured peers and public LB in %s', async (hubKind) => {
  const model = emptyLzModel();
  model.network = { hubKind, ...hubKindDefaults(hubKind) };
  model.environments = model.environments.slice(0, 1);
  const platform = newPlatform('oke_simple', []);
  platform.okeParams = { ...platform.okeParams!, workerInternetAccess: false, podInternetAccess: false,
    workerSpokeAccess: true, podSpokeAccess: false, peerVcnCidrs: ['10.90.0.0/24', '10.91.0.0/24'] };
  model.platforms = [platform];
  for (const publicLoadBalancer of [false, true]) {
    platform.okeParams.publicLoadBalancer = publicLoadBalancer;
    const out = await generateOutputs(model);
    const objects = collectObjects(JSON.parse(out.files['network.json']));
    const lbCidr = model.network.subnets.find((sn) => sn.name === 'lb')!.cidr;
    const getRules = (role: string) => Object.values(objects.find((entry) => entry.display_name === `rt-fra-lz-prod-oke-${role}`)!.route_rules as Record<string, Record<string, unknown>>);
    for (const role of ['workers', 'pods']) {
      const rules = getRules(role);
      const expected = [...(role === 'workers' ? platform.okeParams.peerVcnCidrs! : []), ...(publicLoadBalancer ? [lbCidr] : [])];
      expect(rules.filter((r) => r.destination_type === 'CIDR_BLOCK').map((r) => r.destination).sort()).toEqual(expected.sort());
      expect(rules.filter((r) => r.destination_type === 'SERVICE_CIDR_BLOCK')).toHaveLength(1);
    }
    // Administrative return routing is owned by the control-plane table.
    expect(getRules('cp').some((r) => r.destination === '0.0.0.0/0' || r.destination === model.network.hubVcnCidr)).toBe(true);
  }
}, 60_000);
