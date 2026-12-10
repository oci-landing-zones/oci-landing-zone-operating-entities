// Workload-extension security zones retain the generic composition by CIS level.
local security_zones(doc) = doc.security_zones_configuration;

local defaults = import 'gen/defaults.libsonnet';
local baseline = (import 'gen/landing_zone.libsonnet')(defaults.hub_a);
local oneoe = {
  cis1: baseline.security_cis1,
  cis2: baseline.security_cis2,
};

{
  exacc_single_stack_cis1:
    security_zones(import 'gen/workload-extensions/exacc/single-stack/exacc_security_cis1_uc1.jsonnet') ==
    security_zones(oneoe.cis1),
  exacc_single_stack_cis2:
    security_zones(import 'gen/workload-extensions/exacc/single-stack/exacc_security_cis2_uc1.jsonnet') ==
    security_zones(oneoe.cis2),
  exacs_single_stack_cis1:
    security_zones(import 'gen/workload-extensions/exacs/single-stack/exacs_security_cis1_uc1.jsonnet') ==
    security_zones(oneoe.cis1),
  exacs_single_stack_cis2:
    security_zones(import 'gen/workload-extensions/exacs/single-stack/exacs_security_cis2_uc1.jsonnet') ==
    security_zones(oneoe.cis2),
  ocvs_cis1:
    security_zones(import 'gen/workload-extensions/ocvs/ocvs_security_cis1.jsonnet') ==
    security_zones(oneoe.cis1),
  ocvs_cis2:
    security_zones(import 'gen/workload-extensions/ocvs/ocvs_security_cis2.jsonnet') ==
    security_zones(oneoe.cis2),
  oke_single_stack_cis1:
    security_zones(import 'gen/workload-extensions/oke/simple/single-stack/oke_security_cis1.jsonnet') ==
    security_zones(oneoe.cis1),
  oke_single_stack_cis2:
    security_zones(import 'gen/workload-extensions/oke/simple/single-stack/oke_security_cis2.jsonnet') ==
    security_zones(oneoe.cis2),
}
