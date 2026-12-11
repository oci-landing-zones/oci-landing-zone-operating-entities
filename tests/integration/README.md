# Live OCI integration tests for One-OE

Run the live Hub E suite manually from the Operating Entities checkout you want to test. The suite uses the Orchestrator `v2.4.1` tag ZIP and the checkout's blueprint JSON as variable files.

From a checkout of the [test harness](https://github.com/hrvolapeter/oci-terraform-testing), build the pinned version with Go 1.26.11 or newer.

```bash
git checkout --detach a573bac2ea5c13c9877c29384da99ddd374b04ec
go install ./cmd/oci-terraform-testing
```

Put the installed binary on your `PATH`. The suite also requires Terraform 1.5.7 and OCI CLI.

## Coverage

| Area | Expected behavior |
| --- | --- |
| IAM and role separation | IAM admins can update test policies in Prod and PreProd. Project admins can read their own policy, and attempts to update it are denied. Network admins, auditors, and tenancy security admins cannot update the Prod project policy. IAM admins and tenancy security admins cannot update the hub VCN. Tenancy security admins can read tenancy details. |
| Network administration | Network admins can update VCNs in the tagged hub, Prod, and PreProd network compartments. Auditors can read the Prod web NSG, and attempts to update it are denied. Network admins can update the Prod app NSG and list its rules. Landing zone security admins can view the Prod app NSG and list rules in both the tagged hub NSG and the Prod app NSG. Attempts by landing zone security admins to update the Prod app NSG are denied. |
| Project network permissions | Prod and PreProd project admins can read their own shared VCN and app subnet and update their own project NSG. Neither can update its shared VCN. Cross-environment VCN reads, app subnet reads, and NSG updates are denied in both directions. |
| Hub and Prod traffic | The public load balancer reaches private Prod web. Prod web reaches Prod app on TCP 80 and 443. Prod app reaches Prod data on TCP 1521. Prod web cannot reach app on 8080 or data on 1521. Prod app cannot reach data on 1522, and Prod data cannot initiate a connection to app on 443. |
| Prod and PreProd traffic | PreProd web can reach the load balancer's public endpoint on TCP 80. Direct connections from PreProd web to Prod app on TCP 80 and 443 and to Prod data on 1521 are denied. Prod web cannot connect directly to PreProd web on TCP 80. |

For each IAM denial, the temporary user must first succeed at an allowed operation. Each TCP denial requires a source timeout while the destination listener is reachable locally.

## Test against OCI

Use a dedicated test tenancy with Frankfurt (`eu-frankfurt-1`) as its home region. The operator needs permission to provision the blueprint, manage temporary Identity Domains users and API keys, and manage probe VMs, Run Command executions, and the temporary IAM grants. The suite creates four private `VM.Standard.E4.Flex` instances, the Hub E load balancer, and NAT gateways. These resources can incur charges.

Set `OCI_TEST_PROFILE` to a valid security-token profile. Export `OCI_TEST_TENANCY_OCID` and `OCI_TEST_IMAGE_OCID` (an Oracle Linux 9 x86 platform image with Python 3, Oracle Cloud Agent, and IMDSv2 support, compatible with `VM.Standard.E4.Flex`). The harness activates the Run Command grants before launching the tagged probes, then waits for them to acknowledge a readiness command. The live suite is skipped by default.

Orchestrator v2.4.1 references the retired Exadata `release-1.2.0` branch. Terraform resolves it during initialization even though this suite deploys no Exadata resources. In a shell dedicated to the test, expose the published Exadata `v1.2.0` tag under that branch name using a local mirror. The Orchestrator archive still downloads over HTTPS.

```bash
exadata_url=https://github.com/oci-landing-zones/terraform-oci-modules-exadata.git
exadata_git="$PWD/tests/integration/.local/exadata.git"
if [ ! -d "$exadata_git" ]; then
  mkdir -p "$(dirname "$exadata_git")"
  git clone --bare --single-branch --branch v1.2.0 "$exadata_url" "$exadata_git"
fi
git -C "$exadata_git" update-ref refs/heads/release-1.2.0 'refs/tags/v1.2.0^{commit}'
git -C "$exadata_git" symbolic-ref HEAD refs/heads/release-1.2.0
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0="url.file://$exadata_git.insteadOf"
export GIT_CONFIG_VALUE_0="$exadata_url"
```

```bash
oci session validate --profile "$OCI_TEST_PROFILE" --auth security_token
oci-terraform-testing validate tests/integration/one-oe-hub-e.test.hcl
OCI_AUTH=SecurityToken OCI_CONFIG_FILE_PROFILE="$OCI_TEST_PROFILE" \
  oci-terraform-testing plan tests/integration/one-oe-hub-e.test.hcl --include-skipped \
    --auth-mode security_token --auth-config-file "$HOME/.oci/config" \
    --auth-profile "$OCI_TEST_PROFILE" --auth-locked
```

Review the plan's budget operations and alert recipients from `oneoe_governance.json`. Run the suite from a machine that can reach the load balancer's public HTTP endpoint.

```bash
OCI_AUTH=SecurityToken OCI_CONFIG_FILE_PROFILE="$OCI_TEST_PROFILE" \
  oci-terraform-testing run tests/integration/one-oe-hub-e.test.hcl --include-skipped \
    --auth-mode security_token --auth-config-file "$HOME/.oci/config" \
    --auth-profile "$OCI_TEST_PROFILE" --auth-locked \
    --artifacts tests/integration/.local/results
```

The harness removes the probe VMs and temporary IAM resources before Terraform destroys Hub E. Verify the cleanup result and keep reports and recovery data private. If cleanup fails, set `workdir` to the retained fixture directory and resume with the same OCI profile.

```bash
OCI_AUTH=SecurityToken OCI_CONFIG_FILE_PROFILE="$OCI_TEST_PROFILE" \
  oci-terraform-testing resume "$workdir" \
    --auth-mode security_token --auth-config-file "$HOME/.oci/config" \
    --auth-profile "$OCI_TEST_PROFILE" --auth-locked
```
