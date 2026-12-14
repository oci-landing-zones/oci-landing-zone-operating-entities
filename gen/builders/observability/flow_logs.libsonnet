// Build the logging configuration for caller-selected scopes.
// Each scope supplies naming segments, a tagging environment, and the network
// and security compartments used for targets and log groups, respectively.
// A platform can restrict its targets to the network categories it publishes.
local cost_tags = import '../../lib/cost_tags.libsonnet';

function(config, n, scopes)
  local group_key(scope) = n.key_global('LGRP', scope.key_segments + ['VCN', 'FLOW']);
  local tags(scope) = cost_tags.field(config, 'observability', scope.environment);
  {
    default_compartment_id: n.key_global('CMP', ['SECURITY']),
    flow_logs+: std.foldl(
      function(logs, scope) logs + {
        [n.key_global('LOG', scope.key_segments + [resource, 'FLOW'])]: {
          log_group_id: group_key(scope),
          target_compartment_ids: [scope.compartment_id],
          target_resource_type: resource,
          [if std.objectHas(scope, 'network_category_keys') then '_network_category_keys']:: scope.network_category_keys,
        } + tags(scope)
        for resource in ['subnet', 'vcn']
      },
      scopes,
      {}
    ),
    log_groups+: std.foldl(
      function(groups, scope) groups + {
        [group_key(scope)]: {
          name: n.display_global('lgrp', scope.name_segments + ['vcn', 'flow']),
          compartment_id: scope.security_compartment_id,
        } + tags(scope),
      },
      scopes,
      {}
    ),
  } + cost_tags.field(config, 'observability', field='default_defined_tags')
