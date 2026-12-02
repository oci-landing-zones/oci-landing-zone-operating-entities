local generate = import '../../../../landing_zone_multi.jsonnet';
local profiles = import '../profiles.libsonnet';

generate(profiles.hub_a, published=true)['observability_cis2_pre.json']
