# Secure Desktops Configuration Steps <!-- omit from toc -->

---

After deploying the Secure Desktops add-on, review the dynamic group for your pools, choose a desktop image and verify that a user can connect to the pool you create.

### Restrict the dynamic group to the desktop pool compartment (recommended)

Both scenarios initially configure `dg-lzp-sd` to match every desktop pool in the tenancy. To limit the group's permissions to pools in `cmp-lz-platform-sd`, update the **Secure Desktops add-on stack** after its first successful apply and before creating a pool. If other pools already rely on this group, review their access before narrowing the rule.

1. In the OCI Console, open **Identity & Security → Compartments**. Navigate to `cmp-landingzone` → `cmp-lz-platform` → `cmp-lz-platform-sd` and copy the compartment OCID from its details page. If you saved the **add-on stack** outputs, you can also find this OCID in `compartments_output.json` under `compartments` → `CMP-LZP-PLATFORM-SD-KEY` → `id`.
2. In your deployment copy of [secure_desktops_iam.json](./secure_desktops_iam.json), find `DG-LZP-SD-PROD` and replace its `matching_rule` with the line below. Replace `<compartment_ocid>` with the OCID from step 1. The Orchestrator passes this rule to OCI as written.

   ```json
   "matching_rule": "ALL {resource.type = 'desktoppool', resource.compartment.id = '<compartment_ocid>'}"
   ```

3. Point the same add-on stack to the updated IAM file, retaining the network configuration and One-OE dependency files. Run **Plan** and verify that the rule for `dg-lzp-sd` updates in place. Review any other changes before running **Apply**.

