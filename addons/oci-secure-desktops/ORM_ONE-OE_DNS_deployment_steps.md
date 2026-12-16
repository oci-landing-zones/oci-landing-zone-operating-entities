# Configure One-OE with private DNS for Secure Desktops

Follow [Scenario 2 with OCI Resource Manager](./readme.md#scenario-2-with-orm) to deploy the One-OE foundation, update its stack with private DNS, and deploy Secure Desktops in a separate stack.

If you store your configuration files in Object Storage or GitHub, upload the customized network JSON there and select it as the network input on your existing One-OE stack. Keep the other One-OE inputs selected. The [private DNS deployment guide](../oci-private-dns/Deployment.md) shows where to set the three private view OCIDs. After applying the DNS update, save the outputs listed in the [Secure Desktops private access guide](./Implementation_s2_steps.md) for the add-on stack.

# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
