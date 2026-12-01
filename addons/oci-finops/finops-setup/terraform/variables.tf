variable "tenancy_ocid" {
  type        = string
  description = "Tenancy ocid"
}

variable "adb_compartment_id" {
  type        = string
  description = "autonomous database compartment ocid"
}

variable "private_subnet_id" {
  type        = string
  description = "private subnet ocid"
}

variable "secret_ocid" {
  type        = string
  description = "OCI secret ocid"
}

variable "autonomous_database_license_model" {
  type        = string
  description = "Autonomous database licence type"
  default     = "LICENSE_INCLUDED"
}

variable "adw_display_name" {
  type        = string
  description = "ADW display name"
  default     = "FINOPS"
}

variable "adw_db_name" {
  type        = string
  description = "ADW database name"
  default     = "FINOPS"
}

variable "db_version" {
  type        = string
  description = "Database version."
  default     = "23ai"
}

variable "finops_dynamic_group_name" {
  type        = string
  description = "Finops dynamic groups name"
  default     = "FinOps-DG"
}

variable "enable_cost_governance_tags" {
  type        = bool
  default     = false
  description = "Add the six FinOps tags. Enable after creating the cost governance namespace and its tag definitions. Explicitly supplied tags apply in either mode."

  validation {
    condition     = var.enable_cost_governance_tags != null
    error_message = "enable_cost_governance_tags must be true or false; null is not supported."
  }
}

variable "defined_tags" {
  type        = map(string)
  default     = {}
  description = "Tags for the optional IAM resources. When automatic FinOps tagging is enabled, these also supply the common database tags. Every supplied namespace and key must already exist."
}

variable "database_defined_tags" {
  type        = map(string)
  default     = {}
  nullable    = false
  description = "Database-only tags. When automatic FinOps tagging is enabled, these override common tags and the database platform is finops."
}

variable "finops_policy_name" {
  type        = string
  description = "Finops policy name"
  default     = "FinOps-policy"
}

variable "create_policy" {
  type        = bool
  default     = false
  description = "Whether to create dynamic group and policy or not"
}

variable "nsg_id" {
  description = "nsg ocid"
}
