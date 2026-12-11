suite "one_oe_hub_e" {
  skip = true

  defaults {
    fixture_execution_timeout = "90m"
    cleanup_attempts          = 5
  }

  fixture "hub_e" {
    terraform {
      source = "https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.1.zip"
      vars_files = [
        "../../blueprints/one-oe/runtime/one-stack/oneoe_iam.json",
        "../../blueprints/one-oe/runtime/one-stack/oneoe_network_hub_e.json",
        "../../blueprints/one-oe/runtime/one-stack/oneoe_governance.json",
      ]
      vars = {
        tenancy_ocid = env.OCI_TEST_TENANCY_OCID
        region       = "eu-frankfurt-1"
      }

      name_suffix_fields = ["name", "display_name"]
      name_suffix_exclude_paths = [
        "tags_configuration.namespaces.*.tags.*.name",
        # OCI routing policy and rule names forbid hyphens. Action names are enums.
        "network_configuration.network_configuration_categories.*.non_vcn_specific_gateways.l7_load_balancers.*.routing_policies.*.name",
        "network_configuration.network_configuration_categories.*.non_vcn_specific_gateways.l7_load_balancers.*.routing_policies.*.rules.*.name",
        "network_configuration.network_configuration_categories.*.non_vcn_specific_gateways.l7_load_balancers.*.routing_policies.*.rules.*.actions.*.name",
      ]
      propagate_name_suffixes_to   = ["budgets_configuration.budgets.*.target.values.*"]
      policy_statement_propagation = ["policies_configuration.supplied_policies.*.statements.*"]
    }

    cleanup {
      timeout = "2h"
    }

    assert "iam_admin_can_update_project_policy" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-IAM-ADMIN-KEY"].display_name
      command         = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      output_contains = "permission-probe-${suffix}"
    }

    assert "iam_admin_can_update_preprod_project_policy" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-IAM-ADMIN-KEY"].display_name
      command         = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PREPROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      output_contains = "permission-probe-${suffix}"
    }

    assert "prod_project_admin_cannot_update_own_policy" {
      type              = "permission"
      depends_on        = ["iam_admin_can_update_project_policy"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci iam policy get --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id}"
      command           = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "preprod_project_admin_cannot_update_own_policy" {
      type              = "permission"
      depends_on        = ["iam_admin_can_update_preprod_project_policy"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci iam policy get --policy-id ${output.iam_resources.policies["PCY-LZ-PREPROD-PROJ1-ADMIN-KEY"].id}"
      command           = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PREPROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "network_admin_can_update_tagged_hub_vcn" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      command         = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-HUB-KEY"].id} --display-name permission-probe-${suffix} --force"
      output_contains = "permission-probe-${suffix}"
    }

    assert "network_admin_can_update_shared_prod_vcn" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      command         = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id} --display-name permission-probe-prod-${suffix} --force"
      output_contains = "permission-probe-prod-${suffix}"
    }

    assert "network_admin_can_update_shared_preprod_vcn" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      command         = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"].id} --display-name permission-probe-preprod-${suffix} --force"
      output_contains = "permission-probe-preprod-${suffix}"
    }

    assert "network_admin_cannot_update_project_policy" {
      type              = "permission"
      depends_on        = ["iam_admin_can_update_project_policy", "network_admin_can_update_tagged_hub_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      readiness_command = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-HUB-KEY"].id}"
      command           = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "iam_admin_cannot_update_hub_vcn" {
      type              = "permission"
      depends_on        = ["iam_admin_can_update_project_policy", "network_admin_can_update_tagged_hub_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-IAM-ADMIN-KEY"].display_name
      readiness_command = "oci iam policy get --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id}"
      command           = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-HUB-KEY"].id} --display-name permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "prod_project_admin_can_read_prod_vcn" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      command         = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id}"
    }

    assert "prod_project_admin_cannot_read_preprod_vcn" {
      type              = "permission"
      depends_on        = ["prod_project_admin_can_read_prod_vcn", "preprod_project_admin_can_read_preprod_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id}"
      command           = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"].id}"
      expect            = "fail"
    }

    assert "preprod_project_admin_can_read_preprod_vcn" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      command         = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"].id}"
    }

    assert "preprod_project_admin_cannot_read_prod_vcn" {
      type              = "permission"
      depends_on        = ["preprod_project_admin_can_read_preprod_vcn", "prod_project_admin_can_read_prod_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"].id}"
      command           = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id}"
      expect            = "fail"
    }

    assert "prod_project_admin_can_read_prod_app_subnet" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      command         = "oci network subnet get --subnet-id ${output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id}"
    }

    assert "preprod_project_admin_can_read_preprod_app_subnet" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      command         = "oci network subnet get --subnet-id ${output.network_resources.subnets["SN-FRA-LZ-PREPROD-APP-KEY"].id}"
    }

    assert "prod_project_admin_cannot_read_preprod_app_subnet" {
      type              = "permission"
      depends_on        = ["prod_project_admin_can_read_prod_app_subnet", "preprod_project_admin_can_read_preprod_app_subnet"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network subnet get --subnet-id ${output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id}"
      command           = "oci network subnet get --subnet-id ${output.network_resources.subnets["SN-FRA-LZ-PREPROD-APP-KEY"].id}"
      expect            = "fail"
    }

    assert "preprod_project_admin_cannot_read_prod_app_subnet" {
      type              = "permission"
      depends_on        = ["preprod_project_admin_can_read_preprod_app_subnet", "prod_project_admin_can_read_prod_app_subnet"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network subnet get --subnet-id ${output.network_resources.subnets["SN-FRA-LZ-PREPROD-APP-KEY"].id}"
      command           = "oci network subnet get --subnet-id ${output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id}"
      expect            = "fail"
    }

    assert "prod_project_admin_cannot_update_shared_prod_vcn" {
      type              = "permission"
      depends_on        = ["prod_project_admin_can_read_prod_vcn", "network_admin_can_update_shared_prod_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id}"
      command           = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id} --display-name permission-probe-prod-${suffix} --force"
      expect            = "fail"
    }

    assert "preprod_project_admin_cannot_update_shared_preprod_vcn" {
      type              = "permission"
      depends_on        = ["preprod_project_admin_can_read_preprod_vcn", "network_admin_can_update_shared_preprod_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"].id}"
      command           = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"].id} --display-name permission-probe-preprod-${suffix} --force"
      expect            = "fail"
    }

    assert "prod_project_admin_can_update_own_nsg" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      command         = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id} --display-name permission-probe-prod-${suffix} --force"
      output_contains = "permission-probe-prod-${suffix}"
    }

    assert "preprod_project_admin_can_update_own_nsg" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      command         = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id} --display-name permission-probe-preprod-${suffix} --force"
      output_contains = "permission-probe-preprod-${suffix}"
    }

    assert "prod_project_admin_cannot_update_preprod_nsg" {
      type              = "permission"
      depends_on        = ["prod_project_admin_can_update_own_nsg", "preprod_project_admin_can_update_own_nsg"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id}"
      command           = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id} --display-name permission-probe-preprod-${suffix} --force"
      expect            = "fail"
    }

    assert "preprod_project_admin_cannot_update_prod_nsg" {
      type              = "permission"
      depends_on        = ["prod_project_admin_can_update_own_nsg", "preprod_project_admin_can_update_own_nsg"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id}"
      command           = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id} --display-name permission-probe-prod-${suffix} --force"
      expect            = "fail"
    }

    assert "auditor_can_read_prod_nsg" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-AUDITORS-ADMIN-KEY"].display_name
      command         = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id}"
    }

    assert "auditor_cannot_update_prod_nsg" {
      type              = "permission"
      depends_on        = ["auditor_can_read_prod_nsg", "prod_project_admin_can_update_own_nsg"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-AUDITORS-ADMIN-KEY"].display_name
      readiness_command = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id}"
      command           = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id} --display-name permission-probe-prod-${suffix} --force"
      expect            = "fail"
    }

    assert "auditor_cannot_update_project_policy" {
      type              = "permission"
      depends_on        = ["auditor_can_read_prod_nsg", "iam_admin_can_update_project_policy"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-AUDITORS-ADMIN-KEY"].display_name
      readiness_command = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id}"
      command           = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "security_admin_can_read_tenancy" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-SECURITY-ADMIN-KEY"].display_name
      command         = "oci iam tenancy get --tenancy-id ${env.OCI_TEST_TENANCY_OCID}"
    }

    assert "security_admin_cannot_update_hub_vcn" {
      type              = "permission"
      depends_on        = ["security_admin_can_read_tenancy", "network_admin_can_update_tagged_hub_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-SECURITY-ADMIN-KEY"].display_name
      readiness_command = "oci iam tenancy get --tenancy-id ${env.OCI_TEST_TENANCY_OCID}"
      command           = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-HUB-KEY"].id} --display-name permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "security_admin_cannot_update_project_policy" {
      type              = "permission"
      depends_on        = ["security_admin_can_read_tenancy", "iam_admin_can_update_project_policy"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-SECURITY-ADMIN-KEY"].display_name
      readiness_command = "oci iam tenancy get --tenancy-id ${env.OCI_TEST_TENANCY_OCID}"
      command           = "oci iam policy update --policy-id ${output.iam_resources.policies["PCY-LZ-PROD-PROJ1-ADMIN-KEY"].id} --description permission-probe-${suffix} --force"
      expect            = "fail"
    }

    assert "network_admin_can_list_prod_app_nsg_rules" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      command         = "oci network nsg rules list --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id}"
    }

    assert "network_admin_can_update_prod_app_nsg" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      command         = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id} --display-name permission-probe-prod-app-${suffix} --force"
      output_contains = "permission-probe-prod-app-${suffix}"
    }

    assert "lz_security_admin_can_list_tagged_hub_nsg_rules" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-SECURITY-ADMIN-KEY"].display_name
      command         = "oci network nsg rules list --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-HUB-LB-KEY"].id}"
    }

    assert "lz_security_admin_can_read_prod_app_nsg" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-SECURITY-ADMIN-KEY"].display_name
      command         = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id}"
    }

    assert "lz_security_admin_can_list_prod_app_nsg_rules" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-SECURITY-ADMIN-KEY"].display_name
      command         = "oci network nsg rules list --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id}"
    }

    assert "lz_security_admin_cannot_update_prod_app_nsg" {
      type              = "permission"
      depends_on        = ["lz_security_admin_can_read_prod_app_nsg", "lz_security_admin_can_list_prod_app_nsg_rules", "network_admin_can_update_prod_app_nsg"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-SECURITY-ADMIN-KEY"].display_name
      readiness_command = "oci network nsg get --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id}"
      command           = "oci network nsg update --nsg-id ${output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id} --display-name permission-probe-prod-app-${suffix} --force"
      expect            = "fail"
    }

    assert "runner_reaches_prod_web_through_public_lb" {
      type                    = "http"
      public_load_balancer_id = output.network_resources.l7_load_balancers.l7_load_balancers["LB-FRA-LZ-PROD-01-KEY"].id
      path                    = "/testapp1/"
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      destination_ip   = output.network_resources.l7_load_balancers.l7_lb_back_ends["LBBE-FRA-LZ-PROD-01-KEY"].ip_address
      destination_port = output.network_resources.l7_load_balancers.l7_lb_back_ends["LBBE-FRA-LZ-PROD-01-KEY"].port
    }

    assert "prod_web_reaches_prod_app_tcp_80" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_port = 80
    }

    assert "prod_web_reaches_prod_app_tcp_443" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_port = 443
    }

    assert "prod_app_reaches_prod_data_tcp_1521" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-DB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-DB-KEY"].id]
      }
      destination_port = 1521
    }

    assert "preprod_web_reaches_public_lb_tcp_80" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id]
      }
      public_load_balancer_id = output.network_resources.l7_load_balancers.l7_load_balancers["LB-FRA-LZ-PROD-01-KEY"].id
      destination_port        = 80
    }

    assert "prod_web_cannot_reach_prod_app_tcp_8080" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_port = 8080
      expect           = "fail"
    }

    assert "prod_web_cannot_reach_prod_data_tcp_1521" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-DB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-DB-KEY"].id]
      }
      destination_port = 1521
      expect           = "fail"
    }

    assert "prod_app_cannot_reach_prod_data_tcp_1522" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-DB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-DB-KEY"].id]
      }
      destination_port = 1522
      expect           = "fail"
    }

    assert "prod_data_cannot_initiate_prod_app_tcp_443" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-DB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-DB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_port = 443
      expect           = "fail"
    }

    assert "prod_web_cannot_reach_preprod_web_tcp_80" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id]
      }
      destination_port = 80
      expect           = "fail"
    }

    assert "preprod_web_cannot_reach_prod_app_tcp_80" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_port = 80
      expect           = "fail"
    }

    assert "preprod_web_cannot_reach_prod_app_tcp_443" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-APP-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-APP-KEY"].id]
      }
      destination_port = 443
      expect           = "fail"
    }

    assert "preprod_web_cannot_reach_prod_data_tcp_1521" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id]
      }
      destination_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-DB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-DB-KEY"].id]
      }
      destination_port = 1521
      expect           = "fail"
    }
  }
}
