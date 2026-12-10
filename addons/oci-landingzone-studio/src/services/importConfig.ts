/** Reconstruct only configurations that Studio can edit without losing values. */
import { emptyLzModel } from '../model/defaults';
import type { ExadataNotifications, HubKind, LzModel, OkePlatformParams, PlatformConfig, Subnet } from '../model/types';
import { DEFAULT_IDENTITY_DOMAIN_NAME, identityDomainNameError } from './identityDomains';
import { buildConfig } from './lzConfig';
import { activeProjectNames, importCostGovernance } from './costGovernance';
import { exadataNotificationSource } from './exadata';
import { validateBastion } from './bastion';
import { findRegion, regionShortNameError } from './regions';

type ObjectValue = Record<string, unknown>;
export interface ImportedConfig { model: LzModel; warnings: string[]; requiresFinOpsChoice?: boolean }

export function resolveImportedFinOps(imported: ImportedConfig, choice: boolean | null): LzModel {
  if (imported.requiresFinOpsChoice && choice === null) throw new Error('Choose whether to keep FinOps tags before importing this design.');
  const model = structuredClone(imported.model);
  if (imported.requiresFinOpsChoice) model.foundation.costGovernance!.tagsEnabled = choice!;
  return model;
}

function invalid(path: string): never {
  throw new Error(`Cannot import ${path}: invalid or unsupported configuration. Use a config.jsonnet exported by Studio.`);
}
function object(value: unknown, path: string): ObjectValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(path);
  return value as ObjectValue;
}
function text(value: unknown, path: string): string {
  if (typeof value !== 'string') invalid(path);
  return value;
}
function importIdentityDomainName(config: ObjectValue): string | undefined {
  const path = 'identity_domains.common.display_name';
  let name: string | undefined;
  if (config.identity_domains !== undefined) {
    const domains = object(config.identity_domains, 'identity_domains');
    const common = domains.common === undefined ? {} : object(domains.common, 'identity_domains.common');
    for (const key of Object.keys(domains)) if (key !== 'common') invalid(`identity_domains.${key}`);
    for (const key of Object.keys(common)) if (key !== 'display_name') invalid(`identity_domains.common.${key}`);
    name = common.display_name === undefined ? DEFAULT_IDENTITY_DOMAIN_NAME : text(common.display_name, path);
    if (identityDomainNameError(name)) invalid(path);
  }

  if (config.identity_domain_name === undefined) return name;
  const legacy = text(config.identity_domain_name, 'identity_domain_name');
  if (identityDomainNameError(legacy)) invalid('identity_domain_name');
  if (name !== undefined && name !== legacy) {
    throw new Error(`Cannot import conflicting values for ${path} and identity_domain_name. Choose one domain name.`);
  }
  return legacy;
}
function strings(value: unknown, path: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) invalid(path);
  return value;
}
function bool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') invalid(path);
  return value;
}
function number(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) invalid(path);
  return value;
}
function choice<T extends string>(value: unknown, choices: readonly T[], path: string): T {
  if (!choices.includes(value as T)) invalid(path);
  return value as T;
}
function subnets(value: unknown, path: string): Subnet[] {
  return Object.entries(object(value, path)).map(([name, cidr]) => ({ name, cidr: text(cidr, `${path}.${name}`) }));
}
function network(value: unknown, path: string) {
  const net = object(value, path);
  return { vcnCidr: text(net.vcn, `${path}.vcn`), subnets: net.subnets === undefined ? [] : subnets(net.subnets, `${path}.subnets`) };
}

function isExadata(entry: ObjectValue, key: string): boolean {
  const extension = entry.extension;
  return (key === 'exacc' || key === 'exacs') && extension !== null && typeof extension === 'object'
    && !Array.isArray(extension) && (extension as ObjectValue).type === key;
}

