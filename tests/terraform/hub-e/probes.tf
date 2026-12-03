variable "probe_availability_domain" {
  type = string
}

variable "probe_image_ocid" {
  type = string
}

variable "probe_run_id" {
  type = string
}

locals {
  network_categories = var.network_configuration.network_configuration_categories
  prod_vcn           = local.network_categories["1-prod"].vcns["VCN-FRA-LZ-PROD-PROJECTS-KEY"]
  preprod_vcn        = local.network_categories["2-preprod"].vcns["VCN-FRA-LZ-PREPROD-PROJECTS-KEY"]
  hub_lb_catalog     = local.network_categories["0-shared"].non_vcn_specific_gateways.l7_load_balancers["LB-FRA-LZ-PROD-01-KEY"]
  hub_load_balancer  = module.orchestrator.network_resources.l7_load_balancers.l7_load_balancers["LB-FRA-LZ-PROD-01-KEY"]

  app_ip = cidrhost(local.prod_vcn.subnets["SN-FRA-LZ-PROD-APP-KEY"].cidr_block, 10)
  db_ip  = cidrhost(local.prod_vcn.subnets["SN-FRA-LZ-PROD-DB-KEY"].cidr_block, 10)
  web_ip = local.hub_lb_catalog.backend_sets["LBBKST-FRA-LZ-PROD-01-KEY"].backends["LBBE-FRA-LZ-PROD-01-KEY"].ip_address

  hub_lb_ip = one(flatten([
    for lb in data.oci_load_balancer_load_balancers.hub.load_balancers : [
      for address in lb.ip_address_details : address.ip_address if address.is_public
    ]
  ]))

  guests = {
    app     = { environment = "PROD", tier = "APP", ip = local.app_ip }
    db      = { environment = "PROD", tier = "DB", ip = local.db_ip }
    web     = { environment = "PROD", tier = "WEB", ip = local.web_ip }
    preprod = { environment = "PREPROD", tier = "WEB", ip = cidrhost(local.preprod_vcn.subnets["SN-FRA-LZ-PREPROD-WEB-KEY"].cidr_block, 10) }
  }
}

resource "oci_core_instance" "probe" {
  for_each = local.guests

  availability_domain  = var.probe_availability_domain
  compartment_id       = module.orchestrator.iam_resources.compartments["CMP-LZ-${each.value.environment}-PROJ1-KEY"].id
  display_name         = "hub-e-${each.key}-probe-${var.probe_run_id}"
  shape                = "VM.Standard.E4.Flex"
  preserve_boot_volume = false
  defined_tags         = local.project_defined_tags[lower(each.value.environment)]

  shape_config {
    ocpus         = 1
    memory_in_gbs = 4
  }

  source_details {
    source_type = "image"
    source_id   = var.probe_image_ocid
  }

  create_vnic_details {
    assign_public_ip = false
    private_ip       = each.value.ip
    subnet_id        = module.orchestrator.network_resources.subnets["SN-FRA-LZ-${each.value.environment}-${each.value.tier}-KEY"].id
    nsg_ids          = [module.orchestrator.network_resources.network_security_groups["NSG-FRA-LZ-${each.value.environment}-PROJ1-${each.value.tier}-KEY"].id]
  }

  instance_options {
    are_legacy_imds_endpoints_disabled = true
  }

  metadata = {
    user_data = base64encode(templatefile("${path.module}/guest.sh.tftpl", {
      role   = each.key
      run_id = var.probe_run_id
      app_ip = local.app_ip
      db_ip  = local.db_ip
      # Terraform can render user data after a partial cleanup removes the load balancer.
      lb_ip = local.hub_lb_ip == null ? "" : local.hub_lb_ip
    }))
  }
}

data "oci_load_balancer_load_balancers" "hub" {
  compartment_id = local.hub_load_balancer.compartment_id

  filter {
    name   = "id"
    values = [local.hub_load_balancer.id]
  }
}

output "hub_load_balancer_ip" {
  value = local.hub_lb_ip
}

output "probe_instance_ids" {
  value = { for role, instance in oci_core_instance.probe : role => instance.id }
}
