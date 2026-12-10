import { describe, expect, it } from 'vitest';
import realmCatalog from '../../../../gen/realm-regions.json';
import { emptyLzModel, normalizeModel } from '../model/defaults';
import { getDefaultRegionForRealm, getRegionsForRealm, isSupportedRealm, REALM_OPTIONS, regionShortNameError } from './regions';

describe('region short names', () => {
  it.each(['', ' ', 'fra', 'fr2', 'FRA', 'a-b', ' a ', 'é!?'])('accepts any value up to three characters: %j', (value) => {
    expect(regionShortNameError(value)).toBeNull();
  });

  it.each(['abcd', ' fra', 'fra ', 'custom'])('rejects values over three characters: %j', (value) => {
    expect(regionShortNameError(value)).toBe('Use 3 characters or fewer for the region short name.');
  });
});

describe('generator-supported realms', () => {
  it('uses the shared realm and region catalog', () => {
    const realms = Object.entries(realmCatalog.realms);
    expect(REALM_OPTIONS).toEqual(realms.map(([id, { label }]) => ({ id, label })));
    for (const [id, { regions }] of realms) {
      expect(isSupportedRealm(id)).toBe(true);
      expect(getRegionsForRealm(id)).toEqual(regions);
      expect(getDefaultRegionForRealm(id)).toEqual(regions[0]);
    }
    expect(isSupportedRealm('oc2')).toBe(false);
    expect(getRegionsForRealm('oc2')).toEqual([]);
    const { defaultRealm } = realmCatalog;
    const region = getDefaultRegionForRealm(defaultRealm)!;
    expect(emptyLzModel().foundation).toMatchObject({
      realm: defaultRealm, region: region.id, regionShortName: region.shortName,
    });
  });

  it('does not rewrite a current-version record', () => {
    const stored = {
      ...emptyLzModel(),
      foundation: { realm: 'oc19', region: 'eu-frankfurt-2', regionShortName: 'fr2', cisLevel: 2 },
    };
    expect(normalizeModel(stored).foundation).toEqual(stored.foundation);
  });

  it('resets a record from any older version', () => {
    expect(normalizeModel({ ...emptyLzModel(), version: '0.15.0' })).toEqual(emptyLzModel());
  });
});
