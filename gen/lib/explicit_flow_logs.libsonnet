// Use network configuration keys so Terraform can plan logs before the targets exist.
function(network, document)
  if !std.objectHas(document, 'logging_configuration') then document else
  local cfg = network.network_configuration;
  local compartment(resource, fallback) =
    local id = std.get(resource, 'compartment_id');
    if id == null then fallback else id;
  local targets = std.flattenArrays([
    local category_compartment = std.get(category, 'category_compartment_id', std.get(cfg, 'default_compartment_id'));
    local vcns = std.get(category, 'vcns', {});
    std.flattenArrays([
      local vcn = vcns[vcn_key];
      local vcn_compartment = compartment(vcn, category_compartment);
      local subnets = std.get(vcn, 'subnets', {});
      [{
        key: vcn_key,
        category: 'vcn',
        name: vcn.display_name,
        compartment_id: vcn_compartment,
      }] + [
        {
          key: subnet_key,
          category: 'subnet',
          name: subnets[subnet_key].display_name,
          compartment_id: compartment(subnets[subnet_key], vcn_compartment),
        }
        for subnet_key in std.objectFields(subnets)
      ]
      for vcn_key in std.objectFields(vcns)
    ])
    for category in std.objectValues(cfg.network_configuration_categories)
  ]);
  local logging = document.logging_configuration;
  local flows = std.get(logging, 'flow_logs', {});
  local target_types = ['vcn', 'subnet'];
  local service_logs = {
    [flow_key + '-' + target.key]:
      local flow = flows[flow_key];
      {
        name: target.name + '-flow-log',
        log_group_id: flow.log_group_id,
        service: 'flowlogs',
        category: target.category,
        resource_id: target.key,
        retention_duration: std.get(flow, 'retention_duration', 90),
      } + {
        [field]: flow[field]
        for field in ['is_enabled', 'defined_tags', 'freeform_tags']
        if std.objectHas(flow, field)
      }
    for flow_key in std.objectFields(flows)
    for target in targets
    if target.category == flows[flow_key].target_resource_type &&
       std.member(flows[flow_key].target_compartment_ids, target.compartment_id)
  };
  document + {
    logging_configuration+: {
      flow_logs: {
        [key]: flows[key]
        for key in std.objectFields(flows)
        if !std.member(target_types, flows[key].target_resource_type)
      },
      service_logs: std.get(logging, 'service_logs', {}) + service_logs,
    },
  }
