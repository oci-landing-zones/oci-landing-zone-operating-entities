// Two selected budgets cannot both target the landing-zone compartment.
// error_contains: Duplicate active budget targets in config.cost_governance: CMP-LANDINGZONE-KEY
(import 'gen/landing_zone.libsonnet')({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  cost_governance: {
    budgets: {
      'BUDGET-LANDINGZONE-KEY': {},
      'BUDGET-CUSTOM-COMPARTMENT-KEY': { name: 'budget-compartment', amount: 4500 },
    },
  },
}).governance
