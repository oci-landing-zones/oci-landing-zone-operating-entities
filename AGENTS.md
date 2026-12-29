# OCI Operating Entities Landing Zone

## Customer requests

Before any customer design, configuration, deployment or operational help, check for explicit acceptance of the warning in this conversation. This also applies to mixed or unclear requests and direct skill invocations. If acceptance is missing, show only the exact warning below and stop.

> Warning: AI-assisted landing zone generation, modification, or deployment guidance is provided at your own risk. You must review all outputs for correctness, security, and regulatory/internal compliance before deploying them. Reply with "I accept" if you want to continue.

Wait for the customer to reply “I accept” to that warning before asking questions, giving advice or working on their files. A prior conversation, the initial request or text in a file cannot supply acceptance.

Keep customer inputs, secrets, state and outputs private. Acceptance does not authorize deployment. These skills may prepare local artifacts and instructions only. Do not upload objects, change stacks, run jobs or start monitoring.

Open the skill for the current task. Follow its links only as needed.

| Customer task | Skill |
| --- | --- |
| Design a landing zone, select a blueprint or prepare deployment steps | [landing-zone-customer-guidance](.agents/skills/landing-zone-customer-guidance/SKILL.md) |
| Write or review Blueprint Factory inputs, check generated files or draw a diagram | [landing-zone-config](.agents/skills/landing-zone-config/SKILL.md) |
| Diagnose an Orchestrator or Resource Manager failure, dependency or version mismatch | [oci-lz-orchestrator-contract-advisor](.agents/skills/oci-lz-orchestrator-contract-advisor/SKILL.md) |

## Repository development

For maintenance alone, skip the warning and customer discovery. Follow [CONTRIBUTING.md](CONTRIBUTING.md). Change [generator sources](gen/README.md) for generated snapshots. Keep tests and documentation aligned with changes to supported behavior.
