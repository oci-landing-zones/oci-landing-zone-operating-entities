import services from '../../../../gen/workload-extensions/oke/simple/database-services.json';
import type { OkePlatformParams } from '../model/types';

export type OkeDatabaseService = keyof typeof services;
export const OKE_DATABASE_SERVICES = Object.keys(services) as OkeDatabaseService[];
export const okeDatabaseServices = services;

export function okeDatabaseDiagram(params: OkePlatformParams) {
  const selected = params.createDatabaseNsgs
    ? OKE_DATABASE_SERVICES.filter((id) => params.dbServiceList?.includes(id))
    : [];
  if (!selected.length) return undefined;
  const separate = params.separateDbNsg === true;
  const sourceRole = params.cniType === 'native' ? 'pods' : 'workers';
  const sharedClient = sourceRole === 'pods' ? 'Pod NSG' : 'Worker NSG';
  return {
    kind: separate ? 'databaseaccessseparate' as const : 'databaseaccessshared' as const,
    sourceRole: separate ? undefined : sourceRole,
    items: [
      ...selected.map((id) => {
        const { label, ports } = services[id];
        const tcp = ports.map(([min, max]) => min === max ? String(min) : `${min}–${max}`).join(', ');
        const client = separate ? `${label} client NSG` : sharedClient;
        return { key: id, name: `${client} → ${label} DB NSG (TCP ${tcp})` };
      }),
      { key: 'attachment', name: separate
        ? 'Attach each client NSG to the intended workloads and the DB NSG to its endpoint.'
        : 'Attach each DB NSG to its endpoint.' },
    ],
  };
}
