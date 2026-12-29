// render(inputs) returns ExaDB administrator groups and policies for one platform.
// Shared policies target role tags. Environment and project policies target compartment paths.
local collections = import '../../lib/collections.libsonnet';
local cost_tags = import '../../lib/cost_tags.libsonnet';
local identity_domain = import '../../lib/identity_domain.libsonnet';
local bastion_policies = import '../../builders/iam/bastion_policies.libsonnet';

{
  render(inputs)::
    local tags(environment='shared', project='notapplicable') = cost_tags.field(inputs.config, 'iam', environment, project);
    local product = inputs.product;
    local n = inputs.naming;
    local descriptions = inputs.descriptions;
    local model = inputs.model;
    local scope = inputs.scope;
    local tag_key = inputs.tag_key;
    local components =
      if std.objectHas(inputs, 'components') then inputs.components
      else { infrastructure: true, database: true };
    local aggregate_components =
      if std.objectHas(inputs, 'aggregate_components') then inputs.aggregate_components
      else components;
    local shared_components =
      if std.objectHas(inputs, 'shared_components') then inputs.shared_components
      else { infrastructure: false, database: false };
    local is_shared_scope = scope.scope_type == 'shared';
    local has_infra_admin = components.infrastructure || components.database;
    local product_upper = std.asciiUpper(product.code);
    local has_platform_peers = product.code == 'exacs' && std.get(inputs, 'has_platform_peers', false);
    local domain_display = identity_domain.common_name(inputs.config);
    local domain_grp(grp_name) = identity_domain.group(domain_display, grp_name);

    local exclusions(attribute, values) = std.join(', ', [
      "%s !='%s'" % [attribute, value]
      for value in values
    ]);
    local allow(groups, verb, resource, compartment, condition=null) =
      'allow group %s to %s %s in compartment %s' % [groups, verb, resource, compartment]
      + (if condition == null then '' else ' where ' + condition);
    local in_compartment(groups, compartment) =
      function(verb, resource, except=null)
        allow(groups, verb, resource, compartment, condition=if except == null then null else 'all{%s}' % except);
    local with_role_tag(groups, tag_value) =
      local condition = "sets-intersect(target.resource.compartment.tag.%s, ('%s'))" % [tag_key, tag_value];
      function(verb, resource, except=null)
        allow(
          groups, verb, resource, 'cmp-landingzone',
          condition=if except == null then condition else 'all{%s, %s}' % [condition, except]
        );
    local grants(grant, verb, resources) = [grant(verb, resource) for resource in resources];
    local platform_access(workloads, notifications) = [
      workloads('read', 'all-resources'),
      workloads('manage', 'alarms'),
      workloads('manage', 'metrics'),
      workloads('read', 'audit-events'),
      workloads('read', 'work-requests'),
      workloads('manage', 'cloudevents-rules'),
      notifications('manage', 'ons-family'),
    ];

    local scope_name(spec) =
      std.join('-', [std.asciiLower(s) for s in spec.scope.name_segments]);
    local environment_name = std.join('-', [std.asciiLower(s) for s in scope.name_segments]);
    local platform_scope_name = if is_shared_scope then 'global' else environment_name;
    local platform_scope_segments = if is_shared_scope then ['GLOBAL'] else scope.key_segments;
    local platform_group_name(role) = 'grp-lz-%s-%s-%s-admin' % [
      platform_scope_name, product.code, std.asciiLower(role),
    ];
    local admin_segments(role) = [product_upper, role, 'ADMIN'];
    // ExaDB-C@C shared group keys predate product-qualified keys.
    local group_segments(role) =
      if is_shared_scope && product.code == 'exacc' then [role, 'ADMIN'] else admin_segments(role);
    local scope_tags = if is_shared_scope then tags() else tags(scope.scope_name);
    local platform_policy_compartment =
      if is_shared_scope then 'CMP-LANDINGZONE-KEY' else n.key_global('CMP', scope.key_segments);
    local project_group_name(spec) =
      'grp-lz-%s-%s-%s-admin' % [
        scope_name(spec),
        std.asciiLower(spec.project_name),
        product.code,
      ];
    local project_policy_name(spec) =
      'pcy-lz-%s-%s-%s-admin' % [
        scope_name(spec),
        product.code,
        std.asciiLower(spec.project_name),
      ];
    local infra_resource = product.resources.infrastructure;
    local vmcluster_resource = product.resources.vmclusters;
    local autonomous_vmcluster_resource = product.resources.autonomous_vmclusters;
    local environment_platform_path =
      'cmp-lz-%s-platform:%s' % [environment_name, scope.compartment_name];
    local environment_infra_path =
      '%s:%s-infra' % [environment_platform_path, scope.compartment_name];
    local environment_db_path =
      '%s:%s-db' % [environment_platform_path, scope.compartment_name];
    local environment_network_path = 'cmp-lz-%s-network' % environment_name;
    local environment_security_path = 'cmp-lz-%s-security' % environment_name;

    local admin_group(role, description) = {
      [n.key_global('GRP', platform_scope_segments + group_segments(role))]: scope_tags + {
        name: platform_group_name(role),
        description: description,
      },
    };
    local platform_groups =
      (if components.database then admin_group(
        'DB', if is_shared_scope then descriptions.global_db_group else descriptions.environment_db_group(scope)
      ) else {})
      + (if has_infra_admin then admin_group(
        'INFRA', if is_shared_scope then descriptions.global_infra_group else descriptions.environment_infra_group(scope)
      ) else {});
    local project_groups = {
      [n.key_global('GRP', spec.scope.key_segments + [product_upper, spec.project_name, 'ADMIN'])]: tags(spec.scope.scope_name, spec.project_name) + {
        name: project_group_name(spec),
        description: descriptions.project_group(spec.scope, spec.project_name),
      }
      for spec in model.specs
    };

    local infra_setup(infra) = grants(infra, 'manage', [
      infra_resource, 'scheduling-policies', 'scheduling-windows', 'execution-windows',
      'orm-stacks', 'orm-jobs', 'orm-config-source-providers',
    ]);
    local manage_vmcluster(db) = db(
      'manage', vmcluster_resource,
      except=exclusions('request.permission', product.iam.infra_vmcluster_excluded_permissions)
    );
    local administer_vmclusters(db, network) =
      grants(db, 'manage', ['dbnode-console-connection', 'dbnode-console-history', autonomous_vmcluster_resource])
      + grants(network, 'use', ['subnets', 'vnics', 'dns'])
      + [db('manage', 'db-nodes')];
    local db_setup(db) = grants(db, 'manage', ['orm-stacks', 'orm-jobs', 'data-safe-family']);
    local use_infrastructure(infra) = infra(
      'use', infra_resource,
      except=exclusions('request.operation', product.iam.db_infrastructure_excluded_operations)
    );
    local administer_databases(db, network) = [
      db('use', vmcluster_resource, except=exclusions('request.permission', product.iam.db_vmcluster_excluded_permissions)),
    ] + grants(db, 'manage', [
      'backups', 'database-software-image', 'db-homes', 'databases', 'pluggable-databases',
      'autonomous-databases', 'autonomous-backups', 'autonomous-container-databases',
    ]) + [
      db('use', autonomous_vmcluster_resource),
      network('read', 'virtual-network-family'),
    ];

    local platform_grants(role) =
      local group = domain_grp(platform_group_name(role));
      {
        infra: if is_shared_scope then with_role_tag(group, product.tags.infra) else in_compartment(group, environment_infra_path),
        db: if is_shared_scope then with_role_tag(group, product.tags.db) else in_compartment(group, environment_db_path),
        network: if is_shared_scope then with_role_tag(group, 'lz-network-admin') else in_compartment(group, environment_network_path),
      };
    local infrastructure_statements =
      local grant = platform_grants('INFRA');
      // Shared policy grants DB server access with VM cluster administration.
      if is_shared_scope then
        (if aggregate_components.infrastructure then infra_setup(grant.infra) else [])
        + (if aggregate_components.database then
             [manage_vmcluster(grant.db), grant.infra('use', 'dbservers')] + administer_vmclusters(grant.db, grant.network)
           else [])
      else
        (if components.infrastructure then infra_setup(grant.infra) + [grant.infra('use', 'dbservers')] else [])
        + (if components.database then [manage_vmcluster(grant.db)] + administer_vmclusters(grant.db, grant.network) else []);
    local database_statements =
      local grant = platform_grants('DB');
      if is_shared_scope then
        db_setup(grant.db) + [use_infrastructure(grant.infra)] + administer_databases(grant.db, grant.network)
      else
        (if components.infrastructure then [use_infrastructure(grant.infra)] else [])
        + db_setup(grant.db) + administer_databases(grant.db, grant.network);

    local admin_policy(role, description, statements) = {
      [n.key_global('PCY', platform_scope_segments + admin_segments(role))]: scope_tags + {
        name: 'pcy-lz-%s-%s-%s-admin' % [platform_scope_name, product.code, std.asciiLower(role)],
        description: description,
        compartment_id: platform_policy_compartment,
        statements: statements,
      },
    };
    local infrastructure_policy = if has_infra_admin then admin_policy(
      'INFRA',
      if is_shared_scope then descriptions.global_infra_policy else descriptions.environment_infra_policy(scope),
      infrastructure_statements
    ) else {};
    local database_policy = if components.database then admin_policy(
      'DB',
      if is_shared_scope then descriptions.global_db_policy else descriptions.environment_db_policy(scope),
      database_statements
    ) else {};
    local generic_policy = if has_infra_admin then {
      [n.key_global('PCY', platform_scope_segments + admin_segments('GENERIC'))]: scope_tags + {
        name: 'pcy-lz-%s-%s-generic' % [platform_scope_name, product.code],
        description: if is_shared_scope then descriptions.global_generic_policy else descriptions.environment_generic_policy(scope),
        compartment_id: if is_shared_scope then 'TENANCY-ROOT' else platform_policy_compartment,
        local groups = std.join(',',
          (if has_infra_admin then [domain_grp(platform_group_name('INFRA'))] else [])
          + (if components.database then [domain_grp(platform_group_name('DB'))] else [])
        ),
        statements:
          if is_shared_scope then
            local grant = with_role_tag(groups, product.tags.admin);
            [
              'allow group %s to use cloud-shell in tenancy' % groups,
              'allow group %s to read compartments in tenancy' % groups,
            ] + platform_access(grant, grant)
          else
            platform_access(in_compartment(groups, environment_platform_path), in_compartment(groups, environment_security_path)),
      },
    } else {};

    local admin_policies = infrastructure_policy + database_policy + generic_policy;
    local admin_policies_with_peers = if has_platform_peers && !is_shared_scope then {
      [key]:
        local policy = admin_policies[key];
        if key in super then
          local previous = super[key];
          assert previous.compartment_id == policy.compartment_id :
                 'Cannot combine policy %s across attachment compartments' % key;
          policy { statements: collections.unique(previous.statements + policy.statements) }
        else policy
      for key in std.objectFields(admin_policies)
    } else admin_policies;

    local shared_exacs_hosts = std.get(shared_components, 'infrastructure_platforms', []);
    local single_shared_host =
      if has_platform_peers && std.length(shared_exacs_hosts) == 1 then shared_exacs_hosts[0]
      else null;
    local shared_infrastructure_use_policy =
      if !is_shared_scope && has_infra_admin && components.database && shared_components.infrastructure then {
        [n.key_global('PCY', scope.key_segments + [product_upper, 'SHARED', 'INFRA', 'USE'])]: tags(scope.scope_name) + {

          name: 'pcy-lz-%s-%s-shared-infra-use' % [environment_name, product.code],
          description:
            'Grants the %s environment %s infrastructure and database administration groups the shared infrastructure dependency permissions required by VMC, AVMC, and ACD operations.' % [
              scope.scope_long_title,
              product.display,
            ],
          compartment_id: n.key_global('CMP', ['SHARED', if single_shared_host != null then single_shared_host else scope.platform_name]),
          local groups = std.join(',', [
            domain_grp(platform_group_name('INFRA')),
            domain_grp(platform_group_name('DB')),
          ]),
          local host = if single_shared_host != null then std.asciiLower(single_shared_host) else product.code,
          local grant = in_compartment(groups, 'cmp-lz-shared-%s-infra' % host),
          statements: [use_infrastructure(grant), grant('use', 'dbservers')],
        },
      } else {};

    local project_policies = {
      [n.key_global('PCY', spec.scope.key_segments + [product_upper, spec.project_name, 'ADMIN'])]: tags(spec.scope.scope_name, spec.project_name) + {

        name: project_policy_name(spec),
        description: descriptions.project_policy(spec.scope, spec.project_name),
        compartment_id: inputs.project_db_key(spec.scope, spec.project_name),
        local grp_name = project_group_name(spec),
        local grant = in_compartment(domain_grp(grp_name), inputs.project_db_name(spec.scope, spec.project_name)),
        statements: platform_access(grant, grant) + grants(grant, 'manage', ['autonomous-databases', 'autonomous-backups']),
      }
      for spec in model.specs
    };

    local acd_platform_segments =
      if has_platform_peers && scope.platform_name != product.code then ['PLATFORM', scope.platform_name]
      else [];
    local platform_acd_read_policy = if std.length(model.specs) > 0 then {
      [n.key_global('PCY', scope.key_segments + [product_upper] + acd_platform_segments + ['PROJECT', 'ACD', 'READ'])]: tags(scope.scope_name) + {
        name: n.display_global('pcy', scope.name_segments + [product.code] + acd_platform_segments + ['project', 'acd', 'read']),
        description: 'Grants %s Project DBA groups read access to the hosting Autonomous Container Databases.' % product.display,
        compartment_id: inputs.platform_db_key,
        statements: [
          'allow group %s to read autonomous-container-databases in compartment %s' % [
            domain_grp(project_group_name(spec)),
            inputs.platform_db_name,
          ]
          for spec in model.specs
        ],
      },
    } else {};

    local groups = platform_groups + project_groups;
    {
      groups: groups,
      policies:
        admin_policies_with_peers
        + shared_infrastructure_use_policy
        + project_policies
        + platform_acd_read_policy
        + bastion_policies(
          inputs.bastion,
          n,
          [groups[key].name for key in std.objectFields(groups)],
          scope.key_segments + ['PLATFORM', scope.platform_name],
          environment=scope.scope_name,
          config=inputs.config
        ),
    },
}
