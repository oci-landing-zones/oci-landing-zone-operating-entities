data "oci_objectstorage_namespace" "canary" {
  compartment_id = var.tenancy_ocid
}

resource "oci_objectstorage_bucket" "canary" {
  for_each = toset(["prod", "preprod"])

  compartment_id = module.orchestrator.iam_resources.compartments["CMP-LZ-${upper(each.key)}-PROJ1-KEY"].id
  namespace      = data.oci_objectstorage_namespace.canary.namespace
  name           = "hub-e-${each.key}-canary-${var.probe_run_id}"
  access_type    = "NoPublicAccess"
  defined_tags   = local.project_defined_tags[each.key]
}

resource "oci_objectstorage_object" "canary" {
  for_each = oci_objectstorage_bucket.canary

  namespace    = each.value.namespace
  bucket       = each.value.name
  object       = "boundary-canary.txt"
  content      = "hub-e-${each.key}-${var.probe_run_id}"
  content_type = "text/plain"
}

output "canary_namespace" {
  value = data.oci_objectstorage_namespace.canary.namespace
}

output "canary_buckets" {
  value = { for environment, object in oci_objectstorage_object.canary : environment => object.bucket }
}