function okeParams(params: ObjectValue, path: string): OkePlatformParams {
  return {
    ...(params.worker_internet_access === undefined ? {} : { workerInternetAccess: bool(params.worker_internet_access, `${path}.worker_internet_access`) }),
    ...(params.pod_internet_access === undefined ? {} : { podInternetAccess: bool(params.pod_internet_access, `${path}.pod_internet_access`) }),
    ...(params.worker_spoke_access === undefined ? {} : { workerSpokeAccess: bool(params.worker_spoke_access, `${path}.worker_spoke_access`) }),
    ...(params.pod_spoke_access === undefined ? {} : { podSpokeAccess: bool(params.pod_spoke_access, `${path}.pod_spoke_access`) }),
    ...(params.peer_vcn_cidrs === undefined ? {} : { peerVcnCidrs: strings(params.peer_vcn_cidrs, `${path}.peer_vcn_cidrs`) }),
    kubernetesVersion: text(params.kubernetes_version, `${path}.kubernetes_version`),
    servicesCidr: text(params.services_cidr, `${path}.services_cidr`),
    apiAllowedCidrs: strings(params.api_endpoint_allowed_cidrs, `${path}.api_endpoint_allowed_cidrs`),
    ...(params.create_node_pools === undefined ? {} : { createNodePools: bool(params.create_node_pools, `${path}.create_node_pools`) }),
    workerImage: params.create_node_pools === false || params.worker_image === undefined || params.worker_image === '9' ? '9\\.[0-9]+' : params.worker_image === '8' ? '8\\.[0-9]+' : text(params.worker_image, `${path}.worker_image`),
    workerBootVolumeSize: number(params.create_node_pools === false ? 60 : params.worker_boot_volume_size, `${path}.worker_boot_volume_size`),
    cniType: choice(params.cni_type, ['native', 'overlay'], `${path}.cni_type`),
    createFss: bool(params.create_fss, `${path}.create_fss`),
    publicLoadBalancer: bool(params.public_load_balancer, `${path}.public_load_balancer`),
    ...(params.cluster_size === undefined ? {} : { clusterSize: choice(params.cluster_size, ['small', 'medium', 'large'] as const, `${path}.cluster_size`) }),
    ...(params.pods_cidr === undefined ? {} : { podsCidr: text(params.pods_cidr, `${path}.pods_cidr`) }),
  };
}
function platform(value: ObjectValue, key: string, path: string, id: string): Omit<PlatformConfig, 'environments'> {
  const ext = value.extension === undefined ? undefined : object(value.extension, `${path}.extension`);
  const type = ext ? choice(ext.type, ['oke_simple'] as const, `${path}.extension.type`) : 'custom';
  const net = network(value.network, `${path}.network`);
  const params = ext ? object(ext.params, `${path}.extension.params`) : {};
  return {
    id, key, type, ...net,
    ...(type === 'oke_simple' ? { okeParams: okeParams(params, `${path}.extension.params`), subnets: net.subnets.map((sn) => ({ ...sn, locked: ['int-lb', 'control-plane', 'workers', 'pods', 'fss'].includes(sn.name) })) } : {}),
  };
}

/** Return the first unrepresentable path; keys and set-like selectors may reorder. */
function difference(left: unknown, right: unknown, path = 'config'): string | undefined {
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return path;
    const setLike = path === 'config.security_targets' || path.includes('.project_db_compartments');
    const a = setLike ? [...left].sort() : left;
    const b = setLike ? [...right].sort() : right;
    for (let i = 0; i < a.length; i += 1) {
      const diff = difference(a[i], b[i], `${path}[${i}]`);
      if (diff) return diff;
    }
    return undefined;
  }
  if (left && right && typeof left === 'object' && typeof right === 'object' && !Array.isArray(left) && !Array.isArray(right)) {
    const a = left as ObjectValue;
    const b = right as ObjectValue;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) return `${path}.${key}`;
      const diff = difference(a[key], b[key], `${path}.${key}`);
      if (diff) return diff;
    }
    return undefined;
  }
  return left === right ? undefined : path;
}

