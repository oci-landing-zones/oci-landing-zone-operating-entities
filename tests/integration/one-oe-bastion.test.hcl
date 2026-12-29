suite "one_oe_bastion" {
  defaults {
    region                    = "eu-frankfurt-1"
    fixture_execution_timeout = "90m"
    cleanup_attempts          = 5
  }

  fixture "bastion_becomes_active" {
    terraform {
      source     = "https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip"
      vars_files = ["one-oe-bastion.jsonnet"]
      vars = {
        tenancy_ocid = env.OCI_TEST_TENANCY_OCID
      }
      name_suffix_fields = ["name", "display_name"]
      name_suffix_exclude_paths = [
        "bastions_configuration.bastions.*.name",
        "tags_configuration.namespaces.*.tags.*.name",
        # OCI forbids hyphens in routing policy and rule names. Action names are enums.
        "network_configuration.network_configuration_categories.*.non_vcn_specific_gateways.l7_load_balancers.*.routing_policies.*.name",
        "network_configuration.network_configuration_categories.*.non_vcn_specific_gateways.l7_load_balancers.*.routing_policies.*.rules.*.name",
        "network_configuration.network_configuration_categories.*.non_vcn_specific_gateways.l7_load_balancers.*.routing_policies.*.rules.*.actions.*.name",
      ]
      policy_statement_propagation = ["policies_configuration.supplied_policies.*.statements.*"]
    }

    assert "oci_reports_bastion_active" {
      type            = "oci_cli"
      command = <<-EOT
        oci bastion bastion get --bastion-id ${output.security_resources.bastions["BASTION-FRA-LZ-HUB-KEY"].id} --query 'data."lifecycle-state" == `"ACTIVE"`'
      EOT
      output_contains = "true"
    }

    cleanup {
      timeout = "2h"
    }
  }
}
