import type { LzModel } from '../model/types';
import type { GeneratedResourceInventory, ResourceKind } from '../services/generatedResources';
import { DEFAULT_DOMAIN_GROUP_ID } from '../diagram/identityDomains';
import { generatorNames } from '../services/generatorNaming';

const firstStep: Record<ResourceKind, number> = {
  identitydomain: 2,
  bastion: 3, vault: 3, scanning: 3, securityrecipes: 3,
  budgets: 7, requiredtags: 7,
  notifications: 8, flowlogs: 8, events: 8, alarms: 8,
};

/** Project a Factory snapshot onto the actual wizard tab, independently of routing layers. */
export function resourceInventoryForStep(model: LzModel, inventory: GeneratedResourceInventory, step: number): GeneratedResourceInventory {
  if (step >= 8) return inventory;
  const compartments = new Map(inventory.compartments.map((entry) => [entry.key, entry]));
  const environments = new Map(model.environments.map((env, index) => {
    const name = env.name.trim() || `env${index + 1}`;
    return [generatorNames.environmentCompartment(name), name] as const;
  }));

  function ownerIsVisible(key: string) {
    if (step >= 6) return true;
    const path: string[] = [];
    for (let owner = compartments.get(key); owner && owner.name !== generatorNames.landingZone; owner = compartments.get(owner.parentKey ?? '')) {
      path.unshift(owner.name);
    }
    const [branch, child, descendant, projectChild] = path;
    if (branch === generatorNames.platformCompartment && child) return false;
    const env = environments.get(branch);
    if (!env) return true;
    if (!descendant) return true;
    if (child === generatorNames.environmentChildCompartment(env, 'platform')) return false;
    // Platform extensions create database compartments beneath individual projects.
    if (child === generatorNames.environmentChildCompartment(env, 'projects')) return step >= 5 && !projectChild;
    if (child === generatorNames.environmentChildCompartment(env, 'network')) return step >= 5;
    return step >= 2;
  }

  return { ...inventory, groups: inventory.groups.filter((group) => (group.id === DEFAULT_DOMAIN_GROUP_ID || step >= firstStep[group.kind]) && ownerIsVisible(group.compartmentKey)) };
}
