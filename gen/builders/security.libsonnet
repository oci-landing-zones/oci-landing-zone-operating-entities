// gen/builders/security.libsonnet
// Security builder: cloud guard, scanning, security zones, and vaults.
//
// Builds generic pre/final variants for config mode and workload extensions.
// Published One-OE entrypoints project only Recipe 01 and its landing-zone target.
//
// function(config, n, realm_constants, topo) → { cis1_pre, cis1, cis2_pre, cis2 }
local identity_domain = import '../lib/identity_domain.libsonnet';
local cost_tags = import '../lib/cost_tags.libsonnet';

function(config, n, realm_constants, topo)
  local security_target_env_names = topo.security_target_env_names();
  local tags(environment='shared') = cost_tags.field(config, 'security', environment);
  local default_tags = cost_tags.field(config, 'security', field='default_defined_tags');
  local szp = realm_constants.security_zone_policy_ocids;
  local cis_label(cis_level) = 'L%s' % cis_level;
  local cis_recipe_key(cis_level) = n.key_global('SZ-RCP', ['01', 'CIS', cis_label(cis_level)]);
  local shared_network_recipe_key = n.key_global('SZ-RCP', ['02', 'SHARED', 'NETWORK']);
  local environment_recipe_key(env_name) = n.key_global('SZ-RCP', ['03', env_name, 'ENVIRONMENT']);
  local recipe_set(cis_level) = {
    [cis_recipe_key(cis_level)]: {
      name: n.display_global('sz-rcp', ['01', 'cis', cis_label(cis_level)]),
      description: 'Recipe 01 CIS Level %s' % cis_level,
      compartment_id: n.key_global('CMP', ['SECURITY']),
      cis_level: '%s' % cis_level,
    } + tags(),

    [shared_network_recipe_key]: {
      name: n.display_global('sz-rcp', ['02', 'shared', 'network']),
      description: 'Recipe 02 Shared Network',
      compartment_id: n.key_global('CMP', ['SECURITY']),
      cis_level: '%s' % cis_level,
      security_policies_ocids: szp.shared_network,
    } + tags(),
  } + {
    [environment_recipe_key(env_name)]: {
      name: n.display_global('sz-rcp', ['03', env_name, 'environment']),
      description: 'Recipe 03 %s Environment' % topo.env_display(env_name),
      compartment_id: n.key_global('CMP', ['SECURITY']),
      cis_level: '%s' % cis_level,
      security_policies_ocids: szp.environment,
    } + tags(env_name)
    for env_name in security_target_env_names
  };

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
        } + tags(),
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
        } + tags(),
      },

      host_targets: {
        [n.key('VSS-TGTH', [])]: {
          name: n.display('vss-tgth', []),
          host_recipe_id: n.key('VSS-RCPH', []),
          target_compartment_id: 'CMP-LANDINGZONE-KEY',
        } + tags(),
      },
    } + default_tags,

    security_zones_configuration: {
      reporting_region: config.region,
      tenancy_ocid: 'TENANCY-ROOT',
      recipes: recipe_set(cis_level),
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

  // --- CIS1 pre: base + CIS L1 zone only ---
  local cis1_pre = base(1) {
    security_zones_configuration+: {
      security_zones: {
        [n.key_global('SZ-TGT', ['CIS', 'L1'])]: {
          name: n.display_global('sz-tgt', ['cis', 'l1']),
          compartment_id: 'CMP-LANDINGZONE-KEY',
          recipe_key: cis_recipe_key(1),
        } + tags(),
      },
    },
  };

  // --- Per-env security zone targets (shared network + environment compartments) ---
  // The topology helper decides which environments are security targets.
  // Config mode defaults this to all environments; published profiles can pin a narrower list.
  local env_zone_targets = {
    [n.key_global('SZ-TGT', ['SHARED', 'NETWORK'])]: {
      name: n.display_global('sz-tgt', ['shared', 'network']),
      compartment_id: n.key_global('CMP', ['NETWORK']),
      recipe_key: shared_network_recipe_key,
    } + tags(),
  } + {
    [n.key_global('SZ-TGT', [env_name, 'ENVIRONMENT'])]: {
      name: n.display_global('sz-tgt', [env_name, 'environment']),
      compartment_id: n.key_global('CMP', [env_name]),
      recipe_key: environment_recipe_key(env_name),
    } + tags(env_name)
    for env_name in security_target_env_names
  };

  // --- CIS1: cis1_pre + env-specific targets ---
  local cis1 = cis1_pre {
    security_zones_configuration+: {
      security_zones+: env_zone_targets,
    },
  };

  // --- CIS2 pre: same base as cis1_pre but with CIS L2 recipe + vaults ---
  local cis2_pre = base(2) {
    security_zones_configuration+: {
      security_zones: {
        [n.key_global('SZ-TGT', ['CIS', 'L2'])]: {
          name: n.display_global('sz-tgt', ['cis', 'l2']),
          compartment_id: 'CMP-LANDINGZONE-KEY',
          recipe_key: cis_recipe_key(2),
        } + tags(),
      },
    },

    vaults_configuration: {
      default_compartment_id: n.key_global('CMP', ['SECURITY']),

      vaults: {
        [n.key_global('VLT', ['SHARED', 'SECURITY'])]: {
          name: n.display_global('vlt', ['shared', 'security']),
        } + tags(),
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
        } + tags(),
      },
    } + default_tags,
  };

  // --- CIS2: cis2_pre + env-specific targets ---
  local cis2 = cis2_pre {
    security_zones_configuration+: {
      security_zones+: env_zone_targets,
    },
  };

  // Return all four variants
  {
    cis1_pre: cis1_pre,
    cis1: cis1,
    cis2_pre: cis2_pre,
    cis2: cis2,
  }
