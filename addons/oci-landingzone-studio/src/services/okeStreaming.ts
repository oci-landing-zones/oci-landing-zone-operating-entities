import apis from '../../../../gen/workload-extensions/oke/simple/streaming-apis.json';
import type { OkePlatformParams } from '../model/types';

export function okeStreamingDiagram(params: OkePlatformParams) {
  if (!params.createStreamingNsg) return undefined;
  const sourceRole = params.cniType === 'native' ? 'pods' : 'workers';
  const separate = params.separateStreamingNsg === true;
  const sharedClient = sourceRole === 'pods' ? 'Pod NSG' : 'Worker NSG';
  const client = separate ? 'Streaming client NSG' : sharedClient;
  return {
    kind: 'streamingaccess' as const,
    sourceRole: separate ? undefined : sourceRole,
    items: [
      ...Object.entries(apis).map(([key, { label, port }]) => ({
        key, name: `${client} → ${label} (TCP ${port})`,
      })),
      { key: 'attachment', name: 'Attach the Streaming NSG to your OCI Streaming private endpoint.' },
      ...(separate ? [{ key: 'client-attachment', name: 'Attach the client NSG to the intended workload network interfaces.' }] : []),
    ],
  };
}
