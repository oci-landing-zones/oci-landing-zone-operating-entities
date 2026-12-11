# Run with Terraform CLI <!-- omit from toc -->

## **Table of Contents** <!-- omit from toc -->
- [**1 Setup Terraform Authentication**](#1-setup-terraform-authentication)
- [**2 Clone this Git repo to your Machine**](#2-clone-this-git-repo-to-your-machine)
- [**3 Clone the orchestrator Git repo to your Machine**](#3-clone-the-orchestrator-git-repo-to-your-machine)
- [**4 Change the Directory to the Terraform Orchestrator Module**](#4-change-the-directory-to-the-terraform-orchestrator-module)
- [**5 Run ```terraform init```**](#5-run-terraform-init)
- [**6 Run ```terraform plan```**](#6-run-terraform-plan)
- [**7 Run ```terraform apply```**](#7-run-terraform-apply)




### **1 Setup Terraform Authentication**
For authenticating against the OCI tenancy terraform execute the following [instructions](/commons/content/terraform_authentication.md).
### **2 Clone this Git repo to your Machine**
```
git clone git@github.com:oci-landing-zones/oci-landing-zone-operating-entities.git
```
### **3 Clone the orchestrator Git repo to your Machine**
Clone the latest released Orchestrator version:
```
git clone --branch v2.4.2 git@github.com:oci-landing-zones/terraform-oci-modules-orchestrator.git
```
Use Terraform and OCI Terraform Provider versions supported by the selected release.
###  **4 Change the Directory to the Terraform Orchestrator Module**
Open the Resource Manager facade directory. It also supports Terraform CLI deployments.

```sh
cd terraform-oci-modules-orchestrator/rms-facade
```
### **5 Run ```terraform init```**
Run ```terraform init``` to download all the required external terraform providers and Terraform modules.
### **6 Run ```terraform plan```**
Set `configuration_source = "file"` and list the absolute paths to the selected JSON or YAML configuration files in `local_config_file_paths`. Use `local_dependency_file_paths` for output files from an earlier stack when required. Save these settings with the deployment's region and tenancy in a private variable file. [Orchestrator CLI examples](https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/tree/v2.4.2#deploying-with-terraform-cli)

```sh
terraform plan -var-file=/path/to/inputs.tfvars -out=landing-zone.tfplan
```

Review the saved plan before applying. Keep plans and state in private storage because they can contain sensitive values. Configure separate state for each deployment and retain it across deployment phases. [OCI Object Storage for Terraform state](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/terraformUsingObjectStore.htm)

&nbsp;

### **7 Run ```terraform apply```**
Apply the reviewed plan.

```sh
terraform apply landing-zone.tfplan
```

&nbsp;
&nbsp; 

# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
