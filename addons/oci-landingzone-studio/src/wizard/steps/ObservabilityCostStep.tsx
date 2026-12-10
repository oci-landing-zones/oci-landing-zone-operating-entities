import type { ReactNode } from 'react';
import { useWizard } from '../wizardContext';
import CostGovernanceSection from './CostGovernanceSection';
import { s as form } from './networkEditorStyles';
import type { UncoveredCostResource } from '../../services/costCenterCoverage';
import { activeProjectNames, budgetRecipientError, costGovernanceConfig } from '../../services/costGovernance';

import type { GeneratedResourceInventory } from '../../services/generatedResources';

export function GovernanceSummary({ inventory }: { inventory?: GeneratedResourceInventory }) {
  const { model, homeSource } = useWizard();
  const regional = model.foundation.stackScope === 'regional';
  const budgetDesign = regional ? homeSource?.model : model;
  const costConfig = budgetDesign && costGovernanceConfig(budgetDesign.foundation.costGovernance, activeProjectNames(budgetDesign));
  const budgets = costConfig && Object.values(costConfig.budgets);
  const budgetCount = budgets?.length;
  const sharedRecipients = budgetDesign?.foundation.costGovernance?.useSingleRecipient ?? true;
  const needsRecipients = budgets?.some((budget) => budgetRecipientError(
    sharedRecipients ? (costConfig?.default_budget_recipent_emails ?? []).join(',') : budget.recipients ?? '', sharedRecipients,
  ));
  const recipientStatus = budgetCount === undefined ? 'Managed in Home' : budgetCount === 0 ? 'No budgets'
    : needsRecipients ? 'Review recipients' : 'Configured';
  const tagsEnabled = (homeSource?.model ?? model).foundation.costGovernance?.tagsEnabled !== false;

  const auditBuckets = inventory?.auditArchive?.filter((group) => group.kind === 'auditbucket')
    .flatMap((group) => group.items.map((bucket) => bucket.name)).join(', ');

  return <dl className="foundation-facts">
    <div><dt>FinOps tags</dt><dd>{tagsEnabled ? 'Enabled' : 'Disabled'}</dd></div>
    <div><dt>Budgets</dt><dd>{regional
      ? budgetCount === undefined ? 'Managed in Home' : `${budgetCount} in Home`
      : budgetCount}</dd></div>
    <div><dt>Notifications</dt><dd className={needsRecipients ? 'foundation-summary-error' : undefined}>{recipientStatus}</dd></div>
    <div className="foundation-fact-full"><dt>Dedicated bucket for audit logs</dt><dd>{inventory ? auditBuckets || 'None' : 'Pending preview'}</dd></div>
  </dl>;
}

export default function ObservabilityCostStep({ selectedTag, onTagSelect, uncoveredCostResources, tagsOnly = false, tagConfigurationAction }: { tagConfigurationAction?: ReactNode; tagsOnly?: boolean; selectedTag?: string | null; onTagSelect?: (tagName: string) => void; uncoveredCostResources?: readonly UncoveredCostResource[] }) {
  const { model, setField, homeSource } = useWizard();
  return <div className="studio-governance-step" style={form.col}>
    <CostGovernanceSection model={homeSource?.model ?? model} regional={model.foundation.stackScope === 'regional'}
      tagsOnly={tagsOnly} tagConfigurationAction={tagConfigurationAction} selectedTag={selectedTag} onTagSelect={onTagSelect}
      uncoveredCostResources={uncoveredCostResources}
      onChange={(costGovernance) => setField('foundation', { ...model.foundation, costGovernance })} />
  </div>;
}
