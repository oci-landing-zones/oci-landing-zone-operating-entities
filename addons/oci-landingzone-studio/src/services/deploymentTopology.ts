import type { FoundationConfig } from '../model/types';
import { findRegion } from './regions';

/** Whether Home occupies a different region from Primary (not a separate stack). */
export function hasSeparateHomePrimary(foundation: FoundationConfig): boolean {
  return foundation.stackScope !== 'regional' && foundation.tenancyHomeRegion !== foundation.drRegion
    && !!foundation.tenancyHomeRegion && foundation.tenancyHomeRegion !== foundation.region
    && !!findRegion(foundation.realm, foundation.tenancyHomeRegion) && !!findRegion(foundation.realm, foundation.region);
}

/** Deployment stacks represented by the Foundation diagram. */
export function foundationDeploymentStacks(foundation: FoundationConfig): ('primary' | 'secondary')[] {
  const primary = foundation.stackScope === 'regional' ? foundation.homeRegion : foundation.region;
  const secondary = foundation.stackScope === 'regional' ? foundation.region : foundation.drRegion;
  if (primary && secondary && primary !== secondary && findRegion(foundation.realm, primary) && findRegion(foundation.realm, secondary)) {
    return ['primary', 'secondary'];
  }
  return primary && findRegion(foundation.realm, primary) ? ['primary'] : [];
}
