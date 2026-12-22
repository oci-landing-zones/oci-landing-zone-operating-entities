import { buildGraph } from '../diagram/buildGraph';
import { withFlowFocus } from '../diagram/flowFocus';
import type { DiagramModel, DiagramOptions, LzModel } from '../model/types';
import type { DiagramPreview } from '../services/diagramPreview.worker';
import { foundationResourceGroups, type ResourceKind } from '../services/generatedResources';

const foundationSecurity = new Set<ResourceKind>([
  'bastion', 'cloudguard', 'vault', 'vaultkeys', 'scanning', 'securityrecipes', 'securityzones',
]);

/** Review exports the full static routing design independently of live view choices. */
export const REVIEW_DIAGRAM_OPTIONS: DiagramOptions = {
  showDots: true,
  showFlows: true,
  showEndpoints: false,
  openTables: [],
  activeFlows: [],
  allFlows: false,
  focusFlow: undefined,
};

/** Keep the overview and chosen layers together for this exact generated snapshot. */
export function createDiagramGraph(model: LzModel, preview: DiagramPreview) {
  const graphs = new Map<string, DiagramModel>();
  return (step: number, options: DiagramOptions): DiagramModel => {
    const { focusFlow, ...layers } = options;
    const key = JSON.stringify([step, layers]);
    let diagram = graphs.get(key);
    if (!diagram) {
      const foundation = step === 1;
      const inventory = foundation
        ? { ...preview.inventory, groups: foundationResourceGroups(preview.inventory).filter((group) => foundationSecurity.has(group.kind)) }
        : preview.inventory;
      diagram = buildGraph(model, step, layers, foundation ? { foundation } : undefined, preview.tables, inventory);
      if (graphs.size === 2) graphs.delete(graphs.keys().next().value!);
      graphs.set(key, diagram);
    }
    return withFlowFocus(diagram, focusFlow);
  };
}
