import type { LzModel, Subnet } from '../model/types';
import { parseCidr } from '../services/cidr';
import { platformInEnv } from '../services/platforms';

/** Text edits commit the diagram on blur/Enter; discrete controls remain immediate. */
export function isDiagramTextControl(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  const element = target as HTMLInputElement | HTMLTextAreaElement | null;
  // Value editors commit their local draft explicitly and handle Enter themselves.
  if (element?.dataset?.governanceValueEntry !== undefined) return false;
  return element?.tagName === 'TEXTAREA' || (element?.tagName === 'INPUT'
    && !['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'hidden'].includes(element.type));
}

/** Identify the active CIDR fields that need attention before the preview can run. */
export function incompleteNetworkFields(model: LzModel): string[] {
  const issues: string[] = [];
  function check(value: string, field: string) {
    if (!parseCidr(value)) issues.push(field);
  }
  function checkNetwork(scope: string, vcn: string | undefined, subnets: Subnet[] = []) {
    if (vcn !== undefined) check(vcn, `${scope} · VCN CIDR`);
    subnets.forEach((subnet, index) => check(subnet.cidr, `${scope} · Subnet ${subnet.name || index + 1} CIDR`));
  }

  checkNetwork('Hub Network · Hub', model.network.hubVcnCidr, model.network.subnets);
  model.environments.forEach((env, index) => {
    if (env.projectNetworkEnabled !== false) {
      checkNetwork(`Projects · ${env.name || `Environment ${index + 1}`}`, env.network.vcnCidr, env.network.subnets);
    }
  });
  model.sharedPlatforms.forEach((platform, index) => {
    checkNetwork(`Platforms · Shared platform ${platform.key || index + 1}`, platform.vcnCidr, platform.subnets);
  });
  model.platforms.forEach((platform, index) => {
    const placements = model.environments.filter((env) => platformInEnv(platform, env.id));
    if (!placements.length) return;
    const scope = `Platforms · ${platform.key || `Platform ${index + 1}`}${placements.length === 1 ? ` (${placements[0].name})` : ''}`;
    const oke = platform.okeParams;
    checkNetwork(scope, platform.vcnCidr, oke?.clusterSize ? [] : platform.subnets);
    for (const [id, override] of Object.entries(platform.overrides ?? {})) {
      const env = placements.find((item) => item.id === id);
      if (env) checkNetwork(`${scope} · ${env.name} override`, override.vcnCidr, oke?.clusterSize ? [] : override.subnets);
    }
    if (!oke) return;
    check(oke.servicesCidr, `${scope} · Service CIDR`);
    if (!oke.apiAllowedCidrs.length) issues.push(`${scope} · API Server allowed CIDRs (add a CIDR block)`);
    oke.apiAllowedCidrs.forEach((value, row) => check(value, `${scope} · API Server allowed CIDR ${row + 1}`));
    oke.peerVcnCidrs?.forEach((value, row) => check(value, `${scope} · Peer VCN CIDR ${row + 1}`));
    if (oke.cniType === 'overlay' && oke.podsCidr !== undefined) check(oke.podsCidr, `${scope} · Pod CIDR`);
  });
  model.remotePeeringConnections?.forEach((connection, index) => {
    connection.remoteCidrs.forEach((value, row) => check(value,
      `Hub Network · Remote peering ${connection.name || index + 1} · Remote CIDR ${row + 1}`));
  });
  return issues;
}
