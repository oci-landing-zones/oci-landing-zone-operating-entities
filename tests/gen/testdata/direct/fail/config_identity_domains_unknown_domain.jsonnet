// Additional domains are reserved for later support.
// error_contains: config.identity_domains contains unsupported keys: partners
(import 'gen/landing_zone_multi.jsonnet')({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  stack_scope: 'regional',
  identity_domains: { partners: { display_name: 'partners' } },
})
