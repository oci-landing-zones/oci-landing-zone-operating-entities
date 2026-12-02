import type { GeneratedResourceInventory } from '../services/generatedResources';

export const DEFAULT_DOMAIN_GROUP_ID = 'tenancy-default-domain';
export const DEFAULT_DOMAIN_NODE_ID = `resource-${DEFAULT_DOMAIN_GROUP_ID}`;

/** Add tenancy context to the diagram without changing either deployment's inventory. */
export function withTenancyDomains(inventory: GeneratedResourceInventory, home?: GeneratedResourceInventory): GeneratedResourceInventory {
  const tenancy = inventory?.compartments.find((entry) => !entry.parentKey && entry.name === 'OCI Tenancy');
  if (!tenancy) return inventory;

  const defaultDomain: GeneratedResourceInventory['groups'][number] = {
    id: DEFAULT_DOMAIN_GROUP_ID, kind: 'identitydomain', compartmentKey: tenancy.key,
    items: [{ key: 'Default', name: 'Default' }, { key: 'Administrators', name: 'Administrators' }],
  };
  const groups = [defaultDomain, ...inventory.groups];
  if (home) {
    const homeTenancy = home.compartments.find((entry) => !entry.parentKey && entry.name === 'OCI Tenancy');
    for (const domain of home.groups) {
      if (domain.kind !== 'identitydomain' || groups.some((group) => group.id === domain.id)) continue;
      const compartmentKey = domain.compartmentKey === homeTenancy?.key ? tenancy.key : domain.compartmentKey;
      if (inventory.compartments.some((entry) => entry.key === compartmentKey)) groups.push({ ...domain, compartmentKey });
    }
  }
  return { ...inventory, groups };
}
