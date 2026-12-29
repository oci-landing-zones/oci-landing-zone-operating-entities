# Deploy through OCI Resource Manager and private Object Storage

After [customer acceptance](../../../../AGENTS.md#customer-requests), explain the steps for the customer to perform. Execution requires a separate authorized request outside this skill.

## Prepare the stack

1. Confirm the target tenancy, compartment, region, private bucket and namespace. Check the executing identity's access to the objects and target resources.
2. Pin the [Orchestrator](https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator) version required by the selected deployment guide. For a new stack without a required pin, verify the latest compatible release. Check the [active contract](../../oci-lz-orchestrator-contract-advisor/SKILL.md#trace-the-failing-input) before specifying fields. Keep an existing stack's pin unless an upgrade is planned.
3. List the exact objects per stack and phase. Use the reviewed published set or the customer's own Factory run. Resolve deployment placeholders, retain rollback copies and stage only the selected inputs in the private bucket.
4. Use the pinned Terraform code with working directory `rms-facade`. Set `configuration_source = "ocibucket"`, `oci_configuration_bucket` and the complete `oci_configuration_objects` list. Put upstream dependencies in `oci_dependency_objects`. To publish outputs, set `save_output = true` and a unique `oci_object_prefix` per stack.

## Review the file set

For Factory output, include the selected CIS security and observability files from the initial deployment and one network variant. Complete scope also includes IAM and governance. Add workload files in the phase specified by the [deployment guide](../../../../addons/oci-landingzone-studio/README.md#4-review-and-deployment). For [existing OKE stacks](../../../../workload-extensions/oke/simple/readme.md#3-deployment-options), check migration requirements before replacing any inputs.

- [Hub C](../../../../addons/oci-hub-models/hub_c/readme.md#backend-targets) uses `network.json` initially. When real firewall targets are ready, replace it with the populated `network_backends.json` in the same stack.
- [Hub D](../../../../addons/oci-hub-models/hub_d/readme.md) needs both floating IP targets for inspection routes. Regenerate after verifying the external firewalls.
- [Environment Security Zones](../../../../addons/oci-security-zones/README.md) belong in a separate stack after the complete stack. Check existing ownership and Cloud Guard first. Use `compartments_output.json` as a dependency for compartment keys.
- [Regional DR](../../../../addons/oci-lz-dr/one-oe/README.md#4-deployment-model) uses separate state. Save Home outputs and copy `compartments_output.json` and the RPC acceptor's `network_output.json` to the DR bucket. With `configuration_source = "ocibucket"`, list both in `oci_dependency_objects`. The published URL example uses different fields.
- For [multi-stack ExaDB-C@C](../../../../workload-extensions/exacc/multi-stack/readme.md), verify the foundation supplies the identity domain referenced by `COMMON-DOMAIN` and the pinned Orchestrator accepts that dependency. Keep logical keys for resources the extension creates.

## Plan, update and hand off

Create the stack without auto-apply. For updates, retain the stack and state and replace the input list for that phase. Review a new plan for replacements, deletions, IAM, exposure and costs. Apply only after approval. Check job status and errors through completion.

Record the ref, Terraform version, object lists, dependencies, manual steps and available job results. For teardown, preserve the state and rollback inputs, identify retained resources and account for delayed Vault and key deletion. Verify key compartments separately after a Vault move. Never remove state entries to hide a failed deletion.
