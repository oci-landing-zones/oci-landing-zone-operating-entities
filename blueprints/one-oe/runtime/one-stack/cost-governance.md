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

The published Tag Defaults apply to new taggable resources in `cmp-landingzone` and its children. The default `is_user_required: false` lets OCI fill missing values. Explicit values take precedence. Existing resources retain their existing tags.

Set `cost_governance.require_tag_values` to `true` in the Factory configuration to require callers to supply values. Check implicitly created resources before choosing this mode. OCVS v1.1.0 does not forward these tags to SDDCs and VLANs, and Compute/Storage v0.2.9 does not forward instance tags to the primary VNIC and boot volume. See [OCI Tag Defaults](https://docs.oracle.com/en-us/iaas/Content/Tagging/Tasks/managingtagdefaults.htm).

In a combined deployment, Orchestrator v2.4.1 can create classic IAM groups before the cost-tag namespace exists. Factory therefore omits explicit FinOps labels on those groups. New project-admin groups in the landing-zone identity domain receive their environment and project tags. With the default external-membership handling, IAM v0.3.5 retains the existing tags on previously managed identity-domain groups.

## Monthly budgets

The published blueprint includes these budgets in the tenancy's rate-card currency. Each budget starts on the first day of the month and alerts at 80% of actual spending.

| Target | Monthly amount |
|---|---:|
| Landing-zone compartment and descendants | 10,000 |
| Cost center `CC12345` | 5,000 |
| Business units `IT`, `Finance` and `Retail` | 5,000 each |
| Environment `prod` | 3,000 |
| Environment `preprod` | 2,000 |
| Project `proj1` | 500 |

Factory adds a project budget for each additional configured project. Use `additional_budgets` for other environment targets. Tag budgets count matching resources across the tenancy, so their totals can overlap. Replace the sample recipients with the team responsible for each alert.

See the [Blueprint Factory configuration reference](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#cost-tags-and-inherited-budgets) for tag mappings, exclusions and overrides, and the [FinOps add-on](../../../../addons/oci-finops/finops-setup/README.md) for standalone deployment.

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../../../LICENSE.txt) for more details.
