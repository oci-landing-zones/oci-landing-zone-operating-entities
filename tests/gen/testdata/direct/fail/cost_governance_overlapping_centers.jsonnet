// Overlapping cost-center filters must reject an ambiguous resource assignment.
// error_contains: Multiple cost centers match a resource: CC1, CC2
local lz = import 'gen/landing_zone.libsonnet';
local config = {
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  cost_governance: {
    tags_enabled: true,
    cost_center_assignments: { CC1: { platform: ['iam'] }, CC2: {} },
  },
};
lz(config).iam.compartments_configuration.compartments['CMP-LANDINGZONE-KEY'].defined_tags
