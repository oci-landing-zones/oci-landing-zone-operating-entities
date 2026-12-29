local notification_emails = {
  default: ['exacs-platform-team@example.com'],
  db_workloads: ['exacs-db-team@example.com'],
  infra_workloads: ['exacs-infra-team@example.com'],
  projects: ['exacs-project-team@example.com'],
};

local exacs_params(projects=null) = {
  [if projects != null then 'project_db_compartments']: projects,
  notification_emails: notification_emails,
};

local infra_only = { infrastructure: true, database: false };
local db_only = { infrastructure: false, database: true };
local infra_and_db = { infrastructure: true, database: true };

local exacs_extension(projects=null, components=null) = {
  [if components != null then 'publication_components']: components,
  extension: {
    type: 'exacs',
    params: exacs_params(projects),
  },
};

local environment_networks = {
  prod: { projects: '10.0.64.0/21', exacs: '10.0.104.0/21' },
  preprod: { projects: '10.0.128.0/21', exacs: '10.0.168.0/21' },
};
local environments = std.objectFields(environment_networks);
local projects = ['proj1'];

local base_prod_preprod_config(hub_kind) = {
  region: 'eu-frankfurt-1',
  region_short_name: 'fra',
  realm: 'oc1',
  security_targets: ['prod'],
  hub: {
    kind: hub_kind,
    network: { vcn: '10.0.0.0/21' },
  },
  environments: {
    [name]: {
      project_network: { network: { vcn: environment_networks[name].projects } },
      projects: { [project]: {} for project in projects },
    }
    for name in environments
  },
};

local environment_platforms(base, components) = {
  environments: {
    [name]: base.environments[name] + {
      platforms: {
        exacs: exacs_extension(projects=projects, components=components) + {
          network: { vcn: environment_networks[name].exacs },
        },
      },
    }
    for name in environments
  },
};

local prod_preprod_exacs_uc1_config(hub_kind) = base_prod_preprod_config(hub_kind) + {
  shared_platforms: {
    exacs: exacs_extension(
      projects={ [name]: projects for name in environments },
      components=infra_and_db
    ) + {
      network: { vcn: '10.0.24.0/21' },
    },
  },
};

local prod_preprod_exacs_uc2_config(hub_kind) =
  local base = base_prod_preprod_config(hub_kind);
  base + environment_platforms(base, db_only) + {
    shared_platforms: { exacs: exacs_extension(components=infra_only) },
  };

local prod_preprod_exacs_uc3_config(hub_kind) =
  local base = base_prod_preprod_config(hub_kind);
  base + environment_platforms(base, infra_and_db);

{
  notification_emails: notification_emails,

  hub_a_prod_preprod_exacs_uc1_config: prod_preprod_exacs_uc1_config('hub_a'),
  hub_e_prod_preprod_exacs_uc1_config: prod_preprod_exacs_uc1_config('hub_e'),
  hub_a_prod_preprod_exacs_uc2_config: prod_preprod_exacs_uc2_config('hub_a'),
  hub_e_prod_preprod_exacs_uc2_config: prod_preprod_exacs_uc2_config('hub_e'),
  hub_a_prod_preprod_exacs_uc3_config: prod_preprod_exacs_uc3_config('hub_a'),
  hub_e_prod_preprod_exacs_uc3_config: prod_preprod_exacs_uc3_config('hub_e'),
}
