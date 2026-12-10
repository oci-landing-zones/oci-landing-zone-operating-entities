import type { ReactElement } from 'react';
import InfoButton from './InfoButton';

const tagHelp: Partial<Record<string, ReactElement>> = {
  'tag-lz-platform': <>
    <p>Classifies resources by technical platform or service domain.</p>
    <p><b>Default values</b><br />network, security, observability, iam and governance.</p>
    <p><b>Configuration</b><br />Studio shows the workload extensions in your configuration. Blueprint Factory also includes its standard platform names in the generated tag definition.</p>
  </>,
  'tag-lz-environment': <>
    <p>Identifies the environment to which a resource belongs.</p>
    <p><b>Default values</b><br />shared is always available. New designs also start with prod and preprod.</p>
    <p><b>Configuration</b><br />Edit environment names in Foundations → Foundation → Environments. Governance uses those names as tag values.</p>
  </>,
  'tag-lz-project': <>
    <p>Identifies the project associated with a resource.</p>
    <p><b>Default values</b><br />notapplicable identifies resources outside projects.</p>
    <p><b>Configuration</b><br />Other values are inherited from the projects configured in Studio. This list is read-only.</p>
  </>,
  'tag-lz-cost-center': <>
    <p>Enter the codes your organization uses to allocate costs. In a new design, <strong>CC12345</strong> covers the whole landing zone and belongs to the <strong>IT</strong> business unit.</p>
    <p>Choose <strong>Add cost center</strong> to add a code. Use <strong>Edit</strong> to choose which platforms, environments or projects it covers. Select <strong>Not apply</strong> to skip that filter.</p>
    <p>Before download, each resource without an explicit cost center must match exactly one cost center. When you add a center, check that its rules cover the intended resources without overlapping another center’s rules.</p>
  </>,
  'tag-lz-business-unit': <>
    <p>Resources inherit their business unit from their cost center. In a new design, <strong>IT</strong> includes cost center <strong>CC12345</strong>.</p>
    <p>Choose <strong>Add business unit</strong> to add a unit, then select its <strong>Cost centers</strong>. Each business unit needs at least one cost center. Each cost center belongs to only one business unit.</p>
  </>,
  'tag-lz-owner': <>
    <p>Identifies the person or team responsible for the resources.</p>
    <p><b>Default values</b><br />email.address@example.com is an example value.</p>
    <p><b>Configuration</b><br />Enter the customer owner email to download a design with FinOps tags. Studio applies that address to all tagged resources.</p>
  </>,
};

export default function CostTagHelp({ name }: { name: string }) {
  const help = tagHelp[name];
  if (!help) return <code>{name}</code>;
  return <div className="cost-tag-info">
    <code>{name}</code>
    <InfoButton title={name}>{help}</InfoButton>
  </div>;
}
