terraform {
  required_providers {
    oci = {
      source = "oracle/oci"
    }
  }
}

variable "tenancy_ocid" {
  type = string
}

variable "region" {
  type = string
}

variable "compartments_configuration" {
  type = any
}

variable "policies_configuration" {
  type = any
}

variable "identity_domains_configuration" {
  type = any
}

variable "identity_domain_groups_configuration" {
  type = any
}

variable "network_configuration" {
  type = any
}

variable "tags_configuration" {
  type = any
}

variable "budgets_configuration" {
  type = any
}

locals {
  project_environments = var.compartments_configuration.compartments["CMP-LANDINGZONE-KEY"].children
  project_defined_tags = {
    for env in ["PROD", "PREPROD"] : lower(env) => (
      local.project_environments["CMP-LZ-${env}-KEY"].children["CMP-LZ-${env}-PROJECTS-KEY"].children["CMP-LZ-${env}-PROJ1-KEY"].defined_tags
    )
  }
}

module "orchestrator" {
  source = "https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/fdd9c71316462cb08ca4f8db61601f423c1f7e3c.zip//terraform-oci-modules-orchestrator-fdd9c71316462cb08ca4f8db61601f423c1f7e3c"

  tenancy_ocid                         = var.tenancy_ocid
  region                               = var.region
  compartments_configuration           = var.compartments_configuration
  policies_configuration               = var.policies_configuration
  identity_domains_configuration       = var.identity_domains_configuration
  identity_domain_groups_configuration = var.identity_domain_groups_configuration
  network_configuration                = var.network_configuration
  tags_configuration                   = var.tags_configuration
  budgets_configuration                = var.budgets_configuration
}

output "iam_resources" {
  value = module.orchestrator.iam_resources
}

output "network_resources" {
  value = module.orchestrator.network_resources
}
