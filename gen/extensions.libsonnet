local subnet_utils = import 'lib/subnets.libsonnet';
local validation = import 'lib/validation.libsonnet';
local platforms = import 'platforms.libsonnet';
local collections = import 'lib/collections.libsonnet';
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

  resolve_entry(inputs)::
    local pe = inputs.platform_entry;
    local n = inputs.naming;
    local ext_type = pe.platform_config.extension.type;
    local ext_def = self._validate_definition(
      ext_type,
      self._lookup_definition(inputs.extension_registry, pe)
    );
    local raw_ext_meta = self._raw_metadata(ext_type, ext_def, pe, n);
    local ext_meta = self._normalize_metadata(ext_type, raw_ext_meta, pe);
    local resolved_subnets = self._resolve_subnets(ext_type, pe, ext_meta);
    local routing = self._resolve_routing(inputs, pe, ext_meta);
    local render_params =
      self._render_params(inputs, pe, resolved_subnets, routing, ext_meta);
    {
      type: ext_type,
      definition: ext_def,
      metadata: ext_meta { resolved_subnets: resolved_subnets },
      resolved_subnets: resolved_subnets,
      routing: routing,
      render_params: render_params,
    },

  _lookup_definition(extension_registry, pe)::
    local ext_type = pe.platform_config.extension.type;
    assert std.objectHas(extension_registry, ext_type) :
           'Unknown extension type "%s" for platform %s/%s. Available: %s' % [
      ext_type,
      pe.scope.scope_name,
      pe.scope.platform_name,
      std.join(', ', std.objectFields(extension_registry)),
    ];
    extension_registry[ext_type],

  _validate_definition(ext_type, ext_def)::
    assert std.objectHasAll(ext_def, 'metadata') :
           'Extension "%s" must define metadata(params)' % ext_type;
    assert std.objectHasAll(ext_def, 'render') :
           'Extension "%s" must define render(params)' % ext_type;
    ext_def,

  _raw_metadata(ext_type, ext_def, pe, n)::
    local meta = ext_def.metadata({
      config_params: pe.platform_config.extension.params,
      naming: n,
      topology: pe.scope,
      scope_config:
        if std.objectHas(pe, 'scope_config') then pe.scope_config
        else {},
      platform_config: pe.platform_config,
    });
    validation.returned_object(
      meta,
      'Extension "%s" metadata(params)' % ext_type
    ),

  _normalize_metadata(ext_type, raw_ext_meta, pe)::
    local has_platform_network =
      std.objectHas(pe.platform_config, 'network') && pe.platform_config.network != null;
    local declared_network_mode =
      if std.objectHas(raw_ext_meta, 'network_mode') then raw_ext_meta.network_mode
      else 'required';
    assert std.member(['required', 'forbidden', 'optional'], declared_network_mode) :
           'Extension "%s" metadata.network_mode must be one of: required, forbidden, optional; got %s' % [
      ext_type,
      std.manifestJson(declared_network_mode),
    ];
    assert declared_network_mode != 'required' || has_platform_network :
           'Extension "%s" for platform %s/%s requires network.vcn' % [
      ext_type,
      pe.scope.scope_name,
      pe.scope.platform_name,
    ];
    assert declared_network_mode != 'forbidden' || !has_platform_network :
      'Extension "%s" for platform %s/%s does not accept platform.network because metadata.network_mode is forbidden' % [
        ext_type,
        pe.scope.scope_name,
        pe.scope.platform_name,
      ];
    local resolves_network = has_platform_network;
    assert !resolves_network || std.objectHas(raw_ext_meta, 'default_subnets') :
           'Extension "%s" must define metadata.default_subnets when network is used' % ext_type;
    raw_ext_meta {
      network_mode: declared_network_mode,
      has_network: resolves_network,
    },

  _subnet_names(ext_meta)::
    if ext_meta.has_network then
      if std.objectHas(ext_meta, 'subnet_order') then ext_meta.subnet_order
      else std.objectFields(ext_meta.default_subnets)
    else [],

  _resolve_subnets(ext_type, pe, ext_meta)::
    local subnet_names =
      self._subnet_names(ext_meta);
    assert !ext_meta.has_network || collections.all([
      std.objectHas(ext_meta.default_subnets, sn)
      for sn in subnet_names
    ]) : 'Extension "%s" subnet_order contains names not in default_subnets: %s' % [
      ext_type,
      std.join(', ', [sn for sn in subnet_names if !std.objectHas(ext_meta.default_subnets, sn)]),
    ];
    local fixed_subnets = if std.objectHas(ext_meta, 'fixed_subnets') then ext_meta.fixed_subnets else {};
    local required_names = subnet_names + std.objectFields(fixed_subnets);
    local subnet_label =
      'Platform %s.network.subnets for extension %s' % [pe.scope.platform_name, ext_type];
    local resolved_subnets =
      if ext_meta.has_network then
        if pe.platform_config.network.subnets != null then
          subnet_utils.validate_subnet_map(
            pe.platform_config.network.subnets,
            required_names,
            subnet_label,
            pe.platform_config.network.vcn
          )
        else
          local allocated = subnet_utils.auto_subnets(
            pe.platform_config.network.vcn,
            [{ name: sn_name, size: ext_meta.default_subnets[sn_name] } for sn_name in subnet_names]
          );
          if std.length(fixed_subnets) == 0 then allocated
          else subnet_utils.validate_subnet_map(allocated + fixed_subnets, required_names, subnet_label, pe.platform_config.network.vcn)
      else null;
    resolved_subnets,

  _resolve_routing(inputs, pe, ext_meta)::
    local hub_has_spoke_natgw =
      if std.objectHas(inputs, 'hub_has_spoke_natgw') then inputs.hub_has_spoke_natgw
      else true;
    if ext_meta.has_network then
      platforms.build_extension_route_targets({
        platform_entry: pe,
        routed_vcn_entries: inputs.routed_vcn_entries,
        naming: inputs.naming,
        hub_vcn_cidr: inputs.hub_vcn_cidr,
        hub_lb_cidr:
          if std.objectHas(inputs, 'hub_lb_cidr') then inputs.hub_lb_cidr
          else null,
        hub_has_spoke_natgw: hub_has_spoke_natgw,
      })
    else null,

  _render_params(inputs, pe, resolved_subnets, routing, ext_meta)::
    {
      config: if std.objectHas(inputs, 'config') then inputs.config else {},
      config_params: pe.platform_config.extension.params,
      platform_config: pe.platform_config,
      cis_level: inputs.cis_level,
      bastion: if std.objectHas(inputs, 'bastion') then inputs.bastion else null,
      network:
        if ext_meta.has_network then
          { vcn: pe.platform_config.network.vcn, subnets: resolved_subnets }
        else null,
      naming: inputs.naming,
      topology: pe.scope,
      scope_config:
        if std.objectHas(pe, 'scope_config') then pe.scope_config
        else {},
      routing: routing,
    },

  resolve(inputs)::
    local extension_registry = inputs.extension_registry;
    local extension_entries = inputs.extension_entries;
    local component_summary = extension_components.summarize(extension_entries);
    local results = std.map(
      function(entry)
        local entry_with_summary = entry {
          scope_config+: {
            extension_components: component_summary.extension_components,
            extension_shared_components: component_summary.extension_shared_components,
            extension_entry_components: component_summary.entry_components(entry),
            extension_entry_uses_publication_components:
              component_summary.entry_uses_publication_components(entry),
            extension_has_networks: component_summary.extension_has_networks,
          },
        };
        local resolved = self.resolve_entry(inputs { platform_entry: entry_with_summary });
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
    }
    + {
      [key]: merge_contribution(contribution_results, key)
      for key in standard_contribution_keys
    }
    + {
      extra: merge_extra_contributions(contribution_results),
    },
}
