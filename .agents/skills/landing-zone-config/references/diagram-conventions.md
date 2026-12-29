# Editable landing zone diagrams

Use the exact generated artifact or published snapshot for the requested environment and hub variant. Confirm the type or source path when multiple choices fit. Use IAM JSON for a compartment and access diagram and network JSON for a topology and routing diagram. When asked for both, deliver separate `.excalidraw` files by default. Export previews only on request.

## IAM and compartments

- Draw the hierarchy from `compartments_configuration`. Add a synthetic `TENANCY-ROOT` above the landing zone when any policy attaches there. Label each box with the generated compartment `name` and put its policy statement count on a second line when policies attach to its key. Count statements in `policies_configuration.supplied_policies` by `compartment_id`, including `TENANCY-ROOT`.
- Branch from each actual parent. Center a single child below its parent and spread siblings on a shared row. Put One-OE shared branches above the environment rows. Center the shared platform branch under the landing zone when it sits between shared network and security. Route long environment arrows around the shared row. Attach arrows to their boxes and use one bend with enough space for separate branch lanes.
- Use pale indigo (`#eef2ff`) for tenancy and landing zone roots, light green (`#e8f7ee`) for environments, gray (`#d8dee6`) for platform parents and `#e9ecef` for platform leaves. Use yellow (`#fff9db`) for environment network, security, and projects and `#ffec99` for shared network and security.
- Add an **Access groups** panel beside the tree unless the user asks for compartments only. Parse group identities from `supplied_policies` statements even if group metadata is missing. Give each identity one card listing its policy attachment scopes, affected compartments, and a short summary of allowed resources and actions. Mark groups gated by compartment tag conditions with `TBAC`.
- Group cards under `One-OE` first, then `WE: <TYPE>` for workload extensions. Infer the extension from generated platform children and referenced group, policy, and compartment names. List multiple extension types on the same card when needed. Within each block, order tenancy root scopes before landing zone and child scopes.

## Network and routing

- Read `network_configuration.network_configuration_categories` for VCNs, subnets, gateways, route tables, DRGs, and attachments. Use their generated labels, CIDRs, and associations. Arrange the hub VCN above the DRG and the spokes in a row below. Include region, tenancy, and compartment boundaries for a full network view when supported by the source. Omit those boundaries for a topology-only view.
- Use transparent dashed VCN and subnet boxes. Use red for VCNs and subnets with `prohibit_public_ip_on_vnic: true`, and green for other subnets. Place IGW, NAT Gateway, and Service Gateway circles on the VCN borders. When the source includes load balancers or firewalls, place their markers in the subnets they use.
- Draw the DRG as a gray circle. Draw each attachment as a three-point line without arrowheads, from the facing VCN edge to the edge of the DRG. Center its name on the middle point.
- Draw route-table cards with the display name and every source row's destination and next hop. Size each card for all rows. Use lavender for hub cards, green for spoke cards outside their VCNs, and pink for DRG cards. Keep VCN boxes close to the resources they contain.
- Associate subnets with their route tables by `route_table_key`. Put a small `RT` marker on the subnet border and connect its center to the nearest colored header edge of the card. Show gateway route tables at the associated gateway, hub ingress at the VCN end of the hub-to-DRG link, and DRG route tables near the DRG end of the associated links.
- Use thin association lines with one bend and no arrowheads. Adjust the card positions and bends to keep lines clear of one another, gateway circles, and labels. Keep diagram resources and route tables specific to the source hub variant.
- Include a legend for the abbreviations shown. Link once to the variant's documentation from the [hub model index](../../../../addons/oci-hub-models/readme.md).

## Before delivery

- Run `jq empty <file.excalidraw>` and compare the visible labels, relationships, and counts with the selected JSON.
- For IAM, check rectangle intersections and parent-child alignment. Every child should sit below its parent and each single child should share its parent's center. Check that connectors clear unrelated boxes and every card and `TBAC` badge is inside the access panel.
- For network, check that the DRG sits between the hub and spokes, each attachment label aligns with its line, and each card connects to what the source associates with it. Verify that every route row fits inside its card with no hidden rows or clipped labels.
