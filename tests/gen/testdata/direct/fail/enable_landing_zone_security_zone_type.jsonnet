// Reject a quoted boolean for the landing zone Security Zone.
// error_contains: config.enable_landing_zone_security_zone must be a boolean
(import 'gen/config.libsonnet').normalize({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  enable_landing_zone_security_zone: 'false',
})
