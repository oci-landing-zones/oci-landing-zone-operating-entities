// Hub E supplies the common subnet keys. The hub VCN log covers firewall subnets.
local profiles = import './profiles.libsonnet';
local lz = import '../../../../landing_zone.libsonnet';
lz(profiles.hub_e.config).observability_cis2
