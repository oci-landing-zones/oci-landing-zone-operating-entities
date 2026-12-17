# ExaDB-D / ExaCS Generator Agent Guide

Scope: this file covers `gen/workload-extensions/exacs/**` and published ExaCS snapshots/docs under `workload-extensions/exacs/**`. Root `AGENTS.md` owns customer safety, base landing-zone discovery, and deployment defaults; this file owns ExaDB-D / ExaCS extension semantics.

## Source Of Truth

- `gen/workload-extensions/exacs/exacs_builder.libsonnet` renders ExaCS networking and delegates IAM and observability to the shared ExaDB renderers. `gen/workload-extensions/exadb/project_db.libsonnet` owns placement, `compartments.libsonnet` owns compartment resources, and `iam.libsonnet` owns groups and policies.
- `gen/workload-extensions/exacs/exacs.libsonnet` is the generic extension wrapper used by config mode.
- `gen/workload-extensions/exacs/published_profiles.libsonnet` owns repo-published ExaCS use-case defaults.
- Stack-local `published.libsonnet` files select publication outputs. Multi-stack uses `gen/workload-extensions/exadb/publication.libsonnet` for flat IAM and observability and owns the ExaCS network stages.
- Checked-in JSON under `workload-extensions/exacs/**` is generated snapshot output. Do not hand-edit it.

## Contract

`notification_emails.default` is required. Optional `db_workloads` and `infra_workloads` recipients cover shared topics. Studio uses `split_environment_topics: true` with `environment_infra` and `environment_db` recipient maps to create separate environment infrastructure and DBA topics. `projects_by_environment` assigns recipients to Autonomous project topics only where project DB compartments are selected. Each map is keyed by environment name and contains non-empty recipient arrays; the `default` list remains the fallback. ExaCS network events use the One-OE Network topic.

- Extension type is `exacs`.
- ExaCS component selection is inferred from platform placement, `platform.network`, and `project_db_compartments`.
- If database placement is inferred, the platform represents AVMC/VMC placement and requires `platform.network`. The extension emits a managed VCN with `db` and `backup` subnets.
- If infrastructure-only placement is inferred, the platform must omit `platform.network`. It must not emit database child compartments, AVMC/VMC permissions, database alarms, or VMC event rules for that scope.
- `project_db_compartments` is only for Autonomous Database Dedicated project tiers. It requires database placement but does not require `project_network`.
- Regular Exadata Database Service-only designs use VMC placement and must omit `project_db_compartments`.
- Do not hardcode `prod`, `preprod`, `proj1`, `fra`, or CIDRs in reusable source.
- Multi-stack `oneoe_network_hub_*_post.jsonnet` publication files must be generated from topology and routed VCN entries, not copied from branch hardcoded patches.

## Placement Mapping

- Shared infrastructure plus shared AVMC/VMC uses only `shared_platforms.exacs` with `network`.
- Shared infrastructure plus environment-specific AVMC/VMC uses `shared_platforms.exacs` without `network` and networked `environments.<env>.platforms.exacs`.
- Environment-specific infrastructure plus environment-specific AVMC/VMC uses only networked `environments.<env>.platforms.exacs`.
- Autonomous Dedicated project tiers are added only through `project_db_compartments` for selected projects.
- Shared ExaCS without `network` means shared infrastructure-only. Do not grant AVMC/VMC permissions for that shared scope.

## Extension Discovery Addendum

After root `AGENTS.md` base landing-zone discovery is complete and ExaCS is in scope, ask these decisions before CIDR allocation or config authoring:

1. Is Exadata infrastructure shared across environments, or dedicated per environment?
2. Will the customer use Autonomous Database Dedicated on AVMCs, regular Exadata Database Service on VMCs, or both?
3. Are AVMCs/VMCs shared, or dedicated per environment?
4. For Autonomous Database Dedicated, which environments and projects need project DB tiers?
5. For the chosen AVMC/VMC and application/project network scopes, what sizing inputs affect CIDR planning, such as environment count, expected database network growth, VM/application network growth, or future reserved environments?

CIDR questions come after these decisions. Request ExaCS CIDRs only for chosen AVMC/VMC and application/project network scopes. Do not request or reserve CIDRs for unchosen placement branches. Do not assign a CIDR to infrastructure-only ExaCS scopes.
