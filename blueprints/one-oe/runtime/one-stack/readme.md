


# **OCI Operating Entities Landing Zone**
## **[One-OE Blueprint](#) &ndash; One-Stack Deployment**

&nbsp; 

### Overview
This document provides a set of deployment options for creating a One Operating Entity (One-OE) Landing Zone on Oracle Cloud Infrastructure (OCI).
Each option represents a predefined architecture pattern that combines core identity, networking, security, and monitoring components to support standardized multi-environment deployments.

The deployment menu includes several Hub architectures, each with distinct network and firewall configurations. These options enable you to choose the configuration that aligns with your security requirements, cost constraints, and workload needs.

&nbsp; 

### One-OE Landing Zone Deployment Menu

<table>
  <thead>
    <tr>
      <th align="left"><a href="one_oe_hub_a.md">One-OE + Hub A</a></th>
      <th align="left"><a href="one_oe_hub_b.md">One-OE + Hub B</a></th>
      <th align="left"><a href="one_oe_hub_c.md">One-OE + Hub C</a></th>
      <th align="left"><a href="one_oe_hub_d.md">One-OE + Hub D</a></th>
      <th align="left"><a href="one_oe_hub_e.md">One-OE + Hub E</a></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top">
        <img src="../../design/images/oneoe_hub_a.png" width="300" alt="One-OE Hub A architecture">
      </td>
      <td valign="top">
        <img src="../../design/images/oneoe_hub_b.png" width="300" alt="One-OE Hub B architecture">
      </td>
      <td valign="top">
        <img src="../../design/images/oneoe_hub_c.png" width="300" alt="One-OE Hub C architecture">
      </td>
      <td valign="top">
        <img src="../../design/images/oneoe_hub_d.png" width="300" alt="One-OE Hub D architecture">
      </td>
      <td valign="top">
        <img src="../../design/images/oneoe_hub_e.png" width="300" alt="One-OE Hub E architecture">
      </td>
    </tr>
    <tr>
      <td valign="top">
        <strong>Main components:</strong><br>
        • Compartments, Identity Domain, IAM groups, policies<br>
        • <a href="/addons/oci-hub-models/hub_a/readme.md"><strong>Hub A</strong></a> with two OCI Network Firewalls<br>
        • Public Load Balancer<br>
        • DRG, Route Tables<br>
        • Two workload environments with dedicated Spoke VCNs<br>
        • Cloud Guard, Security Zones, Vulnerability Scanning<br>
        • Events, Alarms, Logging, Notifications
        <br><br>
      </td>
      <td valign="top">
        <strong>Main components:</strong><br>
        • Compartments, Identity Domain, IAM groups, policies<br>
        • <a href="/addons/oci-hub-models/hub_b/readme.md"><strong>Hub B</strong></a> with one OCI Network Firewall<br>
        • Public Load Balancer<br>
        • DRG, Route Tables<br>
        • Two workload environments with dedicated Spoke VCNs<br>
        • Cloud Guard, Security Zones, Vulnerability Scanning<br>
        • Events, Alarms, Logging, Notifications
        <br><br>
      </td>
      <td valign="top">
        <strong>Main components:</strong><br>
        • Compartments, Identity Domain, IAM groups, policies<br>
        • <a href="/addons/oci-hub-models/hub_c/readme.md"><strong>Hub C</strong></a> with two Network Load Balancers<br>
        • Public Load Balancer<br>
        • DRG, Route Tables<br>
        • Two workload environments with dedicated Spoke VCNs<br>
        • Cloud Guard, Security Zones, Vulnerability Scanning<br>
        • Events, Alarms, Logging, Notifications
        <br><br>
      </td>
      <td valign="top">
        <strong>Main components:</strong><br>
        • Compartments, Identity Domain, IAM groups, policies<br>
        • <a href="/addons/oci-hub-models/hub_d/readme.md"><strong>Hub D</strong></a><br>
        • Public Load Balancer<br>
        • DRG, Route Tables<br>
        • Two workload environments with dedicated Spoke VCNs<br>
        • Cloud Guard, Security Zones, Vulnerability Scanning<br>
        • Events, Alarms, Logging, Notifications
        <br><br>
      </td>
      <td valign="top">
        <strong>Main components:</strong><br>
        • Compartments, Identity Domain, IAM groups, policies<br>
        • <a href="/addons/oci-hub-models/hub_e/readme.md"><strong>Hub E</strong></a><br>
        • Public Load Balancer<br>
        • DRG, Route Tables<br>
        • Two workload environments with dedicated Spoke VCNs<br>
        • Cloud Guard, Security Zones, Vulnerability Scanning<br>
        • Events, Alarms, Logging, Notifications
        <br><br>
      </td>
    </tr>
    <tr>
      <td valign="top">
        <strong>Cost:</strong> includes the
        <a href="https://www.oracle.com/cloud/networking/network-firewall/pricing/">price</a>
        of <strong>two</strong>
        <a href="https://www.oracle.com/cloud/networking/network-firewall/">OCI Network Firewalls</a>
      </td>
      <td valign="top">
        <strong>Cost:</strong> includes the
        <a href="https://www.oracle.com/cloud/networking/network-firewall/pricing/">price</a>
        of <strong>one</strong>
        <a href="https://www.oracle.com/cloud/networking/network-firewall/">OCI Network Firewall</a>
      </td>
      <td valign="top">
        <strong>Cost:</strong> free<br>
        <em>(cost of third-party Firewalls must be accounted for separately)</em>
        <br><br>
        <strong>Note:</strong> configuration does not include third-party Firewalls.
      </td>
      <td valign="top">
        <strong>Cost:</strong> free<br>
        <em>(cost of third-party Firewalls must be accounted for separately)</em>
        <br><br>
        <strong>Note:</strong> configuration does not include third-party Firewalls.
      </td>
      <td valign="top">
        <strong>Cost:</strong> free
      </td>
    </tr>
    <tr>
      <td valign="top"><a href="one_oe_hub_a.md">Overview and Deployment</a></td>
      <td valign="top"><a href="one_oe_hub_b.md">Overview and Deployment</a></td>
      <td valign="top"><a href="one_oe_hub_c.md">Overview and Deployment</a></td>
      <td valign="top"><a href="one_oe_hub_d.md">Overview and Deployment</a></td>
      <td valign="top"><a href="one_oe_hub_e.md">Overview and Deployment</a></td>
    </tr>
  </tbody>
