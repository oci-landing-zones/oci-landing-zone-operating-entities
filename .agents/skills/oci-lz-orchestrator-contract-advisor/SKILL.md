---
name: oci-lz-orchestrator-contract-advisor
description: Diagnose OCI Landing Zone deployment failures and verify Orchestrator inputs, Resource Manager source fields, stack dependencies, output files and version compatibility.
---

# Diagnose a deployment

Apply the [customer disclaimer](../../../AGENTS.md#customer-requests) first. For customer, mixed or unclear requests, stop until the customer explicitly accepts it in this conversation.

Start with the failing operation, sanitized error, stack, Terraform entrypoint and exact [Orchestrator](https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator) tag or commit. For a local run inspect the source it used. For a deployed stack check its actual pin against the selected deployment guide. If the ref is unknown, qualify any version-dependent finding.

## Trace the failing input

Read the relevant files at that ref. Paths below are relative to the Orchestrator repository.

| Symptom | Evidence to check |
| --- | --- |
| Unsupported field or missing resource | Verify root variables in `variables.tf`, then trace the module call to the pinned downstream module. A generated key alone does not establish support. |
| Resource Manager cannot load files | Compare `rms-facade/schema.yml`, `variables.tf` in that directory and `get_configurations.tf`. Verify the selected source mode, object names or file paths and read permissions. `object_storage_configuration` provisions buckets and does not select a configuration source. |
| Missing dependency | Trace the producing stack's `outputs.tf` and `rms-facade/outputs.tf` through persistence and prefix settings to the consumer's `rms-facade/get_dependencies.tf` and module wiring. Verify an accepted input exists for that output. |
| Duplicate configuration or unexpected replacement | Group files by operation and state. Find repeated top-level keys, especially network variants. Later Terraform CLI `-var-file` values replace earlier values for the same variable. Check the facade loader separately. Never assume a deep merge. |
| Plan, provider or apply error | Trace the first failing resource through its module and provider versions. Compare resolved dependencies, region, permissions and prerequisites with the failing operation. |

Keep configuration objects, dependency files, published outputs and stack settings distinct. Give the smallest correction, cite the source path and ref, and name the next check. State which evidence exists for JSON syntax, contract compatibility, Terraform validation, plan and runtime separately.
