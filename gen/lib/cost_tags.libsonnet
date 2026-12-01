local prefix = 'tagns-lz-cost-governance.tag-lz-';
local settings(config) = std.get(config, 'cost_governance', {});
local enabled(config) = std.objectHas(config, 'cost_governance') && std.get(settings(config), 'tags_enabled', true);
local dimensions = ['platform', 'environment', 'project'];
local unrestricted(values) = values == null || std.length(values) == 0;
local bucket_key(dimension, value) = dimension + ':' + value;

local matching_centers(governance, values) =
  local assignments = std.get(governance, 'cost_center_assignments', {});
  local buckets = std.get(governance, 'assignment_buckets', null);
  local matches(center, remaining) =
    std.all([
      local allowed = std.get(assignments[center], dimension, null);
      unrestricted(allowed) || std.member(allowed, values[prefix + dimension])
      for dimension in remaining
    ]);
  if buckets == null then
    [center for center in std.objectFields(assignments) if matches(center, dimensions)]
  else
    local candidates(i) =
      local dimension = dimensions[i];
      local value = values[prefix + dimension];
      if std.type(value) == 'string' then std.get(buckets, bucket_key(dimension, value), []) else [];
    std.get(buckets, '', []) + [
      center
      for i in std.range(0, std.length(dimensions) - 1)
      for center in candidates(i)
      if matches(center, dimensions[i + 1:])
    ];

{
  enabled:: enabled,

  // Bucket each rule by its first restricted dimension. Later filters are
  // evaluated only for candidate rules, as in the original ordered match.
  assignment_buckets(assignments)::
    std.foldl(
      function(buckets, center)
        local rule = assignments[center];
        local first(i=0) =
          if i == std.length(dimensions) then null
          else if unrestricted(std.get(rule, dimensions[i], null)) then first(i + 1)
          else dimensions[i];
        local dimension = first();
        if dimension == null then buckets { ''+: [center] }
        else std.foldl(
          function(acc, value) acc { [bucket_key(dimension, value)]+: [center] },
          rule[dimension],
          buckets
        ),
      std.objectFields(assignments),
      {}
    ),

  for_scope(config, platform, environment='shared', project='notapplicable', explicit={})::
    if !enabled(config) then explicit else
      local governance = settings(config);
      local values = {
        [prefix + 'cost-center']: 'tobedefined',
        [prefix + 'business-unit']: 'tobedefined',
        [prefix + 'owner']: 'tobedefined',
        [prefix + 'platform']: platform,
        [prefix + 'environment']: environment,
        [prefix + 'project']: project,
      } + explicit;
      local center =
        if values[prefix + 'cost-center'] != 'tobedefined' then values[prefix + 'cost-center'] else
          local centers = matching_centers(governance, values);
          assert std.length(centers) <= 1 : 'Multiple cost centers match a resource: ' + std.join(', ', std.sort(centers));
          if std.length(centers) == 1 then centers[0] else 'tobedefined';
      local units = std.get(governance, 'cost_center_business_units', {});
      values {
        [prefix + 'cost-center']: center,
        [if std.objectHas(units, center) then prefix + 'business-unit']: units[center],
        [if std.objectHas(governance, 'default_owner_email') then prefix + 'owner']: governance.default_owner_email,
      },

  field(config, platform, environment='shared', project='notapplicable', explicit={}, field='defined_tags')::
    local tags = self.for_scope(config, platform, environment, project, explicit);
    if enabled(config) || std.length(explicit) > 0 then { [field]: tags } else {},
}
