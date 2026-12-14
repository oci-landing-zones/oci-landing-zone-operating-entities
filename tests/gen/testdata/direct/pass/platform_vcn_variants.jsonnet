// Generic and ExaCS platform VCNs share egress routing and retain their own subnet and security settings.
// contains: "platform_vcns_match": true
local landing_zone = import 'gen/landing_zone.libsonnet';
local profiles = import 'gen/workload-extensions/exacs/published_profiles.libsonnet';
local config = profiles.hub_e_prod_preprod_exacs_uc1_config + {
  shared_platforms+: { custom: { network: { vcn: '10.7.0.0/21', subnets: { app: '10.7.1.0/24' } } } },
};
local categories = landing_zone(config).network.network_configuration.network_configuration_categories;
local custom = categories['3-shared-platform-custom'].vcns['VCN-FRA-LZ-SHARED-PLATFORM-CUSTOM-KEY'];
local exacs = categories['shared-platform-exacs'].vcns['VCN-FRA-LZ-SHARED-PLATFORM-EXACS-KEY'];
local route(vcn, name) = std.objectValues(vcn.route_tables)[0].route_rules[name].network_entity_key;
local egress(vcn) = [rule.dst for rule in std.objectValues(vcn.security_lists)[0].egress_rules];

{
  platform_vcns_match:
    route(custom, 'rr-fra-natgw') == 'NGW-FRA-LZ-SHARED-PLATFORM-CUSTOM-KEY' &&
    route(exacs, 'rr-fra-natgw') == 'NGW-FRA-LZ-SHARED-PLATFORM-EXACS-KEY' &&
    route(custom, 'rr-fra-hub') == route(exacs, 'rr-fra-hub') &&
    egress(custom) == ['0.0.0.0/0'] && egress(exacs) == ['0.0.0.0/0', 'all-services'] &&
    !std.objectHas(custom.subnets['SN-FRA-LZ-SHARED-PLATFORM-CUSTOM-APP-KEY'], 'dns_label') &&
    exacs.subnets['SN-FRA-LZ-SHARED-PLATFORM-EXACS-BACKUP-KEY'].dns_label == 'snfrashexacsbck' &&
    !std.objectHas(custom, 'network_security_groups') && exacs.network_security_groups == {},
}
