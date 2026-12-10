import { WIZARD_STEP } from './wizardSteps';
import type { LzModel } from '../model/types';
import type { GeneratedResourceInventory, ResourceKind } from '../services/generatedResources';
import { generatorNames } from '../services/generatorNaming';

const firstStep: Record<ResourceKind, number> = {
  identitydomain: WIZARD_STEP.iam,
  iampolicies: WIZARD_STEP.iam,
  bastion: WIZARD_STEP.network,
  cloudguard: WIZARD_STEP.security,
  vault: WIZARD_STEP.security,
  vaultkeys: WIZARD_STEP.security,
  scanning: WIZARD_STEP.security,
  securityrecipes: WIZARD_STEP.security,
  budgets: WIZARD_STEP.governance,
  requiredtags: WIZARD_STEP.governance,
  notifications: WIZARD_STEP.observability,
  flowlogs: WIZARD_STEP.observability,
  events: WIZARD_STEP.observability,
  alarms: WIZARD_STEP.observability,
  auditbucket: WIZARD_STEP.observability,
  auditconnector: WIZARD_STEP.observability,
};

export function showsIdentityDomainLayer(step: number) {
  return step === WIZARD_STEP.iam || step === WIZARD_STEP.review;
}

export function showsSecurityLayer(step: number) {
  return step === WIZARD_STEP.security || step === WIZARD_STEP.observability || step === WIZARD_STEP.review;
}

/** Project a Factory snapshot onto the actual wizard tab, independently of routing layers. */
export function resourceInventoryForStep(model: LzModel, inventory: GeneratedResourceInventory, step: number): GeneratedResourceInventory {
  if (step >= WIZARD_STEP.review) return inventory;
  const compartments = new Map(inventory.compartments.map((entry) => [entry.key, entry]));
  const environments = new Map(model.environments.map((env, index) => {
    const name = env.name.trim() || `env${index + 1}`;
    return [generatorNames.environmentCompartment(name), name] as const;
  }));

  function ownerIsVisible(key: string) {
    if (step >= WIZARD_STEP.platforms) return true;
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
    if (child === generatorNames.environmentChildCompartment(env, 'projects')) return step >= WIZARD_STEP.projects && !projectChild;
    if (child === generatorNames.environmentChildCompartment(env, 'network')) return step >= WIZARD_STEP.projects;
    return step >= WIZARD_STEP.security;
  }

  const includeDomains = showsIdentityDomainLayer(step);
  const groups = inventory.groups.filter((group) => {
    if (group.kind === 'identitydomain' && !includeDomains) return false;
    if (firstStep[group.kind] === WIZARD_STEP.security && !showsSecurityLayer(step)) return false;
    if (group.kind === 'bastion' && (step === WIZARD_STEP.governance || step === WIZARD_STEP.observability)) return false;
    return step >= firstStep[group.kind] && ownerIsVisible(group.compartmentKey);
  });
  if (step === WIZARD_STEP.observability && inventory.auditArchive) groups.push(...inventory.auditArchive);
  return { ...inventory, groups };
}
