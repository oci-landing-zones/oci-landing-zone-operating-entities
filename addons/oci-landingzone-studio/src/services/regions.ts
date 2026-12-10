import realmCatalog from '../../../../gen/realm-regions.json';

export interface Region {
  id: string;        // region identifier, e.g. eu-frankfurt-1
  shortName: string; // three-letter region key, e.g. fra
}

export interface Realm {
  id: string;
  label: string;
}

const realms = Object.entries(realmCatalog.realms);

export const DEFAULT_REALM = realmCatalog.defaultRealm;
export const REALM_OPTIONS: Realm[] = realms.map(([id, { label }]) => ({ id, label }));
export const REGIONS_BY_REALM: Record<string, Region[]> = Object.fromEntries(
  realms.map(([id, { regions }]) => [id, regions]),
);

const SUPPORTED_REALMS = new Set(REALM_OPTIONS.map(({ id }) => id));

export function isSupportedRealm(realm: string): boolean {
  return SUPPORTED_REALMS.has(realm);
}

export function getRegionsForRealm(realm: string): Region[] {
  return REGIONS_BY_REALM[realm] || [];
}

export function getDefaultRegionForRealm(realm: string): Region | null {
  return getRegionsForRealm(realm)[0] || null;
}

export function findRegion(realm: string, regionId: string): Region | null {
  return getRegionsForRealm(realm).find((region) => region.id === regionId) || null;
}

export function regionShortNameError(value: string): string | null {
  return value.length > 3 ? 'Use 3 characters or fewer for the region short name.' : null;
}
