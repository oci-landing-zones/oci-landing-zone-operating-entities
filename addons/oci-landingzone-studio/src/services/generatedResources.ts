export type ResourceKind = 'bastion' | 'cloudguard' | 'vaultkeys' | 'securityzones' | 'events' | 'vault' | 'scanning' | 'notifications' | 'flowlogs' | 'securityrecipes';

export const GENERATED_RESOURCE_COLLECTIONS = [
  { kind: 'bastion', configuration: 'bastions_configuration', collection: 'bastions' },
  { kind: 'events', configuration: 'events_configuration', collection: 'event_rules' },
  { kind: 'events', configuration: 'home_region_events_configuration', collection: 'event_rules' },
  { kind: 'cloudguard', configuration: 'cloud_guard_configuration', collection: 'targets', foundationOnly: true },
  { kind: 'vaultkeys', configuration: 'vaults_configuration', collection: 'keys', foundationOnly: true },
  { kind: 'securityzones', configuration: 'security_zones_configuration', collection: 'security_zones', foundationOnly: true },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'host_targets', foundationOnly: true },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'container_targets', foundationOnly: true },
  { kind: 'vault', configuration: 'vaults_configuration', collection: 'vaults' },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'host_recipes' },
  { kind: 'scanning', configuration: 'scanning_configuration', collection: 'container_recipes' },
  { kind: 'notifications', configuration: 'notifications_configuration', collection: 'topics' },
  { kind: 'securityrecipes', configuration: 'security_zones_configuration', collection: 'recipes' },
  { kind: 'flowlogs', configuration: 'logging_configuration', collection: 'log_groups' },
] as const satisfies readonly { kind: ResourceKind; configuration: string; collection: string; foundationOnly?: boolean }[];

export interface GeneratedResourceInventory {
  foundationDetails?: GeneratedResourceInventory['groups'];
  compartments: { key: string; name: string; parentKey?: string }[];
  groups: { id: string; kind: ResourceKind; compartmentKey: string; items: { key: string; name: string; subnetKey?: string }[] }[];
}

export function foundationResourceGroups(inventory: GeneratedResourceInventory): GeneratedResourceInventory['groups'] {
  const groups = new Map(inventory.groups.map((group) => [group.id, group]));
  for (const detail of inventory.foundationDetails ?? []) {
    const group = groups.get(detail.id);
    groups.set(detail.id, group ? { ...group, items: [...group.items, ...detail.items] } : detail);
  }
  return [...groups.values()];
}

type Obj = Record<string, unknown>;
const object = (value: unknown): Obj => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {};
const text = (value: unknown): string => typeof value === 'string' ? value : '';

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
  const foundationDetails = new Map<string, GeneratedResourceInventory['groups'][number]>();
  const collect = (kind: ResourceKind, configuration: unknown, collection: string, target: typeof groups, keep?: Set<string>) => {
    const config = object(configuration);
    for (const [key, value] of Object.entries(object(config[collection]))) {
      if (keep && !keep.has(key)) continue;
      const resource = object(value);
      const name = text(resource.event_display_name) || text(resource.display_name) || text(resource.name);
      if (!name) continue;
      const vault = kind === 'vaultkeys' ? object(object(config.vaults)[text(resource.vault_key)]) : {};
      const compartmentKey = text(resource.compartment_id) || text(vault.compartment_id) || text(config.default_compartment_id);
      if (!compartmentKey) throw new Error(`Generated resource ${key} has no owning compartment reference.`);
      const id = `${kind}:${compartmentKey}`;
      let group = target.get(id);
      if (!group) { group = { id, kind, compartmentKey, items: [] }; target.set(id, group); }
      const existing = group.items.find((item) => item.key === key);
      if (existing && existing.name !== name) throw new Error(`Generated resource ${key} has conflicting names.`);
      if (!existing) group.items.push({ key, name,
        ...(kind === 'bastion' && text(resource.subnet_id ?? config.default_subnet_id)
          ? { subnetKey: text(resource.subnet_id ?? config.default_subnet_id) } : {}),
      });
    }
  };
  for (const artifact of Object.values(artifacts)) {
    const output = object(artifact);
    for (const entry of GENERATED_RESOURCE_COLLECTIONS) {
      const { kind, configuration, collection } = entry;
      const config = object(output[configuration]);
      const flowGroups = kind === 'flowlogs' ? new Set([
        ...Object.values(object(config.flow_logs)).map(object)
          .filter((flow) => ['vcn', 'subnet'].includes(text(flow.target_resource_type))),
        ...Object.values(object(config.service_logs)).map(object)
          .filter((log) => log.service === 'flowlogs' && ['vcn', 'subnet'].includes(text(log.category))),
      ].map((flow) => text(flow.log_group_id)).filter(Boolean)) : undefined;
      collect(kind, config, collection, 'foundationOnly' in entry ? foundationDetails : groups, flowGroups);
    }
  }
  const byKey = new Map<string, GeneratedResourceInventory['compartments'][number]>();
  for (const compartment of compartments) {
    if (byKey.has(compartment.key)) throw new Error(`Generated compartment ${compartment.key} is defined more than once.`);
    byKey.set(compartment.key, compartment);
  }
  for (const group of [...groups.values(), ...foundationDetails.values()]) {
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
  const sorted = (entries: typeof groups) => [...entries.values()].sort((a, b) => a.id.localeCompare(b.id)).map((group) => ({
    ...group, items: group.items.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)),
  }));
  return { compartments, groups: sorted(groups), ...(foundationDetails.size > 0 && { foundationDetails: sorted(foundationDetails) }) };
}
