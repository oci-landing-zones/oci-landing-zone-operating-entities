# Secure Desktops Configuration Steps <!-- omit from toc -->

---

### 1. Prepare a desktop image

You can build a custom image from an Oracle Secure Desktops base image or import a supported image you already maintain. Check the [list of supported images](https://docs.oracle.com/en-us/iaas/secure-desktops/supported-images.htm) before choosing an image.

- **Build from a base image.** Add the software and settings you want available on every desktop in the pool. Follow [Creating a Custom Image](https://docs.oracle.com/en-us/iaas/secure-desktops/create-custom-image.htm#build-base-image).
- **Import an existing image.** Follow [Importing an Image](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/imageimportexport.htm#Importing) to bring your compatible image into OCI.

Store your desktop images in the following compartment:
cmp-landingzone:cmp-lz-platform:cmp-lz-platform-sd.

Set the required tag on the custom image so that Secure Desktops lists it when you create a desktop pool. See [Secure Desktops Tags](https://docs.oracle.com/en-us/iaas/secure-desktops/tags.htm).

| Image tag | Requirement | Value |
| --- | --- | --- |
| `oci:desktops:is_desktop_image` | Required | `true` |
| `oci:desktops:image_os_type` | Optional | `Oracle Linux` or `Windows`, depending on the image |
| `oci:desktops:image_version` | Optional | A version chosen by your team, for example `1.0` |

<img src="./content/Import_image.png" width="1000" height="auto">


<img src="./content/add_tags.png" width="1000" height="auto">



### 2. Create a Desktop Pool.

Sign in to `id_lz_common` as a member of `grp-lzp-secure-desktop-admin`.

- Open the OCI Console and click Compute. Under Secure Desktops, click Desktop Pools.

- Under **List scope**, select `cmp-landingzone:cmp-lz-platform:cmp-lz-platform-sd` for the pool and click **Create Desktop Pool**.

Follow [Creating a Desktop Pool](https://docs.oracle.com/en-us/iaas/secure-desktops/create-pool.htm) to configure the pool.

Under **Desktop pool network**, select the VCN `vcn-fra-lzp-sd` from the `cmp-lz-network` compartment, then select the subnet `sn-fra-sd-desktops`.

**Scenario 1 — Internet access.** Skip **Private Access Network**.

<img src="./content/network.png" width="1000" height="auto">

**Scenario 2 — Private access.** For clients connecting through FastConnect or Site-to-Site VPN, use **Private Access Network** to create the endpoint in the same subnet. Select `nsg-fra-lzp-hub-pe-sd` as its network security group. See [Enabling Private Desktop Access](https://docs.oracle.com/en-us/iaas/secure-desktops/private-access.htm).

<img src="./content/pe.png" width="1000" height="auto">

Click **Create**.

<img src="./content/sd_creating.png" width="1000" height="auto">


<img src="./content/created.png" width="1000" height="auto">

### 3. Access the Desktop Pool.

Sign in to `id_lz_common` as a member of `grp-lzp-secure-desktop-users`.

### For **Scenario 1**:

Edit the following URL with the appropriate region identifier. For more information about identifier values for your region, see [Regions and Availability Domains](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm#About).

    https://published.desktops.RegionIdentifier.oci.oraclecloud.com/client

    example: https://published.desktops.eu-frankfurt-1.oci.oraclecloud.com/client


<img src="./content/desktop_pool.png" width="1000" height="auto">


<img src="./content/opening_desktop.png" width="300" height="auto">


<img src="./content/desktop.png" width="600" height="auto">

&nbsp; 

### For **Scenario 2**:

You will need to configure your on-premises DNS to access **private.devices.desktops.region-id.oci.oraclecloud.com**.

The DNS name for each private pool endpoint will be unique and in the form: **pool-specific-id.private.devices.desktops.region-id.oci.oraclecloud.com**

Once the pool is available, verify access from a device on the configured client network:

1. Look up the pool-specific DNS name and confirm that it resolves to the private IP address of the pool endpoint.
2. Open a desktop using the browser or installed client your users will use.

For more information about private access review the [official documentation](https://docs.oracle.com/en-us/iaas/secure-desktops/private-access.htm).


# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
