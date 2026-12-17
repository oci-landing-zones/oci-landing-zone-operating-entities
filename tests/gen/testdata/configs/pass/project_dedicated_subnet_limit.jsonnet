// A project can own 99 dedicated subnets with bounded, sorted DNS labels.
// contains: "SN-FRA-LZ-PROD-MAIN-CUSTOM-098-KEY"
// contains: "dns_label": "snfralzp0299"
{
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: {
    prod: {
      project_network: { network: { vcn: '10.0.64.0/21', subnets: {} } },
      projects: {
        earlier: {},
        main: {
          subnets: {
            ['custom-%03d' % i]: '10.0.%d.%d/29' % [64 + std.floor(i / 32), (i % 32) * 8]
            for i in std.range(0, 98)
          },
        },
      },
    },
  },
}
