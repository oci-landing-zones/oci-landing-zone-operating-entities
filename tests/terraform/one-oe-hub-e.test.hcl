suite "one_oe_hub_e" {
  skip = true

  defaults {
    fixture_execution_timeout = "90m"
    cleanup_attempts          = 5
  }

  fixture "hub_e" {
    terraform {
      source              = "builtin:oci-landing-zone"
      orchestrator_source = "https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/fdd9c71316462cb08ca4f8db61601f423c1f7e3c.zip//terraform-oci-modules-orchestrator-fdd9c71316462cb08ca4f8db61601f423c1f7e3c"
      vars_files = [
        "../../blueprints/one-oe/runtime/one-stack/oneoe_iam.json",
        "../../blueprints/one-oe/runtime/one-stack/oneoe_network_hub_e.json",
        "../../blueprints/one-oe/runtime/one-stack/oneoe_governance.json",
      ]
      vars = {
        tenancy_ocid      = env.OCI_TEST_TENANCY_OCID
        region            = "eu-frankfurt-1"
        load_balancer_key = "LB-FRA-LZ-PROD-01-KEY"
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

    assert "network_admin_can_update_tagged_hub_vcn" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-NETWORK-ADMIN-KEY"].display_name
      command         = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-HUB-KEY"].id} --display-name permission-probe-${suffix} --force"
      output_contains = "permission-probe-${suffix}"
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

    assert "prod_project_admin_cannot_update_shared_prod_vcn" {
      type              = "permission"
      depends_on        = ["prod_project_admin_can_read_prod_vcn", "network_admin_can_update_tagged_hub_vcn"]
      identity_domain   = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group             = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      readiness_command = "oci network vcn get --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id}"
      command           = "oci network vcn update --vcn-id ${output.network_resources.vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"].id} --display-name permission-probe-${suffix} --force"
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

    assert "prod_project_admin_can_read_prod_canary" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      object_storage = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        operation      = "read"
      }
    }

    assert "preprod_project_admin_can_read_preprod_canary" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      object_storage = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        operation      = "read"
      }
    }

    assert "prod_project_admin_cannot_read_preprod_canary" {
      type            = "permission"
      depends_on      = ["prod_project_admin_can_read_prod_canary", "preprod_project_admin_can_read_preprod_canary"]
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      expect          = "fail"
      object_storage = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        operation      = "read"
      }
      readiness_canary_compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
    }

    assert "preprod_project_admin_cannot_read_prod_canary" {
      type            = "permission"
      depends_on      = ["prod_project_admin_can_read_prod_canary", "preprod_project_admin_can_read_preprod_canary"]
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      expect          = "fail"
      object_storage = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        operation      = "read"
      }
      readiness_canary_compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
    }

    assert "prod_project_admin_cannot_delete_own_canary" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PROD-PROJ1-ADMIN-KEY"].display_name
      expect          = "fail"
      object_storage = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        operation      = "delete"
      }
    }

    assert "preprod_project_admin_cannot_delete_own_canary" {
      type            = "permission"
      identity_domain = output.iam_resources.identity_domains["COMMON-DOMAIN"].id
      group           = output.iam_resources.identity_domain_groups["GRP-LZ-PREPROD-PROJ1-ADMIN-KEY"].display_name
      expect          = "fail"
      object_storage = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        operation      = "delete"
      }
    }

    assert "hub_load_balancer_reaches_prod_web" {
      type            = "http"
      url             = "http://${output.load_balancer_ip}/testapp1/"
      expected_status = 200
      body_contains   = "hub-e-web-${suffix}"
      backend_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PROD-PROJ1-WEB-KEY"].id]
      }
      backend_ip   = output.network_resources.l7_load_balancers.l7_lb_back_ends["LBBE-FRA-LZ-PROD-01-KEY"].ip_address
      backend_port = output.network_resources.l7_load_balancers.l7_lb_back_ends["LBBE-FRA-LZ-PROD-01-KEY"].port
      timeout      = "5s"

      retry {
        timeout  = "5m"
        interval = "10s"
      }
    }

    assert "prod_web_reaches_app_on_tcp_80" {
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
      timeout          = "5s"

      retry {
        timeout  = "35m"
        interval = "15s"
      }
    }

    assert "prod_web_reaches_app_on_tcp_443" {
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
      timeout          = "5s"

      retry {
        timeout  = "12m"
        interval = "15s"
      }
    }

    assert "prod_app_reaches_data_on_tcp_1521" {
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
      timeout          = "5s"

      retry {
        timeout  = "12m"
        interval = "15s"
      }
    }

    assert "preprod_web_reaches_public_hub_on_tcp_80" {
      type = "tcp"
      source_endpoint = {
        compartment_id = output.iam_resources.compartments["CMP-LZ-PREPROD-PROJ1-KEY"].id
        subnet_id      = output.network_resources.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].id
        nsg_ids        = [output.network_resources.network_security_groups["NSG-FRA-LZ-PREPROD-PROJ1-WEB-KEY"].id]
      }
      host    = output.load_balancer_ip
      port    = 80
      timeout = "5s"

      retry {
        timeout  = "12m"
        interval = "15s"
      }
    }

    assert "prod_web_cannot_reach_app_on_tcp_8080" {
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
      timeout          = "5s"
      expect           = "fail"
      expect_error     = "timeout"
    }

    assert "prod_web_cannot_bypass_app_to_reach_data" {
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
      timeout          = "5s"
      expect           = "fail"
      expect_error     = "timeout"
    }

    assert "preprod_web_cannot_reach_prod_app" {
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
      timeout          = "5s"
      expect           = "fail"
      expect_error     = "timeout"
    }

    assert "preprod_web_cannot_reach_prod_data" {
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
      timeout          = "5s"
      expect           = "fail"
      expect_error     = "timeout"
    }
  }
}