function restoreExadata(model: LzModel, type: 'exacc' | 'exacs', shared: ObjectValue, envs: ObjectValue, warnings: string[]) {
  const candidate = shared[type] === undefined ? undefined : object(shared[type], `shared_platforms.${type}`);
  const sharedEntry = candidate && isExadata(candidate, type) ? candidate : undefined;
  const entries = model.environments.flatMap((env) => {
    const platforms = object(object(envs[env.name], `environments.${env.name}`).platforms ?? {}, `environments.${env.name}.platforms`);
    if (platforms[type] === undefined) return [];
    const entry = object(platforms[type], `environments.${env.name}.platforms.${type}`);
    return isExadata(entry, type) ? [{ env, entry }] : [];
  });
  if (!sharedEntry && !entries.length) return;
  const design = model.exadata[type];
  design.enabled = true;
  const components = sharedEntry?.publication_components === undefined ? undefined : object(sharedEntry.publication_components, `shared_platforms.${type}.publication_components`);
  const sharedDatabase = !!sharedEntry && components?.database !== false;
  design.database = sharedDatabase ? 'shared' : 'per_environment';
  if (type === 'exacc') model.exadata.exacc.shared = !!sharedEntry;
  else {
    model.exadata.exacs.infrastructure = sharedEntry ? 'shared' : 'per_environment';
    if (sharedDatabase) model.exadata.exacs.sharedVcnCidr = network(sharedEntry!.network, `shared_platforms.${type}.network`).vcnCidr;
  }
  design.environments = entries.map(({ env }) => env.id);
  if (type === 'exacs') for (const { env, entry } of entries) {
    model.exadata.exacs.environmentVcnCidrs[env.id] = network(entry.network, `environments.${env.name}.platforms.${type}.network`).vcnCidr;
  }
  const paramsOf = (entry: ObjectValue, path: string) => {
    const ext = object(entry.extension, `${path}.extension`);
    if (ext.type !== type) invalid(`${path}.extension.type`);
    return object(ext.params, `${path}.extension.params`);
  };
  const params = sharedEntry ? paramsOf(sharedEntry, `shared_platforms.${type}`) : paramsOf(entries[0].entry, `environments.${entries[0].env.name}.platforms.${type}`);
  const emails = object(params.notification_emails, `${type}.notification_emails`);
  const recipients = (value: unknown, path: string) => strings(value, path).join(', ');
  const mappedEmails = (value: unknown, path: string) => Object.fromEntries(Object.entries(object(value, path)).map(([name, values]) => {
    const env = model.environments.find((item) => item.name === name);
    if (!env) invalid(`${path}.${name}`);
    return [env.id, recipients(values, `${path}.${name}`)];
  }));
  const notifications: ExadataNotifications = {
    useSingleRecipient: Object.keys(emails).every((key) => key === 'default' || key === 'split_environment_topics'),
    default: recipients(emails.default, `${type}.notification_emails.default`),
    ...(emails.db_workloads === undefined ? {} : { dbWorkloads: recipients(emails.db_workloads, `${type}.notification_emails.db_workloads`) }),
    ...(emails.infra_workloads === undefined ? {} : { infraWorkloads: recipients(emails.infra_workloads, `${type}.notification_emails.infra_workloads`) }),
    ...(emails.projects === undefined ? {} : { projects: recipients(emails.projects, `${type}.notification_emails.projects`) }),
    ...(emails.projects_by_environment === undefined ? {} : { projectEmails: mappedEmails(emails.projects_by_environment, `${type}.notification_emails.projects_by_environment`) }),
    ...(emails.environment_infra === undefined ? {} : { environmentInfraEmails: mappedEmails(emails.environment_infra, `${type}.notification_emails.environment_infra`) }),
    ...(emails.environment_db === undefined ? {} : { environmentDbEmails: mappedEmails(emails.environment_db, `${type}.notification_emails.environment_db`) }),
  };
  // Split-topic mode can emit only a fallback default when no recipients were entered.
  if (!notifications.useSingleRecipient) {
    notifications.default = '';
    notifications.fallbackDefault = { recipients: strings(emails.default, `${type}.notification_emails.default`), source: exadataNotificationSource(notifications) };
  }
  design.notifications = notifications;
  const tiers = (envId: string, names: unknown, path: string) => {
    design.projectDb[envId] = strings(names, path).map((name) => {
      const project = model.projects.find((p) => p.name === name && (p.environments === 'all' || p.environments.includes(envId)));
      if (!project) invalid(`${path}.${name}`);
      return project.id;
    });
  };
  if (sharedDatabase && params.project_db_compartments !== undefined) {
    for (const [name, names] of Object.entries(object(params.project_db_compartments, `${type}.project_db_compartments`))) {
      const env = model.environments.find((item) => item.name === name);
      if (!env) invalid(`${type}.project_db_compartments.${name}`);
      tiers(env.id, names, `${type}.project_db_compartments.${name}`);
    }
  }
  for (const { env, entry } of entries) {
    const envParams = paramsOf(entry, `environments.${env.name}.platforms.${type}`);
    if (envParams.project_db_compartments !== undefined) tiers(env.id, envParams.project_db_compartments, `${type}.project_db_compartments.${env.name}`);
  }
  // Service toggles are absent from exported configs. Preserve known Autonomous
  // tiers, and require a choice when neither database service can be inferred.
  design.service = Object.values(design.projectDb).some((ids) => ids.length) ? 'autonomous' : 'none';
  warnings.push(`${type.toUpperCase()}: config.jsonnet does not record the VMC/AVMC service selection. Review the database services in Platforms before generating a new package${design.service === 'autonomous' ? '; AVMC is selected because Autonomous project tiers are present' : ''}.`);
}

