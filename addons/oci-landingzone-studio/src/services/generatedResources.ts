export type ResourceKind = 'iampolicies' | 'vaultkeys' | 'auditbucket' | 'auditconnector' | 'bastion' | 'cloudguard' | 'alarms' | 'events' | 'vault' | 'scanning' | 'notifications' | 'flowlogs' | 'securityrecipes' | 'identitydomain' | 'budgets' | 'requiredtags';

export const GENERATED_RESOURCE_COLLECTIONS = [
  { kind: 'auditbucket', configuration: 'service_connectors_configuration', collection: 'buckets' },
  { kind: 'auditconnector', configuration: 'service_connectors_configuration', collection: 'service_connectors' },
  { kind: 'bastion', configuration: 'bastions_configuration', collection: 'bastions' },
  { kind: 'cloudguard', configuration: 'cloud_guard_configuration', collection: 'targets' },
  { kind: 'budgets', configuration: 'budgets_configuration', collection: 'budgets' },
  { kind: 'requiredtags', configuration: 'tags_configuration', collection: 'namespaces' },
  { kind: 'identitydomain', configuration: 'identity_domains_configuration', collection: 'identity_domains' },
  { kind: 'identitydomain', configuration: 'identity_domain_groups_configuration', collection: 'groups' },
  { kind: 'events', configuration: 'events_configuration', collection: 'event_rules' },
  { kind: 'events', configuration: 'home_region_events_configuration', collection: 'event_rules' },
  { kind: 'alarms', configuration: 'alarms_configuration', collection: 'alarms' },
  { kind: 'iampolicies', configuration: 'policies_configuration', collection: 'supplied_policies' },
  { kind: 'vaultkeys', configuration: 'vaults_configuration', collection: 'keys' },
  { kind: 'vault', configuration: 'vaults_configuration', collection: 'vaults' },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'host_recipes' },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'container_recipes' },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'host_targets' },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'container_targets' },
  { kind: 'notifications', configuration: 'notifications_configuration', collection: 'topics' },
  { kind: 'securityrecipes', configuration: 'security_zones_configuration', collection: 'recipes' },
  { kind: 'flowlogs', configuration: 'logging_configuration', collection: 'log_groups' },
] as const satisfies readonly { kind: ResourceKind; configuration: string; collection: string }[];

export interface GeneratedResourceInventory {
  deploymentDetails?: GeneratedResourceInventory['groups'];
  auditArchive?: GeneratedResourceInventory['groups'];
  iamPolicies?: { key: string; name: string }[];
  compartments: { key: string; name: string; parentKey?: string }[];
  groups: { id: string; kind: ResourceKind; compartmentKey: string; items: { key: string; name: string; subnetKey?: string; kmsKey?: string; homeRegion?: boolean; scope?: { platform: string; environment: string; project: string } }[] }[];
}

type Obj = Record<string, unknown>;
const object = (value: unknown): Obj => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {};
const text = (value: unknown): string => typeof value === 'string' ? value : '';
const scopeOf = (resource: Obj) => {
  const tags = object(resource.defined_tags);
  const prefix = 'tagns-lz-cost-governance.tag-lz-';
  return text(tags[prefix + 'platform']) ? { scope: { platform: text(tags[prefix + 'platform']), environment: text(tags[prefix + 'environment']), project: text(tags[prefix + 'project']) } } : {};
};


