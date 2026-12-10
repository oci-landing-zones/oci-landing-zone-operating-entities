import { describe, expect, it } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { deploymentRegions } from './deploymentTopology';

describe('deployment region roles', () => {
  const primary = { ...emptyLzModel().foundation, region: 'eu-frankfurt-1', tenancyHomeRegion: 'eu-madrid-1' };
  const secondary = { ...primary, stackScope: 'regional' as const, region: 'eu-amsterdam-1', homeRegion: 'eu-frankfurt-1' };

  it('ignores a leftover Secondary for Only Primary and defaults legacy Home to Primary', () => {
    expect(deploymentRegions({ ...primary, tenancyHomeRegion: undefined, deploymentMode: 'primary-only', drRegion: 'eu-amsterdam-1' }))
      .toEqual({ home: primary.region, primary: primary.region, secondary: undefined, hasSecondary: false });
  });

  it('recognizes legacy DR and preserves separate roles when Home and Secondary coincide', () => {
    expect(deploymentRegions({ ...primary, deploymentMode: undefined, drRegion: primary.tenancyHomeRegion }))
      .toEqual({ home: primary.tenancyHomeRegion, primary: primary.region, secondary: primary.tenancyHomeRegion, hasSecondary: true });
  });

  it('retains explicitly missing regions while the paired design is incomplete', () => {
    expect(deploymentRegions({ ...primary, tenancyHomeRegion: '', region: '', deploymentMode: 'primary-secondary', drRegion: undefined }))
      .toEqual({ home: '', primary: '', secondary: undefined, hasSecondary: true });
  });

  it('reads Home and Primary from a linked design while keeping the local Secondary region', () => {
    const staleSecondary = { ...secondary, tenancyHomeRegion: 'eu-paris-1', homeRegion: 'eu-stockholm-1' };
    expect(deploymentRegions(staleSecondary, primary))
      .toEqual({ home: primary.tenancyHomeRegion, primary: primary.region, secondary: secondary.region, hasSecondary: true });
    expect(deploymentRegions(staleSecondary))
      .toEqual({ home: staleSecondary.tenancyHomeRegion, primary: staleSecondary.homeRegion, secondary: secondary.region, hasSecondary: true });
  });
});