</table>

&nbsp; 

&nbsp; 

### Cost governance

The One-OE blueprint includes six tags for cost reporting. When you create a resource that supports tags, OCI applies the default value for each tag you omit. Before deployment, we recommend defining the allowed values for each tag and choosing defaults that fit your organization.

A single monthly budget tracks spending across `cmp-landingzone` and all its child compartments, regardless of tag values. Replace the example email address with the address your team uses for budget alerts. See the [One-OE cost governance guide](cost-governance.md).

### Security baseline and optional zones

The published blueprint creates only **Security Zone Recipe 01**, applied to `cmp-landingzone` with the selected CIS level. Use `oneoe_security_cis1.json` or `oneoe_security_cis2.json` from the initial deployment onwards; retain it during subsequent updates. Cloud Guard, Vulnerability Scanning and CIS2 Vault resources remain part of that file.

<p align="center">
  <img src="../../design/images/szblueprint.png" width="882" alt="One-OE blueprint: Security Zone Recipe 01 applied to cmp-landingzone and inherited by its environment and shared compartments">
</p>

For optional Recipe 02 per selected environment, use the [OCI Security Zones addon](../../../../addons/oci-security-zones/README.md) in a separate stack. The base stack continues managing Recipe 01. Include the [observability configuration](observability_runtime.md#vcn-flow-logs) for the selected CIS level on the first apply.

### Existing deployments

Previous versions of the security configurations also managed additional Security Zones and recipes. Replacing those files with this reduced baseline can schedule their destruction. Keep the existing deployed configuration until you have reviewed its plan and prepared any required state migration. Existing resources must have exactly one owning state; do not recreate them through the add-on while the base stack still manages them. A state migration requires separate planning and approval and is not performed by these blueprint files.

&nbsp; 


Review the [known issues](known_issues.md) for any potential problems, and feel free to contact us.

&nbsp; 

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
