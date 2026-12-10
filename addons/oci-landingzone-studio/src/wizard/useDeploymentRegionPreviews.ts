import { useMemo, useSyncExternalStore } from 'react';
import type { LzModel } from '../model/types';
import { deploymentRegions } from '../services/deploymentTopology';
import { findLinkedSecondary, listLZs, subscribeToDesigns } from '../services/lzStore';
import { useDiagramPreview } from './useDiagramPreview';

type PreviewView = ReturnType<typeof useDiagramPreview>;

interface RegionPreviewOptions {
  enabled: boolean;
  designId?: string;
  model: LzModel;
  routing: PreviewView;
}

const noSubscription = () => () => {};

function savedDesignRevision() {
  return JSON.stringify(listLZs().map(({ id, updatedAt }) => [id, updatedAt]));
}

/** A Primary view includes the saved Secondary for its selected region. */
export function savedDeploymentCounterpart(designId: string, primary?: string, secondary?: string) {
  if (!primary || !secondary || primary === secondary) return;
  const record = findLinkedSecondary(designId, secondary);
  if (record?.model.foundation.homeRegion === primary) return record.model;
}

function currentSnapshot(source: PreviewView, model?: LzModel) {
  return model && source.status === 'ready' && source.snapshot?.model === model ? source.snapshot : undefined;
}

/** Regional views need only their own preview, even when linked to a Primary design. */
export function useDeploymentRegionPreviews({ enabled, designId, model, routing }: RegionPreviewOptions) {
  const regional = model.foundation.stackScope === 'regional';
  const { primary, secondary } = deploymentRegions(model.foundation);
  const lookup = enabled && !regional && !!designId && !!secondary;
  const snapshotReader = useMemo(() => {
    let revision: string | undefined;
    let saved: LzModel | undefined;
    return () => {
      if (!lookup || !designId) return undefined;
      const nextRevision = savedDesignRevision();
      if (revision !== nextRevision) {
        const next = savedDeploymentCounterpart(designId, primary, secondary);
        if (JSON.stringify(saved) !== JSON.stringify(next)) saved = next;
        revision = nextRevision;
      }
      return saved;
    };
  }, [lookup, designId, primary, secondary]);
  const counterpart = useSyncExternalStore(lookup ? subscribeToDesigns : noSubscription, snapshotReader, snapshotReader);
  const extraPreview = useDiagramPreview(counterpart ?? model, !counterpart);
  const primaryModel = regional ? undefined : model;
  const secondaryModel = regional ? model : counterpart;
  const secondaryView = regional ? routing : extraPreview;
  const primarySnapshot = currentSnapshot(routing, primaryModel);
  const secondarySnapshot = currentSnapshot(secondaryView, secondaryModel);
  const sources = [
    ...(primaryModel ? [{ label: 'Primary', view: routing, snapshot: primarySnapshot }] : []),
    ...(secondaryModel ? [{ label: 'Secondary', view: secondaryView, snapshot: secondarySnapshot }] : []),
  ];
  const failed = sources.find(({ view }) => view.status === 'error');
  const status: PreviewView['status'] = failed ? 'error' : sources.some(({ view }) => view.status === 'editing') ? 'editing'
    : sources.some(({ snapshot }) => !snapshot) ? 'loading' : 'ready';
  return {
    primary: primarySnapshot, secondary: secondarySnapshot, status,
    error: failed && `${failed.label} · ${failed.view.error}`,
    incompleteFields: sources.flatMap(({ label, view }) => view.incompleteFields.map((field) => `${label} · ${field}`)),
    retry: () => sources.forEach(({ view }) => { if (view.status === 'error') view.retry(); }),
  };
}
