# One-OE hub options for Secure Desktops

Both diagrams and deployment buttons use Hub A. In the published Frankfurt blueprints, all five hub models expose the same DRG and spoke route table keys (`DRG-FRA-LZ-HUB-KEY` and `DRGRT-FRA-LZ-SPOKES-KEY`). Use the outputs from the hub you actually deployed. Hubs A through D send the spoke table's default route to the hub VCN attachment. Hub E imports routes through a DRG route distribution.

| One-OE model | Routing inside the hub | Management subnet | DNS subnet |
| --- | --- | --- | --- |
| [Hub A](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_a.md) | Separate DMZ and internal OCI Network Firewalls | `10.0.3.0/24` | `10.0.5.0/24` |
| [Hub B](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_b.md) | One OCI Network Firewall | `10.0.2.0/24` | `10.0.4.0/24` |
| [Hub C](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_c.md) | Trust and untrust paths through two network load balancers. Configure the firewall backends | `10.0.3.0/24` | `10.0.5.0/24` |
| [Hub D](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_d.md) | Trust and untrust paths through the floating IPs of an active/passive firewall pair. Complete the firewall and failover setup | `10.0.3.0/24` | `10.0.5.0/24` |
| [Hub E](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_e.md) | DRG route import. Verify that the required client and return routes are available | `10.0.1.0/24` | `10.0.3.0/24` |

For either scenario, set the management SSH rule in the spoke's security list to the management subnet of your chosen hub. For private access, the [private DNS example](../oci-private-dns/Deployment.md) configures Hub A. With another model, configure its DNS listener and private views, then use the listener's actual IP in the spoke's forwarding rules and DNS network security group. A matching subnet CIDR alone does not establish a listener at `10.0.5.11`.

## License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
