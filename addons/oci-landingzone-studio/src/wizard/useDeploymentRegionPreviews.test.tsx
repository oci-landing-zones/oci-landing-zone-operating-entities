import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyLzModel } from '../model/defaults';
import type { LzModel } from '../model/types';
import { findLinkedSecondary, listLZs, type LzRecord } from '../services/lzStore';
import { useDiagramPreview } from './useDiagramPreview';
import { savedDeploymentCounterpart, useDeploymentRegionPreviews } from './useDeploymentRegionPreviews';

vi.mock('../services/lzStore', () => ({ findLinkedSecondary: vi.fn(), listLZs: vi.fn(), subscribeToDesigns: vi.fn() }));
vi.mock('./useDiagramPreview', () => ({ useDiagramPreview: vi.fn() }));

const primaryRegion = 'eu-frankfurt-1';
const secondaryRegion = 'eu-amsterdam-1';
function record(id: string, model: LzModel): LzRecord {
  return { id, name: id, createdAt: '', updatedAt: '', model };
}

function regionalModel(region = secondaryRegion) {
  const model = emptyLzModel();
  Object.assign(model.foundation, { stackScope: 'regional', region, homeRegion: primaryRegion });
  return model;
}

function preview(model: LzModel): ReturnType<typeof useDiagramPreview> {
  return { status: 'ready', snapshot: { model, preview: { inventory: { groups: [], compartments: [] }, files: [], tables: [] } },
    pending: false, deferred: false, incompleteFields: [], error: undefined, tables: [], inventory: undefined, retry: vi.fn() };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findLinkedSecondary).mockReturnValue(null);
  vi.mocked(listLZs).mockReturnValue([]);
  vi.mocked(useDiagramPreview).mockImplementation((model) => preview(model));
});

describe('deployment region previews', () => {
  it('selects the saved regional design linked to this Primary and this target', () => {
    const linked = record('linked', regionalModel());
    vi.mocked(findLinkedSecondary).mockReturnValue(linked);
    expect(savedDeploymentCounterpart('primary', primaryRegion, secondaryRegion)).toBe(linked.model);
    expect(findLinkedSecondary).toHaveBeenCalledWith('primary', secondaryRegion);
    expect(savedDeploymentCounterpart('primary', 'eu-paris-1', secondaryRegion)).toBeUndefined();
  });

  it('keeps missing planned regions empty and rejects a snapshot from an older active model', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { deploymentMode: 'primary-secondary', drRegion: secondaryRegion });
    const routing = preview(model);
    function Capture() {
      const result = useDeploymentRegionPreviews({ enabled: true, designId: 'primary', model, routing });
      return <span>{[result.status, Boolean(result.primary), Boolean(result.secondary)].join(' ')}</span>;
    }
    expect(renderToStaticMarkup(<Capture />)).toContain('ready true false');
    routing.snapshot = preview(emptyLzModel()).snapshot;
    expect(renderToStaticMarkup(<Capture />)).toContain('loading false false');
  });

  it('uses only the active Secondary preview without looking up the Primary', () => {
    const secondary = regionalModel();
    function Capture() {
      const result = useDeploymentRegionPreviews({
        enabled: true, designId: 'secondary', model: secondary,
        routing: preview(secondary),
      });
      return <span>{[result.status, Boolean(result.primary), result.secondary?.model.foundation.region].join(' ')}</span>;
    }
    expect(renderToStaticMarkup(<Capture />)).toContain(`ready false ${secondaryRegion}`);
    expect(useDiagramPreview).toHaveBeenLastCalledWith(secondary, true);
    expect(listLZs).not.toHaveBeenCalled();
  });
});
