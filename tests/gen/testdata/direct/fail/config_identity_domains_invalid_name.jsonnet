// Domain names must safely qualify IAM groups.
// error_contains: config.identity_domains.common.display_name may contain only letters, numbers, hyphens, periods, and underscores
(import 'gen/config.libsonnet').normalize({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  identity_domains: { common: { display_name: "company's workforce" } },
})