export function importConfig(value: unknown): ImportedConfig {
  const config = object(value, 'config');
  const model = emptyLzModel();
  const domainName = importIdentityDomainName(config);
  const securityFlags = ['enable_cloud_guard', 'enable_landing_zone_security_zone', 'enable_vulnerability_scanning'] as const;
  for (const flag of securityFlags) if (config[flag] !== undefined && typeof config[flag] !== 'boolean') invalid(flag);
  const cisLevel = number(config.cis_level ?? 2, 'cis_level');
  if (cisLevel !== 1 && cisLevel !== 2) invalid('cis_level');
  model.foundation = {
    ...model.foundation,
    ...(domainName === undefined ? {} : { identityDomainName: domainName }),
    cloudGuardEnabled: config.enable_cloud_guard !== false,
    landingZoneSecurityZone: config.enable_landing_zone_security_zone !== false,
    vulnerabilityScanningEnabled: config.enable_vulnerability_scanning !== false,
    realm: text(config.realm, 'realm'), region: text(config.region, 'region'),
    regionShortName: text(config.region_short_name, 'region_short_name'), cisLevel,
    tenancyHomeRegion: config.tenancy_home_region === undefined ? undefined : text(config.tenancy_home_region, 'tenancy_home_region'),
  };
  if (config.stack_scope !== undefined) model.foundation.stackScope = choice(config.stack_scope, ['complete', 'regional'] as const, 'stack_scope');
  if (config.dr_region !== undefined) model.foundation.drRegion = text(config.dr_region, 'dr_region');
  if (model.foundation.stackScope === 'regional' && config.primary_region !== undefined) {
    const primary = text(config.primary_region, 'primary_region');
    const shortName = text(config.primary_region_short_name, 'primary_region_short_name');
    if (regionShortNameError(shortName)) invalid('primary_region_short_name');
    model.foundation.homeRegion = primary;
    if (shortName !== findRegion(model.foundation.realm, primary)?.shortName) model.foundation.homeRegionShortName = shortName;
  }
  const bastion = config.bastion == null ? undefined : object(config.bastion, 'bastion');
  if (bastion) {
    model.bastion = { enabled: true,
      clientCidrs: strings(bastion.client_cidr_block_allow_list, 'bastion.client_cidr_block_allow_list').join('\n'),
      maxSessionTtlInSeconds: number(bastion.max_session_ttl_in_seconds ?? 3600, 'bastion.max_session_ttl_in_seconds'),
    };
  }
  if (config.remote_peering_connections !== undefined) model.remotePeeringConnections = Object.entries(object(config.remote_peering_connections, 'remote_peering_connections')).map(([name, value], index) => {
    const path = `remote_peering_connections.${name}`;
    const connection = object(value, path);
    return {
      id: `rpc-${index + 1}`, name, role: connection.peer_id === undefined ? 'acceptor' as const : 'requester' as const,
      remoteCidrs: strings(connection.remote_cidrs, `${path}.remote_cidrs`),
      peerRegionName: text(connection.peer_region_name ?? config.region, `${path}.peer_region_name`),
      ...(connection.peer_id === undefined ? {} : { peerId: text(connection.peer_id, `${path}.peer_id`) }),
      ...(connection.peer_tenancy_ocid === undefined ? {} : { peerTenancyOcid: text(connection.peer_tenancy_ocid, `${path}.peer_tenancy_ocid`) }),
      ...(connection.requestor_group_ocid === undefined ? {} : { requestorGroupOcid: text(connection.requestor_group_ocid, `${path}.requestor_group_ocid`) }),
    };
  });
  if (config.notification_emails !== undefined) {
    const emails = object(config.notification_emails, 'notification_emails');
    const recipients = (topic: string) => emails[topic] === undefined ? '' : strings(emails[topic], `notification_emails.${topic}`).join(', ');
    model.foundation.notifications = {
      useSingleRecipient: Object.hasOwn(emails, 'default'), default: recipients('default'),
      cloudguard: recipients('cloudguard'), iam: recipients('iam'), network: recipients('network'), security: recipients('security'),
    };
  }
  const hub = object(config.hub, 'hub');
  const hubKind = choice<HubKind>(hub.kind, ['hub_a', 'hub_b', 'hub_c', 'hub_e'], 'hub.kind');
  const hubNetwork = network(hub.network, 'hub.network');
  model.network = { hubKind, hubVcnCidr: hubNetwork.vcnCidr, subnets: hubNetwork.subnets };
  if (validateBastion(model).length) invalid('bastion');
  const envs = object(config.environments === undefined ? {} : config.environments, 'environments');
  const securityTargets = strings(config.security_targets ?? [], 'security_targets');
  model.environments = Object.entries(envs).map(([name, value], index) => {
    const env = object(value, `environments.${name}`);
    const projectNetwork = env.project_network === undefined ? undefined : object(env.project_network, `environments.${name}.project_network`);
    return { id: `environment-${index + 1}`, name, securityZone: securityTargets.includes(name),
      ...(projectNetwork ? {} : { projectNetworkEnabled: false }),
      network: projectNetwork ? network(projectNetwork.network, `environments.${name}.project_network.network`) : { vcnCidr: '', subnets: [] } };
  });
  model.projects = [];
  model.platforms = [];
  model.sharedPlatforms = [];
  for (const env of model.environments) {
    const entry = object(envs[env.name], `environments.${env.name}`);
    for (const name of Object.keys(object(entry.projects ?? {}, `environments.${env.name}.projects`))) {
      let project = model.projects.find((p) => p.name === name);
      if (!project) {
        project = { id: `project-${model.projects.length + 1}`, name, environments: [] };
        model.projects.push(project);
      }
      (project.environments as string[]).push(env.id);
    }
    for (const [key, value] of Object.entries(object(entry.platforms ?? {}, `environments.${env.name}.platforms`))) {
      const path = `environments.${env.name}.platforms.${key}`;
      const data = object(value, path);
      if (isExadata(data, key)) continue;
      const restored = platform(data, key, path, `platform-${model.platforms.length + 1}`);
      const existing = model.platforms.find((p) => p.key === key && p.type === restored.type
        && !difference(p.okeParams, restored.okeParams));
      if (existing) {
        (existing.environments as string[]).push(env.id);
        existing.overrides![env.id] = { vcnCidr: restored.vcnCidr, subnets: restored.subnets };
      } else model.platforms.push({ ...restored, environments: [env.id], overrides: { [env.id]: { vcnCidr: restored.vcnCidr, subnets: restored.subnets } } });
    }
  }
  const shared = object(config.shared_platforms ?? {}, 'shared_platforms');
  for (const [key, value] of Object.entries(shared)) {
    const path = `shared_platforms.${key}`;
    const data = object(value, path);
    if (isExadata(data, key)) continue;
    const restored = platform(data, key, path, `shared-${model.sharedPlatforms.length + 1}`);
    if (restored.type === 'oke_simple') invalid(`${path}.extension.type`);
    model.sharedPlatforms.push({ ...restored, type: restored.type });
  }
  const warnings: string[] = [];
  if (config.notification_emails === undefined) warnings.push('This export has no notification recipients. Enter them in Foundations → Observability → Notifications before generating a new package.');
  if (model.foundation.stackScope === 'regional' && !model.foundation.homeRegion) warnings.push('Choose the Primary region in Foundations and review its dependencies in Review before deploying this Secondary stack.');
  restoreExadata(model, 'exacc', shared, envs, warnings);
  restoreExadata(model, 'exacs', shared, envs, warnings);
  const costSettings = config.cost_governance === undefined ? { tags_enabled: false, budgets: {} } : object(config.cost_governance, 'cost_governance');
  model.foundation.costGovernance = importCostGovernance(costSettings, activeProjectNames(model), model);
  // Legacy Studio exports supplied switches or nested alert rules without an enable_tags flag.
  const legacyFinOps = ['require_tag_values', 'tag_resource_labels', 'owner_email', 'additional_budgets'].some((key) => Object.hasOwn(costSettings, key))
    || Object.values((costSettings.budgets ?? {}) as ObjectValue).some((entry) => entry && typeof entry === 'object' && Object.hasOwn(entry, 'alert_rule'));
  const requiresFinOpsChoice = costSettings.tags_enabled === undefined && costSettings.enable_tags === undefined && legacyFinOps;
  const expected: ObjectValue = { ...config, cis_level: config.cis_level ?? 2, environments: Object.fromEntries(Object.entries(envs).map(([name, value]) => {
    const env = object(value, `environments.${name}`);
    const platforms = Object.fromEntries(Object.entries(object(env.platforms ?? {}, `environments.${name}.platforms`)).map(([key, value]) => {
      const entry = object(value, `environments.${name}.platforms.${key}`);
      if (!entry.extension || object(entry.extension, 'extension').type !== 'oke_simple') return [key, entry];
      const extension = object(entry.extension, 'extension');
      const params = object(extension.params, 'extension.params');
      if (params.module_version !== undefined && params.module_version !== '0.3.0') invalid('extension.params.module_version');
      const currentParams = { ...params };
      delete currentParams.module_version;
      if (currentParams.worker_image === '8\\.[0-9]+') currentParams.worker_image = '8';
      if (currentParams.worker_image === '9\\.[0-9]+') currentParams.worker_image = '9';
      return [key, { ...entry, extension: { ...extension, params: currentParams } }];
    }));
    return [name, { ...env, projects: env.projects ?? {}, platforms }];
  })), security_targets: securityTargets, shared_platforms: config.shared_platforms ?? {} };
  delete expected.identity_domain_name;
  if (domainName !== undefined) expected.identity_domains = { common: { display_name: domainName } };
  for (const flag of securityFlags) if (config[flag] === true) delete expected[flag];
  if (model.foundation.stackScope === 'regional') {
    delete expected.enable_cloud_guard;
    delete expected.enable_landing_zone_security_zone;
    expected.security_targets = [];
  }
  if ((model.foundation.cloudGuardEnabled === false || model.foundation.stackScope === 'regional') && expected.notification_emails) {
    const emails = { ...object(expected.notification_emails, 'notification_emails') };
    delete emails.cloudguard;
    if (Object.keys(emails).length) expected.notification_emails = emails;
    else delete expected.notification_emails;
  }
  if (config.bastion === null) delete expected.bastion;
  if (bastion) expected.bastion = { ...bastion, max_session_ttl_in_seconds: bastion.max_session_ttl_in_seconds ?? 3600 };
  const canonical = buildConfig(model);
  const diff = difference({ ...expected, ...(canonical.cost_governance ? { cost_governance: canonical.cost_governance } : {}) }, canonical);
  if (diff) invalid(diff);
  return { model, warnings, ...(requiresFinOpsChoice ? { requiresFinOpsChoice: true } : {}) };
}
