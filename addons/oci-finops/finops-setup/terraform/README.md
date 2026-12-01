# Autonomous Database Deployment via Terraform
This folder contains a reference Terraform script to provision the **Autonomous Database (ADB) with Private Endpoint** used by the FinOps platform.

Use the **compartment**, **VCN**, and **subnet OCIDs** that were previously created as part of your OCI Landing Zone deployment.
Rename the **terraform.tfvars.example** to **terraform.tfvars** and input the required values.
Run the following terraform commands to create the resources. 

The default value for the variable **adw_db_name** in the terraform code is **FINOPS**. 
If you already have a DB with that name in your tenancy please give a different name.

The default value for the variable **create_policy** is **false**.

Automatic FinOps tags are optional and default to disabled. Deploy the `tagns-lz-cost-governance` namespace and its six definitions before enabling automatic tags with `enable_cost_governance_tags = true`.

Generate the IAM, network and ADB inputs from the same landing zone design. Place the resulting `finops_adb.auto.tfvars.json` beside this Terraform configuration and supply the remaining variables in `terraform.tfvars`. Leave `enable_cost_governance_tags`, `defined_tags` and `database_defined_tags` unset in `terraform.tfvars` to use the generated values. [Generate inputs with the customer’s tag settings](../README.md#apply-customer-tag-mappings-consistently)

With automatic tagging disabled, `defined_tags` applies to the optional IAM resources. Set `database_defined_tags` to tag the database separately. With automatic tagging enabled, the database inherits the common tags, takes any overrides from `database_defined_tags`, and uses `finops` as its platform.

```
terraform init
terraform plan
terraform apply -auto-approve
```


> [!NOTE] 
> Instance Principal access for the ADB to fetch FOCUS reports is already handled through dynamic group and policy configurations included in the OCI Landing Zone IAM setup.  
> As these policies are already provisioned, make sure the variable `create_policy` remains set to `false` (which is the default).

For policy details, refer to [`policies.md`](/addons/oci-finops/finops-setup/policies.md).
