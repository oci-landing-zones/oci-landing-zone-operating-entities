// gen/builders/security.libsonnet
// Security builder: cloud guard, scanning, security zones, and vaults.
//
local cost_tags = import '../lib/cost_tags.libsonnet';
local identity_domain = import '../lib/identity_domain.libsonnet';

function(config, n, realm_constants)
  local tags = cost_tags.field(config, 'security');
  local default_tags = cost_tags.field(config, 'security', field='default_defined_tags');
  local cis_label(cis_level) = 'L%s' % cis_level;
  local cis_recipe_key(cis_level) = n.key_global('SZ-RCP', ['01', 'CIS', cis_label(cis_level)]);

  // --- Base security (shared across all CIS levels) ---
  local base(cis_level) = {
    [if std.get(config, 'enable_cloud_guard', true) then 'cloud_guard_configuration']: {
      compartment_id: 'TENANCY-ROOT',
      reporting_region: config.region,
      self_manage_resources: false,

      targets: {
        [n.key_tenancy('CG-TGT', ['ROOT'])]: {
          name: n.display_tenancy('cg-tgt', ['root']),
          compartment_id: 'TENANCY-ROOT',
          resource_id: 'TENANCY-ROOT',
          resource_type: 'COMPARTMENT',
          use_cloned_recipes: true,
        } + tags,
      },
    } + default_tags,

    [if std.get(config, 'enable_vulnerability_scanning', true) then 'scanning_configuration']: {
      default_compartment_id: n.key_global('CMP', ['SECURITY']),

      host_recipes: {
        [n.key('VSS-RCPH', [])]: {
          name: n.display('vss-rcph', []),
          port_scan_level: 'STANDARD',

          agent_settings: {
            cis_benchmark_scan_level: 'STRICT',
            scan_level: 'STANDARD',
            vendor: 'OCI',
          },

          file_scan_settings: {
            enable: true,
            folders_to_scan: ['/'],
            operating_system: 'LINUX',
            scan_recurrence: 'FREQ=WEEKLY;INTERVAL=2;WKST=SU',
          },

          schedule_settings: {
            type: 'WEEKLY',
            day_of_week: 'SUNDAY',
          },
        } + tags,
      },

      host_targets: {
        [n.key('VSS-TGTH', [])]: {
          name: n.display('vss-tgth', []),
          host_recipe_id: n.key('VSS-RCPH', []),
          target_compartment_id: 'CMP-LANDINGZONE-KEY',
        } + tags,
      },
    } + default_tags,

    [if std.get(config, 'enable_landing_zone_security_zone', true) then 'security_zones_configuration']: {
      reporting_region: config.region,
      tenancy_ocid: 'TENANCY-ROOT',
      recipes: {
        [cis_recipe_key(cis_level)]: {
          name: n.display_global('sz-rcp', ['01', 'cis', cis_label(cis_level)]),
          description: 'Recipe 01 CIS Level %s' % cis_level,
          compartment_id: n.key_global('CMP', ['SECURITY']),
          cis_level: '%s' % cis_level,
        } + tags,
      },
      security_zones: {
        [n.key_global('SZ-TGT', ['CIS', cis_label(cis_level)])]: {
          name: n.display_global('sz-tgt', ['cis', cis_label(cis_level)]),
          compartment_id: 'CMP-LANDINGZONE-KEY',
          recipe_key: cis_recipe_key(cis_level),
        } + tags,
      },
    } + default_tags,
  } + (if config.bastion != null then {
    bastions_configuration: {
      bastions: {
        [n.key('BASTION', ['HUB'])]: {
          bastion_type: 'STANDARD',
          compartment_id: n.key_global('CMP', ['SECURITY']),
          subnet_id: n.key('SN', ['HUB', 'MGMT']),
          cidr_block_allow_list: config.bastion.client_cidr_block_allow_list,
          enable_dns_proxy: true,
          max_session_ttl_in_seconds: config.bastion.max_session_ttl_in_seconds,
          name: n.bastion_name(['HUB']),
        },
      },
    } + default_tags,
  } else {});

  local cis2 = base(2) {
    vaults_configuration: {
      default_compartment_id: n.key_global('CMP', ['SECURITY']),

      vaults: {
        [n.key_global('VLT', ['SHARED', 'SECURITY'])]: {
          name: n.display_global('vlt', ['shared', 'security']),
        } + tags,
      },

      keys: {
        [n.key_global('KEY', ['SHARED', 'OSS', 'AUDIT', 'BKT'])]: {
          name: n.display_global('key', ['shared', 'oss', 'audit', 'bkt']),
          protection_mode: 'SOFTWARE',
          vault_key: n.key_global('VLT', ['SHARED', 'SECURITY']),
          service_grantees: [realm_constants.service_identifiers.objectstorage(config.region)],
          // The IAM security policy grants key-delegate access after the renamed domain exists.
          [if identity_domain.common_name(config) == identity_domain.default_name then 'group_grantees']:
            [n.display_global('grp', ['security', 'admin'])],
          versions: ['1', '2'],
        } + tags,
      },
    } + default_tags,
  };

  {
    cis1: base(1),
    cis2: cis2,
  }
