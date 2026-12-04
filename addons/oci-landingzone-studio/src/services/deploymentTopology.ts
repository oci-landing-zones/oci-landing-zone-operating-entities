import type { FoundationConfig } from '../model/types';
import { findRegion } from './regions';

/** Older designs used the Primary deployment region as their tenancy Home. */
export function tenancyHomeRegionFor(foundation: FoundationConfig): string {
  return foundation.tenancyHomeRegion ?? (foundation.stackScope === 'regional' ? foundation.homeRegion : foundation.region) ?? '';
}

function deploymentRegions(foundation: FoundationConfig) {
  const regional = foundation.stackScope === 'regional';
  return {
    primary: regional ? foundation.homeRegion : foundation.region,
    secondary: regional ? foundation.region : foundation.drRegion,
    hasSecondary: regional || (foundation.deploymentMode
      ? foundation.deploymentMode === 'primary-secondary' : Boolean(foundation.drRegion)),
  };
}

export function foundationRegionErrors(foundation: FoundationConfig) {
  const home = tenancyHomeRegionFor(foundation);
  const { primary, secondary, hasSecondary } = deploymentRegions(foundation);
  return {
    tenancyHomeRegion: !home ? 'Select a tenancy home region.'
      : !findRegion(foundation.realm, home) ? 'Select a tenancy home region in this realm.' : null,
    primaryRegion: !primary ? 'Select a primary region.'
      : !findRegion(foundation.realm, primary) ? 'Select a primary region in this realm.' : null,
    secondaryRegion: !hasSecondary ? null : !secondary ? 'Select a secondary region.'
      : !findRegion(foundation.realm, secondary) || secondary === primary
        ? 'Select a secondary region in this realm, different from the Primary region.' : null,
  };
}

export function foundationDeploymentStacks(foundation: FoundationConfig): ('primary' | 'secondary')[] {
  const { primary, secondary, hasSecondary } = deploymentRegions(foundation);
  if (!primary || !findRegion(foundation.realm, primary)) return [];
  return hasSecondary && secondary && primary !== secondary && findRegion(foundation.realm, secondary)
    ? ['primary', 'secondary'] : ['primary'];
}
