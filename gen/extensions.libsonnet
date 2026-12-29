local subnet_utils = import 'lib/subnets.libsonnet';
local validation = import 'lib/validation.libsonnet';
local routed_vcns = import 'lib/routed_vcns.libsonnet';
local extension_components = import 'lib/extension_components.libsonnet';

{
  local standard_contribution_keys = [
    'network',
    'iam',
    'governance',
    'security_cis1',
    'security_cis2',
    'observability_cis1',
    'observability_cis2',
  ],

  local reserved_extra_keys = [
    'network_pre',
    'network_backends',
    'security_cis1_pre',
    'security_cis2_pre',
    'security_zones_environment_cis1',
    'security_zones_environment_cis2',
    'observability_cis1_pre',
    'observability_cis2_pre',
  ],

  local validate_contributions(value, label, has_network) =
    local contributions = validation.returned_object(value, label);
    assert has_network || !std.objectHas(contributions, 'network') :
           '%s cannot contribute network without a networked platform' % label;
    contributions,

  local merge_contribution(results, key) =
    std.foldl(
      function(acc, ext)
        if std.objectHas(ext.contributions, key) then acc + ext.contributions[key]
        else acc,
      results,
      {}
    ),

  local merge_extra_contributions(results) =
    std.foldl(
      function(acc, ext)
        std.foldl(
          function(next, key)
            assert !std.member(reserved_extra_keys, key) :
                   'Extension output "%s.json" is reserved for core configuration' % key;
            if std.objectHas(next, key) then next { [key]+: ext.contributions[key] }
            else next { [key]: ext.contributions[key] },
          [
            key
            for key in std.objectFields(ext.contributions)
            if !std.member(standard_contribution_keys, key)
          ],
          acc
        ),
      results,
      {}
    ),

  local aggregate_results(results) = [
    {
      type: extension_type,
      contributions: validate_contributions(
        definition.aggregate(type_results),
        'Extension "%s" aggregate(results)' % extension_type,
        std.length([result for result in type_results if result.metadata.has_network]) > 0
      ),
    }
    for extension_type in std.uniq(std.sort([result.type for result in results]))
    for type_results in [[result for result in results if result.type == extension_type]]
    for definition in [type_results[0].definition]
    if std.objectHasAll(definition, 'aggregate')
  ],

  select_entries_by_type(extension_entries, extension_type)::
    [
      entry
      for entry in extension_entries
      if entry.platform_config.extension.type == extension_type
    ],

  entries_by_type(extension_entries, extension_type, publication_label)::
    local entries = self.select_entries_by_type(extension_entries, extension_type);
    assert std.length(entries) > 0 :
           '%s publication requires at least one %s platform' % [publication_label, extension_type];
    entries,

  resolve_by_type(inputs)::
    local extension_type = inputs.extension_type;
    local extension_definition =
      if std.objectHas(inputs, 'extension_definition') then inputs.extension_definition
      else inputs.extension_def;
    local entries = self.entries_by_type(
      inputs.extension_entries,
      extension_type,
      inputs.publication_label
    );
    local state = self.resolve(inputs {
      extension_registry: { [extension_type]: extension_definition },
      extension_entries: entries,
    });
    {
      entries: entries,
      state: state,
    },

  local lookup_definition(registry, kind, scope) =
    assert std.objectHas(registry, kind) :
           'Unknown extension type "%s" for platform %s/%s. Available: %s' % [
      kind,
      scope.scope_name,
      scope.platform_name,
      std.join(', ', std.objectFields(registry)),
    ];
    local definition = registry[kind];
    assert std.objectHasAll(definition, 'metadata') : 'Extension "%s" must define metadata(params)' % kind;
    assert std.objectHasAll(definition, 'render') : 'Extension "%s" must define render(params)' % kind;
    definition,

  local normalize_metadata(kind, value, entry) =
    local metadata = validation.returned_object(value, 'Extension "%s" metadata(params)' % kind);
    local has_network = std.objectHas(entry.platform_config, 'network') && entry.platform_config.network != null;
    local mode = std.get(metadata, 'network_mode', 'required', inc_hidden=false);
    assert std.member(['required', 'forbidden', 'optional'], mode) :
           'Extension "%s" metadata.network_mode must be one of: required, forbidden, optional; got %s' % [
      kind, std.manifestJson(mode),
    ];
    assert mode != 'required' || has_network :
           'Extension "%s" for platform %s/%s requires network.vcn' % [
      kind, entry.scope.scope_name, entry.scope.platform_name,
    ];
    assert mode != 'forbidden' || !has_network :
           'Extension "%s" for platform %s/%s does not accept platform.network because metadata.network_mode is forbidden' % [
      kind, entry.scope.scope_name, entry.scope.platform_name,
    ];
    assert !has_network || std.objectHas(metadata, 'default_subnets') :
           'Extension "%s" must define metadata.default_subnets when network is used' % kind;
    metadata + { network_mode: mode, has_network: has_network },

  local resolve_subnets(kind, metadata, entry) =
    if !metadata.has_network then null else
      local network = entry.platform_config.network;
      local names = std.get(metadata, 'subnet_order', std.objectFields(metadata.default_subnets), inc_hidden=false);
      local unknown = [name for name in names if !std.objectHas(metadata.default_subnets, name)];
      assert std.length(unknown) == 0 :
             'Extension "%s" subnet_order contains names not in default_subnets: %s' % [kind, std.join(', ', unknown)];
      local label = 'Platform %s.network.subnets for extension %s' % [entry.scope.platform_name, kind];
      if network.subnets != null then subnet_utils.validate_subnet_map(network.subnets, names, label, network.vcn)
      else subnet_utils.auto_subnets(network.vcn, [
        { name: name, size: metadata.default_subnets[name] }
        for name in names
      ]),

  resolve_entry(inputs)::
    local entry = inputs.platform_entry;
    local extension = entry.platform_config.extension;
    local definition = lookup_definition(inputs.extension_registry, extension.type, entry.scope);
    local params = {
      config_params: extension.params,
      naming: inputs.naming,
      topology: entry.scope,
      scope_config: std.get(entry, 'scope_config', {}, inc_hidden=false),
      platform_config: entry.platform_config,
    };
    local metadata = normalize_metadata(extension.type, definition.metadata(params), entry);
    local subnets = resolve_subnets(extension.type, metadata, entry);
    local routing = if metadata.has_network then routed_vcns.platform_targets(inputs) else null;
    {
      type: extension.type,
      definition: definition,
      metadata: metadata + { resolved_subnets: subnets },
      resolved_subnets: subnets,
      routing: routing,
      render_params: params + {
        config: std.get(inputs, 'config', {}, inc_hidden=false),
        cis_level: inputs.cis_level,
        bastion: std.get(inputs, 'bastion', inc_hidden=false),
        network:
          if metadata.has_network then { vcn: entry.platform_config.network.vcn, subnets: subnets }
          else null,
        routing: routing,
      },
    },

  resolve(inputs)::
    local extension_entries = inputs.extension_entries;
    local component_summary = extension_components.summarize(extension_entries);
    local results = std.mapWithIndex(
      function(index, entry)
        local scoped_entry = entry + { scope_config+: component_summary.scope_fields(index) };
        local resolved = self.resolve_entry(inputs + { platform_entry: scoped_entry });
        local ext_contributions = validate_contributions(
          resolved.definition.render(resolved.render_params),
          'Extension "%s" render(params)' % resolved.type,
          resolved.metadata.has_network
        );
        assert !resolved.metadata.has_network || std.objectHas(ext_contributions, 'network') :
               'Extension "%s" is missing required contribution "network"' % resolved.type;
        {
          type: resolved.type,
          definition: resolved.definition,
          metadata: resolved.metadata,
          render_params: resolved.render_params,
          contributions: ext_contributions,
        },
      extension_entries
    );
    local contribution_results = results + aggregate_results(results);
    {
      results: results,
      extra: merge_extra_contributions(contribution_results),
    } + {
      [key]: merge_contribution(contribution_results, key)
      for key in standard_contribution_keys
    },
}