/** Extract deployed resource names and owning compartments, without deriving naming conventions. */
export function extractGeneratedResources(artifacts: Record<string, unknown>, compartmentsConfiguration: unknown): GeneratedResourceInventory {
  const compartmentConfig = object(compartmentsConfiguration);
  if (!compartmentConfig.compartments || typeof compartmentConfig.compartments !== 'object' || Array.isArray(compartmentConfig.compartments)) {
    throw new Error('The generated compartment inventory is unavailable.');
  }
  // TENANCY-ROOT is the module's reserved parent reference, already represented by the diagram.
  const compartments: GeneratedResourceInventory['compartments'] = [{ key: 'TENANCY-ROOT', name: 'OCI Tenancy' }];
  const addCompartments = (entries: unknown, parentKey: string) => {
    for (const [key, value] of Object.entries(object(entries))) {
      const compartment = object(value);
      const name = text(compartment.name);
      if (!name) throw new Error(`Generated compartment ${key} has no name.`);
      compartments.push({ key, name, parentKey: text(compartment.parent_id) || parentKey });
      addCompartments(compartment.children, key);
    }
  };
  addCompartments(compartmentConfig.compartments, text(compartmentConfig.default_parent_id) || 'TENANCY-ROOT');

  const groups = new Map<string, GeneratedResourceInventory['groups'][number]>();
  const outputs = Object.entries(artifacts).filter(([filename]) => !filename.endsWith('_pre.json')).map(([, artifact]) => object(artifact));
  const iamPolicies = new Map<string, string>();
  // Resolve domain definitions first: extension artifacts can contribute groups separately.
  for (const output of outputs) {
    for (const [key, policy] of Object.entries(object(object(output.policies_configuration).supplied_policies))) {
      const name = text(object(policy).name);
      if (!name) throw new Error(`Generated IAM policy ${key} has no name.`);
      if (iamPolicies.has(key) && iamPolicies.get(key) !== name) throw new Error(`Generated IAM policy ${key} has conflicting names.`);
      iamPolicies.set(key, name);
    }
    const config = object(output.identity_domains_configuration);
    for (const [key, value] of Object.entries(object(config.identity_domains))) {
      const domain = object(value);
      const name = text(domain.display_name) || text(domain.name);
      if (!name) throw new Error(`Generated identity domain ${key} has no name.`);
      const compartmentKey = text(domain.compartment_id) || text(config.default_compartment_id) || 'TENANCY-ROOT';
      const id = `identitydomain:${key}`;
      const previous = groups.get(id);
      if (previous && (previous.items[0].name !== name || previous.compartmentKey !== compartmentKey)) throw new Error(`Generated identity domain ${key} has conflicting definitions.`);
      if (!previous) groups.set(id, { id, kind: 'identitydomain', compartmentKey, items: [{ key, name, ...scopeOf(domain) }] });
    }
  }
  for (const output of outputs) {
    const config = object(output.identity_domain_groups_configuration);
    for (const [key, value] of Object.entries(object(config.groups))) {
      const resource = object(value);
      const domainKey = text(resource.identity_domain_id) || text(config.default_identity_domain_id);
      const domain = groups.get(`identitydomain:${domainKey}`);
      // Existing Home/Default domains are not deployment-created resources in this snapshot.
      if (!domain) continue;
      const name = text(resource.name) || text(resource.display_name);
      if (!name) throw new Error(`Generated identity domain group ${key} has no name.`);
      const previous = domain.items.slice(1).find((item) => item.key === key);
      if (previous && previous.name !== name) throw new Error(`Generated identity domain group ${key} has conflicting names.`);
      if (!previous) domain.items.push({ key, name, ...scopeOf(resource) });
    }
  }
  for (const output of outputs) {
    const config = object(output.tags_configuration);
    const compartmentKey = text(config.default_compartment_id) || 'TENANCY-ROOT';
    for (const [namespaceKey, raw] of Object.entries(object(config.namespaces))) {
      const namespace = object(raw);
      for (const [tagKey, value] of Object.entries(object(namespace.tags))) {
        const tag = object(value);
        if (!Object.values(object(tag.tag_defaults)).some((entry) => object(entry).is_user_required === true)) continue;
        const id = `requiredtags:${compartmentKey}`;
        const group = groups.get(id) ?? { id, kind: 'requiredtags' as const, compartmentKey, items: [] };
        const key = `${namespaceKey}.${tagKey}`;
        if (!group.items.some((item) => item.key === key)) group.items.push({ key, name: `${text(namespace.name)}.${text(tag.name)}`, ...scopeOf(tag) });
        groups.set(id, group);
      }
    }
  }
  const collect = (kind: ResourceKind, configuration: unknown, collection: string, keep?: Set<string>, homeRegion = false) => {
    const config = object(configuration);
    for (const [key, value] of Object.entries(object(config[collection]))) {
      if (keep && !keep.has(key)) continue;
      const resource = object(value);
      const name = text(resource.event_display_name) || text(resource.display_name) || text(resource.name);
      if (!name) continue;
      const vault = kind === 'vaultkeys' ? object(object(config.vaults)[text(resource.vault_key)]) : {};
      const compartmentKey = text(resource.compartment_id) || text(vault.compartment_id) || text(config.default_compartment_id)
        || (kind === 'budgets' || kind === 'iampolicies' ? 'TENANCY-ROOT' : '');
      if (!compartmentKey) throw new Error(`Generated resource ${key} has no owning compartment reference.`);
      const id = `${kind}:${compartmentKey}`;
      const deploymentOnly = kind === 'iampolicies' || kind === 'vaultkeys'
        || (kind === 'scanning' && (collection === 'host_targets' || collection === 'container_targets'));
      const groupKey = deploymentOnly ? `deployment:${id}` : id;
      let group = groups.get(groupKey);
      if (!group) { group = { id, kind, compartmentKey, items: [] }; groups.set(groupKey, group); }
      const existing = group.items.find((item) => item.key === key);
      if (existing && existing.name !== name) throw new Error(`Generated resource ${key} has conflicting names.`);
      if (!existing) group.items.push({ key, name, ...scopeOf(resource), ...(homeRegion ? { homeRegion: true } : {}),
        ...(kind === 'auditbucket' && text(resource.kms_key_id) ? { kmsKey: text(resource.kms_key_id) } : {}),
        ...(kind === 'bastion' && text(resource.subnet_id ?? config.default_subnet_id)
          ? { subnetKey: text(resource.subnet_id ?? config.default_subnet_id) } : {}),
      });
    }
  };
  for (const output of outputs) {
    for (const { kind, configuration, collection } of GENERATED_RESOURCE_COLLECTIONS) {
      if (kind === 'identitydomain' || kind === 'requiredtags') continue;
      const config = object(output[configuration]);
      const flowGroups = kind === 'flowlogs' ? new Set([
        ...Object.values(object(config.flow_logs)).map(object)
          .filter((flow) => ['vcn', 'subnet'].includes(text(flow.target_resource_type))),
        ...Object.values(object(config.service_logs)).map(object)
          .filter((log) => log.service === 'flowlogs' && ['vcn', 'subnet'].includes(text(log.category))),
      ].map((flow) => text(flow.log_group_id)).filter(Boolean)) : undefined;
      collect(kind, config, collection, flowGroups, configuration === 'home_region_events_configuration');
    }
  }
  const byKey = new Map<string, GeneratedResourceInventory['compartments'][number]>();
  for (const compartment of compartments) {
    if (byKey.has(compartment.key)) throw new Error(`Generated compartment ${compartment.key} is defined more than once.`);
    byKey.set(compartment.key, compartment);
  }
  for (const group of groups.values()) {
    const seen = new Set<string>();
    let key: string | undefined = group.compartmentKey;
    while (key) {
      if (seen.has(key)) throw new Error(`Generated compartment ancestry contains a cycle at ${key}.`);
      seen.add(key);
      const compartment = byKey.get(key);
      if (!compartment) throw new Error(`Generated compartment ${key} is unavailable for resource placement.`);
      key = compartment.parentKey;
    }
  }
  const policies = Array.from(iamPolicies, ([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  const sortedEntries = [...groups.entries()].sort((a, b) => a[1].id.localeCompare(b[1].id));
  const auditArchive: GeneratedResourceInventory['groups'] = [];
  const deploymentDetails: GeneratedResourceInventory['groups'] = [];
  const generalGroups: GeneratedResourceInventory['groups'] = [];
  for (const [groupKey, group] of sortedEntries) {
    const byName = (a: typeof group.items[number], b: typeof group.items[number]) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
    const sorted = { ...group, items: group.kind === 'identitydomain'
      ? [group.items[0], ...group.items.slice(1).sort(byName)] : group.items.sort(byName) };
    if (group.kind === 'auditbucket' || group.kind === 'auditconnector') auditArchive.push(sorted);
    else if (groupKey.startsWith('deployment:')) deploymentDetails.push(sorted);
    else generalGroups.push(sorted);
  }
  return { compartments, iamPolicies: policies, groups: generalGroups, auditArchive, deploymentDetails };
}
