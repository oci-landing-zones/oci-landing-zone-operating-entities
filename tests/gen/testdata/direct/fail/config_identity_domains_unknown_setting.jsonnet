// The common domain currently accepts display_name.
// error_contains: config.identity_domains.common contains unsupported keys: description
(import 'gen/config.libsonnet').normalize({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  identity_domains: { common: { description: 'Workforce access' } },
})
