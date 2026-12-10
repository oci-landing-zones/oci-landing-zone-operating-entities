import type { FoundationConfig } from '../model/types';
import { findRegion } from './regions';

/** Older designs used the Primary deployment region as their tenancy Home. */
export function tenancyHomeRegionFor(foundation: FoundationConfig): string {
  return foundation.tenancyHomeRegion ?? (foundation.stackScope === 'regional' ? foundation.homeRegion : foundation.region) ?? '';
}

/** Resolve region roles for complete, linked Secondary and standalone Secondary designs. */
export function deploymentRegions(foundation: FoundationConfig, linkedHome?: FoundationConfig) {
  const regional = foundation.stackScope === 'regional';
  const primarySource = regional ? linkedHome : undefined;
  const hasSecondary = regional || (foundation.deploymentMode
    ? foundation.deploymentMode === 'primary-secondary' : Boolean(foundation.drRegion));
  return {
    home: tenancyHomeRegionFor(primarySource ?? foundation),
    primary: regional ? primarySource?.region ?? foundation.homeRegion : foundation.region,
    secondary: regional ? foundation.region : hasSecondary ? foundation.drRegion : undefined,
    hasSecondary,
  };
}

export function deploymentRegionShortNames(foundation: FoundationConfig, linkedHome?: FoundationConfig) {
  const { home, primary, secondary } = deploymentRegions(foundation, linkedHome);
  const regional = foundation.stackScope === 'regional';
  const catalog = (region?: string) => findRegion(foundation.realm, region ?? '')?.shortName ?? '';
  const primaryCode = regional
    ? linkedHome?.regionShortName ?? foundation.homeRegionShortName ?? catalog(primary)
    : foundation.regionShortName;
  return {
    home: catalog(home),
    primary: primary ? primaryCode : '',
    secondary: secondary ? regional ? foundation.regionShortName : catalog(secondary) : '',
  };
}

export function foundationRegionErrors(foundation: FoundationConfig, linkedHome?: FoundationConfig) {
  const { home, primary, secondary, hasSecondary } = deploymentRegions(foundation, linkedHome);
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

export function foundationDeploymentStacks(foundation: FoundationConfig, linkedHome?: FoundationConfig): ('primary' | 'secondary')[] {
  const { primary, secondary, hasSecondary } = deploymentRegions(foundation, linkedHome);
  if (!primary || !findRegion(foundation.realm, primary)) return [];
  return hasSecondary && secondary && primary !== secondary && findRegion(foundation.realm, secondary)
    ? ['primary', 'secondary'] : ['primary'];
}
