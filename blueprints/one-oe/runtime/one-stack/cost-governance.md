# One-OE cost governance

The published One-OE blueprint assigns six defined tags to supported resources for cost reporting. Review the values in `oneoe_governance.json` and replace `tobedefined` and the example email addresses before deployment. Use Orchestrator v2.4.1 or later for Tag Defaults on compartments created by the same stack.

![One-OE FinOps tags](../../design/images/FinOps_tags.png)

## Tag values

| Tag | What the value identifies |
|---|---|
| `tag-lz-cost-center` | The cost center that owns the resource. The example uses `CC12345` as a budget target. |
| `tag-lz-business-unit` | The business unit associated with the assigned cost center. |
| `tag-lz-owner` | The owner’s email address. |
| `tag-lz-platform` | The service or platform, such as `network`, `oke` or `finops`. |
| `tag-lz-environment` | The owning environment, or `shared` for shared infrastructure. |
| `tag-lz-project` | The owning project, or `notapplicable` for resources outside a project. |

The published One-OE blueprint sets `cost_governance.tags_enabled: true`. Factory generates the cost-tag namespace and the selected tag budgets, applies the mapped tags to supported resources, and sets `is_user_required: true` on all six Tag Defaults. OCI requires callers to supply those values when creating taggable resources in `cmp-landingzone` and its children.

Check that each workload supplies the required tags, including on resources its modules create implicitly. OCVS v1.1.0 does not forward these tags to SDDCs and VLANs, and Compute/Storage v0.2.9 does not forward instance tags to the primary VNIC and boot volume. See [OCI Tag Defaults](https://docs.oracle.com/en-us/iaas/Content/Tagging/Tasks/managingtagdefaults.htm).

In a combined deployment, Orchestrator v2.4.1 can create classic IAM groups before the cost-tag namespace exists. Factory therefore omits explicit FinOps labels on those groups. New project-admin groups in the landing-zone identity domain receive their environment and project tags. With the default external-membership handling, IAM v0.3.5 retains the existing tags on previously managed identity-domain groups.

## Monthly budgets

The published blueprint explicitly selects these eight presets in `cost_governance.budgets`. Each budget starts on the first day of the month and alerts at 80% of actual spending in the tenancy's rate-card currency.

| Target | Factory budget key | Monthly amount |
|---|---|---:|
| Landing-zone compartment and descendants | `BUDGET-LANDINGZONE-KEY` | 10,000 |
| Cost center `CC12345` | `BUDGET-COST-CENTER-CC12345-KEY` | 5,000 |
| Business unit `IT` | `BUDGET-BUSINESS-UNIT-IT-KEY` | 5,000 |
| Business unit `Finance` | `BUDGET-BUSINESS-UNIT-FINANCE-KEY` | 5,000 |
| Business unit `Retail` | `BUDGET-BUSINESS-UNIT-RETAIL-KEY` | 5,000 |
| Environment `prod` | `BUDGET-ENV-PROD-KEY` | 3,000 |
| Environment `preprod` | `BUDGET-ENV-PREPROD-KEY` | 2,000 |
| Project `proj1` | `BUDGET-PROJ1-KEY` | 500 |

Factory generates budgets from the keys you specify in `cost_governance.budgets`. An omitted or empty map generates no budgets. Select a preset with an empty object to use its defaults. For example, include `'BUDGET-PROJECT-DATA-KEY': {}` to select the preset for a configured `data` project. Use `tag: { name: 'tag-lz-environment', value: 'shared' }` to target shared resources. Tag budgets count matching resources across the tenancy, so their totals can overlap. Replace the sample recipients with the team responsible for each alert.

For a step-by-step example that changes the production budget, creates a shared-services tag budget and checks the generated targets, see [Define a budget for a tag value](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#define-a-budget-for-a-tag-value).

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../../../LICENSE.txt) for more details.
