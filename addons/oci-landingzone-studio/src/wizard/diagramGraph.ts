import { WIZARD_STEP } from './wizardSteps';
import type { GeneratedResourceInventory } from '../services/generatedResources';
import { withTenancyDomains } from '../diagram/identityDomains';
import { resourceInventoryForStep, showsSecurityLayer } from './stepResourceInventory';
import { buildGraph } from '../diagram/buildGraph';
import { withFlowFocus } from '../diagram/flowFocus';
import type { DiagramModel, DiagramOptions, LzModel } from '../model/types';
import type { DiagramPreview } from '../services/diagramPreview.worker';

/** Review exports the full static routing design independently of live view choices. */
export const REVIEW_DIAGRAM_OPTIONS: DiagramOptions = {
  wizardStep: WIZARD_STEP.review,
  showDots: true,
  showFlows: true,
  showEndpoints: false,
  openTables: [],
  activeFlows: [],
  allFlows: false,
  focusFlow: undefined,
};

export function diagramPhase(wizardStep: number, networkFlowsOpen = false): number {
  if (wizardStep >= WIZARD_STEP.governance || (wizardStep === WIZARD_STEP.network && networkFlowsOpen)) return 6;
  return Math.max(1, wizardStep - 1);
}

/** Keep the overview and chosen layers together for this exact generated snapshot. */
export function createDiagramGraph(model: LzModel, preview: DiagramPreview, homeIdentityInventory?: GeneratedResourceInventory) {
  const inventory = withTenancyDomains(preview.inventory, model.foundation.stackScope === 'regional' ? homeIdentityInventory : undefined);
  const graphs = new Map<string, DiagramModel>();
  return (step: number, options: DiagramOptions): DiagramModel => {
    const { focusFlow, ...layers } = options;
    const key = JSON.stringify([step, layers]);
    let diagram = graphs.get(key);
    if (!diagram) {
      const visibleInventory = layers.wizardStep === undefined ? inventory : resourceInventoryForStep(model, inventory, layers.wizardStep);
      // Zone badges are drawn on compartments independently of the recipe inventory.
      const visibleLayers = layers.wizardStep === undefined ? layers : {
        ...layers, showSecurityZones: showsSecurityLayer(layers.wizardStep) && layers.showSecurityZones !== false,
      };
      diagram = buildGraph(model, step, visibleLayers, undefined, preview.tables, visibleInventory);
      if (graphs.size === 2) graphs.delete(graphs.keys().next().value!);
      graphs.set(key, diagram);
    }
    return withFlowFocus(diagram, focusFlow);
  };
}
