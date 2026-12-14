# ExaDB-C@C Generator Agent Guide

Scope: this file covers `gen/workload-extensions/exacc/**` and the published ExaDB-C@C snapshots/docs under `workload-extensions/exacc/**`. Root `AGENTS.md` owns customer safety, base landing-zone discovery, and deployment defaults; this file owns ExaDB-C@C extension semantics.

## Source Of Truth

- `gen/workload-extensions/exacc/exacc_builder.libsonnet` delegates IAM and observability to the shared ExaDB renderers. `gen/workload-extensions/exadb/project_db.libsonnet` owns placement, `compartments.libsonnet` owns compartment resources, and `iam.libsonnet` owns groups and policies.
- `gen/workload-extensions/exacc/exacc.libsonnet` is the generic extension wrapper used by config mode and integrated landing-zone assembly.
- `gen/workload-extensions/exacc/published_profiles.libsonnet` owns repo-published ExaDB-C@C use-case config defaults.
- `gen/workload-extensions/exacc/single-stack/published.libsonnet` owns the single-stack no-network publication projection used by repo entrypoints.
- `gen/workload-extensions/exacc/single-stack/*.jsonnet` are thin selectors over the local single-stack publication adapter.
- `gen/workload-extensions/exacc/multi-stack/published.libsonnet` selects the ExaDB-C@C identity and observability outputs from the shared ExaDB multi-stack projection in `gen/workload-extensions/exadb/publication.libsonnet`.
- Checked-in JSON files under `workload-extensions/exacc/{single-stack,multi-stack}/` are generated snapshots. Do not hand-edit them.

## Extension Contract

- Extension type is `exacc`.
- ExaDB-C@C is networkless: `metadata.network_mode: 'forbidden'`.
- ExaDB-C@C platforms must omit `platform.network`; the generic extension contract rejects a phantom network on networkless extensions.
- ExaDB-C@C contributes IAM and observability only. It must not emit `network`, subnet metadata, or platform VCN categories.
- Config-mode IAM owns the nested platform root compartments. The ExaDB-C@C builder deep-merges child DB/infra compartments and tags into that nested tree.
- Standalone multi-stack publication projects the nested config-mode IAM overlay into flat extension-only compartments with `parent_id` references.
- Do not add native root families such as `exacc_configuration` or `exacs_configuration` unless the active Orchestrator contract proves those families exist.

## Use-Case Support

- UC1, UC2, and UC3 are native published template-backed ExaDB-C@C use cases in this repo.
- If a custom combination is requested, stop before deployable artifact changes unless the matching templates and tests are present. Capture design notes or requirements instead of relabeling an existing UC output.
- Existing deployed landing zones should use the multi-stack extension-only publication shape unless the user explicitly asks to change the foundation.
- Fresh foundation plus ExaDB-C@C publication uses the single-stack shape emitted by the local published adapters. Do not mix stack families unless the active Orchestrator merge behavior and top-level family collisions have been checked.

## Dependencies And Orchestrator Contract

- Multi-stack ExaDB-C@C output should consume dependency outputs from the deployed foundation whenever the active Orchestrator contract supports those dependency inputs.
- If dependency outputs are unavailable, ask for OCIDs only for resources owned by prior stacks. Preserve logical keys for resources created in the current ExaDB-C@C stack.
- Do not assume identity-domain outputs are accepted as dependency inputs. Verify the active Orchestrator root and `rms-facade` contract before advising that groups can target a previously created identity domain through a dependency file.
- Keep configuration files, dependency files, output files, OCID replacements, and Resource Manager variables separate in handoff notes.

## Notification Emails

`notification_emails.default` is required and must contain at least one non-empty string value. Optional topic-specific overrides:

- `db_workloads`
- `infra_workloads`
- `projects`
- `projects_by_environment` (environment name to recipient array, overriding `projects`)
- `environment_infra` and `environment_db` (environment name to recipient array)
- `split_environment_topics` (boolean; separates infrastructure and DBA topics in environment placements)

Unknown keys are rejected. Recipient arrays must be non-empty arrays of non-empty strings. The generator does not validate email address syntax.

Example:

```jsonnet
{
  extension: {
    type: 'exacc',
    params: {
      notification_emails: {
        default: ['exacc-platform-team@example.com'],
        db_workloads: ['exacc-db-team@example.com'],
        infra_workloads: ['exacc-infra-team@example.com'],
      },
    },
  },
}
```

Environment platform example with project DB compartments:

```jsonnet
{
  extension: {
    type: 'exacc',
    params: {
      project_db_compartments: ['proj1'],
      notification_emails: {
        default: ['exacc-platform-team@example.com'],
        projects: ['exacc-project-team@example.com'],
      },
    },
  },
}
```

## Published Layout

- Single-stack entrypoints emit full One-OE + ExaDB-C@C outputs:
  - `exacc_identity_uc1.json`
  - `exacc_governance_uc1.json`
  - `exacc_security_cis1_uc1.json`
  - `exacc_security_cis2_uc1.json`
  - `exacc_observability_cis1_uc1.json`
  - `exacc_observability_cis2_uc1.json`
- Multi-stack entrypoints emit extension-only outputs:
  - `exacc_identity_uc1.json`
  - `exacc_observability_uc1.json`
- Do not add a root `gen/workload-extensions/exacc/published.libsonnet`. Publication adapters stay local to the stack family that needs them.
- Keep `workload-extensions/exacc/content/OLD` out of the published tree.
- Do not keep temporary source-branch raw URLs in ExaDB-C@C docs.

## Validation Levels

Before claiming generated or edited ExaDB-C@C artifacts are ready, report the strongest validation level actually reached:

- design coherence checked
- JSON syntax checked
- Orchestrator contract checked
- Terraform validate run or not run
- Terraform plan run or not run

Do not collapse those levels into a generic "correct" or "production ready" statement.

## Tests

Prefer fixture-based tests for generator behavior:

- Config pass/fail fixtures under `tests/gen/testdata/configs/`.
- Direct pass/fail fixtures under `tests/gen/testdata/direct/`.
- Publication-boundary coverage lives in fixture pass/fail cases under `tests/gen/testdata/`.
- Published snapshot parity is checked through direct entrypoint fixtures in `tests/gen/testdata/direct/`.

Relevant verification:

```bash
python3 -m unittest tests.gen.test_fixture_cases tests.gen.test_fixture_inventory tests.gen.test_fixture_runner
bash gen/generate.sh
git diff --check
```
