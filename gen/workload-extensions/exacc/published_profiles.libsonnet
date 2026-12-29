local notification_emails = {
  default: ['exacc-platform-team@example.com'],
  db_workloads: ['exacc-db-team@example.com'],
  infra_workloads: ['exacc-infra-team@example.com'],
  projects: ['exacc-project-team@example.com'],
};

local exacc_platform(projects=null, components=null) = {
  [if components != null then 'publication_components']: components,
  extension: {
    type: 'exacc',
    params: {
      [if projects != null then 'project_db_compartments']: projects,
      notification_emails: {
        [key]: notification_emails[key]
        for key in std.objectFields(notification_emails)
        if key != 'projects' || projects != null
      },
    },
  },
};

local infra_only = { infrastructure: true, database: false };
local db_only = { infrastructure: false, database: true };
local infra_and_db = { infrastructure: true, database: true };
local env_names = ['prod', 'preprod'];
local projects = ['proj1'];
local base = {
  region: 'eu-frankfurt-1',
  region_short_name: 'fra',
  realm: 'oc1',
  security_targets: ['prod'],
  hub: {
    kind: 'hub_e',
    network: { vcn: '10.0.0.0/21' },
  },
  environments: {
    [name]: { projects: { [project]: {} for project in projects } }
    for name in env_names
  },
};
local environment_platforms(components) = {
  environments: {
    [name]: base.environments[name] + {
      platforms: { exacc: exacc_platform(projects=projects, components=components) },
    }
    for name in env_names
  },
};

{
  notification_emails: notification_emails,

  hub_e_prod_preprod_exacc_config: base + {
    shared_platforms: {
      exacc: exacc_platform(projects={ [name]: projects for name in env_names }),
    },
  },

  hub_e_prod_preprod_exacc_uc1_config: self.hub_e_prod_preprod_exacc_config,

  hub_e_prod_preprod_exacc_uc2_config: base + environment_platforms(db_only) + {
    shared_platforms: { exacc: exacc_platform(components=infra_only) },
  },

  hub_e_prod_preprod_exacc_uc3_config: base + environment_platforms(infra_and_db),
}
