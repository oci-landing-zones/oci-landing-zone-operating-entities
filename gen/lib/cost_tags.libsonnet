local prefix = 'tagns-lz-cost-governance.tag-lz-';
local settings(config) = std.get(config, 'cost_governance', {});
local enabled(config) = std.objectHas(config, 'cost_governance') && std.get(settings(config), 'enable_tags', true);
local labels_enabled(config) = enabled(config) && std.get(settings(config), 'tag_resource_labels', false);

{
  enabled:: enabled,
  labels_enabled:: labels_enabled,

  for_scope(config, platform, environment='shared', project='notapplicable', explicit={})::
    if !labels_enabled(config) then explicit else
    local governance = settings(config);
    local values = {
      [prefix + 'cost-center']: 'tobedefined',
      [prefix + 'business-unit']: 'tobedefined',
      [prefix + 'owner']: 'tobedefined',
      [prefix + 'platform']: platform,
      [prefix + 'environment']: environment,
      [prefix + 'project']: project,
    } + explicit;
    local assignments = std.get(governance, 'cost_center_assignments', {});
    local matches(rule, dimension) =
      local allowed = std.get(rule, dimension, null);
      allowed == null || std.length(allowed) == 0 || std.member(allowed, values[prefix + dimension]);
    local centers = [
      center for center in std.objectFields(assignments)
      if std.all([matches(assignments[center], dimension) for dimension in ['platform', 'environment', 'project']])
    ];
    local center =
      if values[prefix + 'cost-center'] != 'tobedefined' then values[prefix + 'cost-center'] else
      assert std.length(centers) <= 1 : 'Multiple cost centers match a resource: ' + std.join(', ', centers);
      if std.length(centers) == 1 then centers[0] else 'tobedefined';
    local units = std.get(governance, 'cost_center_business_units', {});
    values + {
      [prefix + 'cost-center']: center,
      [if std.objectHas(units, center) then prefix + 'business-unit']: units[center],
      [if std.objectHas(governance, 'owner_email') then prefix + 'owner']: governance.owner_email,
    },

  field(config, platform, environment='shared', project='notapplicable', explicit={}, field='defined_tags')::
    local tags = self.for_scope(config, platform, environment, project, explicit);
    if labels_enabled(config) || std.length(explicit) > 0 then { [field]: tags } else {},
}
