# One-OE cost governance

The One-OE blueprint includes six tags for cost reporting. When you create a resource that supports tags, OCI applies the default value for each tag you omit.

If you want users to provide all six values when they create a resource, use [OCI LZ Blueprint Factory](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#cost-tags-and-budgets) to create a custom blueprint with required tags.

![One-OE FinOps tags](../../design/images/FinOps_tags.png)

## Tag values

| Tag | What the value identifies |
|---|---|
| `tag-lz-cost-center` | The cost center that owns the resource. The example cost center is `CC12345`. |
| `tag-lz-business-unit` | The business unit associated with the assigned cost center. |
| `tag-lz-owner` | The owner’s email address. |
| `tag-lz-platform` | The service or platform, such as `network`, `oke` or `finops`. |
| `tag-lz-environment` | The owning environment, or `shared` for shared infrastructure. |
| `tag-lz-project` | The owning project, or `notapplicable` for resources outside a project. |

To use your organization’s tag values, we recommend generating your deployment files with [OCI LZ Blueprint Factory](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#cost-tags-and-budgets). If you use the published JSON files directly, update `tobedefined` wherever it appears in the files you plan to deploy, and make sure each replacement is allowed for that tag in `oneoe_governance.json`. Keep `notapplicable` for resources outside a project. Set the budget alert email in `oneoe_governance.json`.

If your organization requires tags, check that workloads also tag the resources they create automatically, such as network interfaces and boot volumes.

<details>
<summary>Deployment notes for specific modules</summary>

- **Orchestrator:** Use v2.4.1 or later to set [tag defaults](https://docs.oracle.com/en-us/iaas/Content/Tagging/Tasks/managingtagdefaults.htm) on compartments created in the same deployment.
- **Workloads:** OCVS v1.1.0 skips cost tags on SDDCs and VLANs. Compute/Storage v0.2.9 relies on OCI to propagate instance tags. If your deployment requires tags, verify them on the primary network interface and boot volume.
- **IAM groups:** In a combined deployment, Blueprint Factory skips cost tags on classic IAM groups. New project-admin groups receive environment and project tags. With default membership settings, IAM v0.3.5 preserves existing tags on previously managed identity-domain groups.

</details>

## Monthly budgets

One-OE includes one monthly budget of 10,000 in your tenancy’s billing currency. It covers `cmp-landingzone` and all its child compartments, including resources without cost tags. OCI checks spending every 24 hours and emails your team if actual spending reaches 80% of the budget. Before deployment, replace the example email address with your team’s address.

To set budgets based on tags such as cost center, business unit, environment, or project, see [Define a budget for a tag value in OCI LZ Blueprint Factory](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#define-a-budget-for-a-tag-value).

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../../../LICENSE.txt) for more details.