See [Oracle's Secure Desktops dynamic group matching rules](https://docs.oracle.com/en-us/iaas/secure-desktops/setup-tenancy.htm).

### 1. Choose a desktop image

#### Custom image (recommended)

Use a custom image when every desktop in the pool needs your organization’s applications or settings.

- **Oracle Linux 8 or 9.** Copy the Object Storage URL for the base image you want from Oracle’s [Supported Images](https://docs.oracle.com/en-us/iaas/secure-desktops/supported-images.htm). In **Import image**, select **Import from an Object Storage URL** and paste the URL. You can use the preconfigured image directly or add your applications and settings before creating the pool. See [Creating a Custom Image](https://docs.oracle.com/en-us/iaas/secure-desktops/create-custom-image.htm).
- **Windows 10 or 11 Enterprise.** To start with a preconfigured desktop, open an Oracle Support request for **Oracle Secure Desktop** and select **Image → Windows BYOL**. Oracle provides an import URL. If your organization already maintains a customized Windows image, prepare it for Secure Desktops and import it. Both options require your own Windows license. See [Supported Images](https://docs.oracle.com/en-us/iaas/secure-desktops/supported-images.htm) and [Using a Windows Image](https://docs.oracle.com/en-us/iaas/secure-desktops/windows-image.htm).

Store your custom image in `cmp-landingzone:cmp-lz-platform:cmp-lz-platform-sd`. When creating the pool, select **Custom Images** and choose that compartment.

During import, under **Tags**, apply the six [FinOps defined tags](./readme.md#finops-tags) using the values in your deployment files. Set the required free-form tag on the custom image so that Secure Desktops lists it when you create a desktop pool. See [Secure Desktops Tags](https://docs.oracle.com/en-us/iaas/secure-desktops/tags.htm).

| Image tag | Requirement | Value |
| --- | --- | --- |
| `oci:desktops:is_desktop_image` | Required | `true` |
| `oci:desktops:image_os_type` | Optional | `Oracle Linux` or `Windows`, depending on the image |
| `oci:desktops:image_version` | Optional | A version chosen by your team, for example `1.0` |

<img src="./content/Import_image.png" alt="OCI image import form showing the required Secure Desktops tag and the optional OS type and version tags" width="1000" height="auto">

#### Marketplace image

If an Oracle-prepared image includes the software and settings your users need, select it directly from Marketplace. Go directly to [step 2](#2-create-a-desktop-pool). In the pool form, under **Image and Shape**, select **Marketplace Images** and choose a desktop image. Review the license terms for the software you plan to use. See [Creating a Desktop Pool](https://docs.oracle.com/en-us/iaas/secure-desktops/create-pool.htm).

### 2. Create a Desktop Pool.

Sign in to `id_lz_common` as a member of `grp-lzp-secure-desktop-admin`.

In the OCI Console, open **Compute → Secure Desktops → Desktop pools**. Select the compartment `cmp-landingzone:cmp-lz-platform:cmp-lz-platform-sd`, then click **Create desktop pool**.

<img src="./content/create_desktop_pool.png" alt="Desktop pools in Frankfurt with cmp-lz-platform-sd selected and the Create desktop pool button visible" width="1000">

Enter a name that users will recognize. Under **Pool size**, set the maximum number of desktops and the number to keep on standby. The screenshot shows an example with a maximum of 10 and one standby desktop.

<img src="./content/desktop_pool_settings.png" alt="Create desktop pool form showing the name, administrator privileges, security attributes, schedule and pool size" width="895">

Under **Placement**, choose an availability domain. Under **Image and shape**, select **Custom Images** or **Marketplace Images**.

For **Custom Images**, select the **Desktop image compartment** and **Desktop image**. Then choose a **Desktop virtual machine shape type** and complete the required **Desktop shape** field. The example uses **Flexible** and `VM.Standard.E3.Flex`. Choose a shape compatible with your image. Once you create the pool, its shape is fixed.

<img src="./content/desktop_pool_image_and_shape.png" alt="Custom Images selected with an imported image in cmp-lz-platform-sd and VM.Standard.E3.Flex selected as the desktop shape" width="691">

Follow [Creating a Desktop Pool](https://docs.oracle.com/en-us/iaas/secure-desktops/create-pool.htm) to configure the pool.

Under **Storage**, choose the desktop volume size and backup policy. The example uses a 50 GB volume.

Under **Networking**, select `cmp-lz-network` for both **Virtual cloud network compartment** and **Subnet compartment**. Select `vcn-fra-lzp-sd` for **Virtual cloud network** and `sn-fra-sd-desktops` for **Subnet**.

**Scenario 1 — Internet access.** Leave **Private endpoint access only** off. The public-access example uses the desktop subnet’s security list, so leave **Use network security groups to control traffic** off when following this example.

<img src="./content/network.png" alt="Networking with vcn-fra-lzp-sd and sn-fra-sd-desktops selected in cmp-lz-network and private endpoint access turned off for Scenario 1" width="1000">

**Scenario 2 — Private access.** Under **Private access network**, turn on **Private endpoint access only**. For both sections, select the compartment `cmp-lz-network` and VCN `vcn-fra-lzp-sd`.

| Section | Subnet | Use network security groups to control traffic |
| --- | --- | --- |
| **Networking** | `sn-fra-sd-desktops` | Leave off. |
| **Private access network** | `sn-fra-sd-infra` (`10.0.25.0/24`) | Turn on and select `nsg-fra-lzp-hub-pe-sd`. |

Clients connect through FastConnect or Site-to-Site VPN. See [Enabling Private Desktop Access](https://docs.oracle.com/en-us/iaas/secure-desktops/private-access.htm).

For either scenario, use **Device access policy** to choose which features users can access. The Scenario 1 screenshot below shows **None** for clipboard, audio and drive mapping, with camera access off. You can also allow full clipboard access while keeping audio and drive mapping disabled.

<img src="./content/desktop_device_access.png" alt="Device access policy with clipboard, audio, drive mapping and camera access disabled" width="1000">

Under **Desktop management policy**, choose what happens when a desktop is inactive or its user disconnects. The example selects **None** for both actions and leaves the schedules empty. Under **Tags**, apply the same six [FinOps defined tags](./readme.md#finops-tags) to the pool for either image source. When using a Marketplace image, apply them here on the pool.

<img src="./content/desktop_management_policy.png" alt="Desktop management policy with both actions set to None, empty schedules and the Tags section" width="1000">

Click **Create**. In **Desktop pools**, wait for the pool status to change to **Active**.

**Scenario 1 — Verify public access settings.** Open the active pool in `cmp-lz-platform-sd`.

<p align="center">
  <img src="./content/public_pool_active.png" alt="Desktop pools list showing osd-test-pool as Active in cmp-lz-platform-sd" width="1000">
</p>

Under **Desktop pool network**, verify the VCN and subnet. For this example, **Network security groups** shows **None** and **Private endpoint access only** shows **No**.

<p align="center">
  <img src="./content/public_pool_network.png" alt="Public pool details showing vcn-fra-lzp-sd, sn-fra-sd-desktops, no NSGs and private endpoint access only set to No" width="600">
</p>

**Scenario 2 — Verify private access settings.** Under **Desktop pool network**, confirm that **Subnet** is `sn-fra-sd-desktops` and **Network security groups** shows **None**. Under **Private access network**, confirm that **Subnet** is `sn-fra-sd-infra` and **Network security groups** shows **1**. The endpoint should have an IP address in `10.0.25.0/24` and a domain name.

<p align="center">
  <img src="./content/private_pool_network.png" alt="Desktop subnet with no NSG and private endpoint 10.0.25.181 on the infrastructure subnet with one NSG" width="588">
</p>

### 3. Access the Desktop Pool.

Sign in to `id_lz_common` as a member of `grp-lzp-secure-desktop-users`.

### For **Scenario 1**:

Administrators manage pools on the **Desktop pools** page in the OCI Console. End users open their desktops in the **Secure Desktops portal**.

1. Once the pool is active, open the [Secure Desktops portal for Frankfurt](https://published.desktops.eu-frankfurt-1.oci.oraclecloud.com/). For another region, ask the pool administrator for the **Client URL** shown in the pool details.
2. If prompted, enter your tenancy name, choose the `id_lz_common` identity domain and sign in with your desktop user account.
3. In **Desktops**, find the pool name. On first access, select **Open** when the status is **Available - new desktop**. Once the status changes to **Available**, select **Open** again to launch your desktop.

<p align="center">
  <img src="./content/desktop_pool.png" width="1000" height="auto">
</p>

<p align="center">
  <img src="./content/opening_desktop.png" alt="Opening desktop dialog checking connectivity to the active desktop" width="596">
</p>

<p align="center">
  <img src="./content/desktop.png" width="600" height="auto">
</p>

&nbsp; 

### For **Scenario 2**:

On the DNS servers used by your on-premises clients, configure conditional forwarding for the pool’s regional DNS zone to the hub DNS listener. For the Frankfurt Hub A example, forward `private.devices.desktops.eu-frankfurt-1.oci.oraclecloud.com` to `10.0.5.11`. For another deployment, use its region and listener IP. The corporate DNS servers must be able to reach the listener over the private connection.

Once the pool is available, verify access from a device on the configured client network:

1. Look up `<pool-specific-id>.private.devices.desktops.<region-id>.oci.oraclecloud.com` using the pool’s actual hostname. Confirm that the corporate DNS server returns the private IP address assigned to that pool endpoint.
2. Open a desktop using the browser or installed client your users will use.

For more information about private access review the [official documentation](https://docs.oracle.com/en-us/iaas/secure-desktops/private-access.htm).


# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
