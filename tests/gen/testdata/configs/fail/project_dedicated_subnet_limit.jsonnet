// A project exceeds its dedicated subnet limit at 100 subnets.
// error_contains: Environment prod project main supports at most 99 dedicated subnets
(import '../pass/project_dedicated_subnet_limit.jsonnet') + {
  environments+: {
    prod+: {
      projects+: {
        main+: {
          subnets+: { 'custom-099': '10.0.67.24/29' },
        },
      },
    },
  },
}
