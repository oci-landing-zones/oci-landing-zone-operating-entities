# Manual One-OE Terraform tests

Run the live Hub E suite manually from the Operating Entities checkout you want to test. It uses that checkout's blueprint JSON and fetches the pinned Orchestrator v2.4.1 archive over HTTPS.

From a checkout of the [test harness](https://github.com/hrvolapeter/oci-terraform-testing), build the pinned version with Go 1.26.11 or newer.

```bash
git checkout --detach 607cfe0181ff630d41c354e4986fc1d1a8afdcce
go install ./cmd/oci-terraform-testing
```

Put the installed binary on your `PATH`. The suite also requires Terraform 1.5.7 and OCI CLI.

## Coverage

| Area | Expected behavior |
| --- | --- |
| IAM and role separation | IAM admins can update the test project policy. Network admins can update the tagged hub VCN. Auditors can read a project NSG. Tenancy security admins can read tenancy details. Policy updates are denied to network admins, auditors, and security admins. Auditors cannot update the project NSG, and tenancy security admins cannot update the hub VCN. |
| Project network permissions | Prod and PreProd project admins can read their own environment VCN and update their own project NSG. Cross-environment VCN reads and NSG updates are denied in both directions. The Prod project admin cannot update the shared Prod VCN. |
| Object Storage | Both project admins can download their own environment's canary. Reads across environments and deletion of each admin's own canary are denied. |
| Hub and Prod traffic | The public load balancer reaches the private Prod web tier. Prod web reaches the app VM on TCP 80 and 443, and Prod app reaches the data-tier VM on TCP 1521. Prod web cannot reach app TCP 8080 or bypass the app to reach the data-tier VM. |
| PreProd traffic | A private PreProd probe can reach the load balancer's public endpoint. The same probe cannot connect directly to the private Prod app or data-tier VMs. |

Each IAM denial uses a temporary user whose allowed operation succeeds first. For Object Storage denials, the operator also verifies the target object's contents before and after the check. Terraform applies the Hub E blueprint once. The harness resolves the asserted placements from the outputs and uses OCI APIs to create the private VMs, their listeners and the private canary buckets. A TCP denial requires a source timeout and destination listener evidence spanning the attempt.

## Test against OCI

Use a dedicated test tenancy with Frankfurt (`eu-frankfurt-1`) as its home region. The operator needs permission to provision the fixture, manage temporary Identity Domains users and their API keys, and submit, read, and cancel OCI Compute Instance Run Commands. The suite creates four private `VM.Standard.E4.Flex` instances, two private buckets, the Hub E load balancer, and NAT gateways. These resources can incur charges.

Set `OCI_TEST_PROFILE` to a valid security-token profile. Export `OCI_TEST_TENANCY_OCID` and `OCI_TEST_IMAGE_OCID` (an Oracle Linux 9 x86 platform image with Python 3, Oracle Cloud Agent, and IMDSv2 support, compatible with `VM.Standard.E4.Flex`). The harness grants instances in the new test project compartments access to their own commands before launching the VMs with the Run Command plugin enabled. OCI IAM may take time to propagate that grant. The live suite is skipped by default.

Orchestrator v2.4.1 references the retired Exadata `release-1.2.0` branch. Terraform resolves it during initialization even though this suite deploys no Exadata resources. In a shell dedicated to the test, expose the published Exadata `v1.2.0` tag under that branch name using a local mirror. The Orchestrator archive still downloads over HTTPS.

```bash
exadata_url=https://github.com/oci-landing-zones/terraform-oci-modules-exadata.git
exadata_git="$PWD/tests/terraform/.local/exadata.git"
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
oci-terraform-testing validate tests/terraform/one-oe-hub-e.test.hcl
OCI_AUTH=SecurityToken OCI_CONFIG_FILE_PROFILE="$OCI_TEST_PROFILE" \
  oci-terraform-testing plan tests/terraform/one-oe-hub-e.test.hcl --include-skipped \
    --auth-mode security_token --auth-config-file "$HOME/.oci/config" \
    --auth-profile "$OCI_TEST_PROFILE" --auth-locked
```

Review the plan's budget operations and alert recipients from `oneoe_governance.json`. Run the suite from a machine that can reach the load balancer's public HTTP endpoint.

```bash
OCI_AUTH=SecurityToken OCI_CONFIG_FILE_PROFILE="$OCI_TEST_PROFILE" \
  oci-terraform-testing run tests/terraform/one-oe-hub-e.test.hcl --include-skipped \
    --auth-mode security_token --auth-config-file "$HOME/.oci/config" \
    --auth-profile "$OCI_TEST_PROFILE" --auth-locked \
    --artifacts tests/terraform/.local/results
```

The harness removes the run-owned VMs, canaries and temporary IAM resources before Terraform destroys Hub E. Verify the cleanup result and keep reports, recovery data and retained workdirs private. An incomplete cleanup retains the Hub E deployment until the harness verifies that its temporary resources are gone. If cleanup fails, set `workdir` to the retained fixture directory and resume with the same OCI profile.

```bash
OCI_AUTH=SecurityToken OCI_CONFIG_FILE_PROFILE="$OCI_TEST_PROFILE" \
  oci-terraform-testing resume "$workdir" \
    --auth-mode security_token --auth-config-file "$HOME/.oci/config" \
    --auth-profile "$OCI_TEST_PROFILE" --auth-locked
```
