// OKE render context and customer-authored parameter validation.

local cidrs = import '../../../lib/cidrs.libsonnet';
local public_lb = import './oke_public_load_balancer.libsonnet';
local database = import './oke_database.libsonnet';
local streaming = import './oke_streaming.libsonnet';

{
  build(params, metadata)::
  assert std.objectHas(params.config_params, 'kubernetes_version') : 'oke_simple requires config_params.kubernetes_version';
  assert std.objectHas(params.config_params, 'services_cidr') : 'oke_simple requires config_params.services_cidr';
  assert std.objectHas(params.config_params, 'api_endpoint_allowed_cidrs') :
    'oke_simple requires config_params.api_endpoint_allowed_cidrs';

	  local n = params.naming;
	  local scope = params.topology;
	  local env = scope.qualified_name;
	  local env_long_title = scope.scope_long_title;
	  local plat = scope.platform_name;
	  local key_segments = scope.key_segments + ['PLATFORM', plat];
	  local display_segments = scope.name_segments + [plat];
	  local cmp_key = scope.compartment_key;
  local routing = if std.objectHas(params, 'routing') then params.routing else null;
  local has_hub = routing != null && routing.hub != null;
  local hub_lb_cidr =
    if routing != null && std.objectHas(routing, 'hub_lb_cidr') then routing.hub_lb_cidr
    else null;
  local public_load_balancer = public_lb.public_load_balancer_enabled(params.platform_config);
  local create_fss =
    if std.objectHas(params.config_params, 'create_fss') && params.config_params.create_fss != null then
      assert std.type(params.config_params.create_fss) == 'boolean' :
        'config_params.create_fss must be a boolean';
      params.config_params.create_fss
    else
      false;
  assert !public_load_balancer || has_hub :
    'oke_simple config_params.public_load_balancer requires a hub-backed platform network';
  assert !public_load_balancer || hub_lb_cidr != null :
    'oke_simple config_params.public_load_balancer requires the Hub load balancer subnet';
  local internet_default_target =
    if routing != null && std.objectHas(routing, 'internet_default_target')
    then routing.internet_default_target
    else 'local_natgw';
  local internet_access(key, default=true) =
    if std.objectHas(params.config_params, key) then
      assert std.type(params.config_params[key]) == 'boolean' : 'config_params.%s must be a boolean' % key;
      params.config_params[key]
    else default;
  local use_local_natgw = internet_default_target == 'local_natgw';
	  local category_key = '%s-platform-%s' % [std.asciiLower(scope.qualified_name), std.asciiLower(plat)];
  local services_cidr =
    local validated = cidrs.validate('config_params.services_cidr', params.config_params.services_cidr);
    assert !cidrs.overlaps(validated, params.network.vcn) :
      'config_params.services_cidr must not overlap platform VCN';
    validated;
  local api_endpoint_allowed_cidrs_param = params.config_params.api_endpoint_allowed_cidrs;
  assert api_endpoint_allowed_cidrs_param != null && std.type(api_endpoint_allowed_cidrs_param) == 'array' :
    'config_params.api_endpoint_allowed_cidrs must be an array';
  assert std.length(api_endpoint_allowed_cidrs_param) > 0 :
    'config_params.api_endpoint_allowed_cidrs must contain at least one CIDR';
  local api_endpoint_allowed_cidrs = [
    cidrs.validate('config_params.api_endpoint_allowed_cidrs[%d]' % i, api_endpoint_allowed_cidrs_param[i])
    for i in std.range(0, std.length(api_endpoint_allowed_cidrs_param) - 1)
  ];
  local api_endpoint_rule_key(i) =
    if std.length(api_endpoint_allowed_cidrs) == 1 then 'nsg_api_6443'
    else 'nsg_api_6443_%d' % (i + 1);
  local api_endpoint_ingress_rules = {
    [api_endpoint_rule_key(i)]: {
      description: 'Allow TCP ingress to kube-apiserver from API endpoint source CIDR %s on port 6443 for private admin access.' % api_endpoint_allowed_cidrs[i],
      protocol: 'TCP',
      dst_port_max: '6443',
      dst_port_min: '6443',
      src: api_endpoint_allowed_cidrs[i],
      src_type: 'CIDR_BLOCK',
      stateless: true,
    }
    for i in std.range(0, std.length(api_endpoint_allowed_cidrs) - 1)
  };
  local api_endpoint_egress_rules = {
    [api_endpoint_rule_key(i)]: {
      description: 'Allow TCP egress from kube-apiserver to API endpoint source CIDR %s on source port 6443 for private admin access responses.' % api_endpoint_allowed_cidrs[i],
      protocol: 'TCP',
      dst: api_endpoint_allowed_cidrs[i],
      dst_type: 'CIDR_BLOCK',
      src_port_max: '6443',
      src_port_min: '6443',
      stateless: true,
    }
    for i in std.range(0, std.length(api_endpoint_allowed_cidrs) - 1)
  };
  local cni_type =
    if std.objectHas(params.config_params, 'cni_type') && params.config_params.cni_type != null then
      assert std.type(params.config_params.cni_type) == 'string' :
        'config_params.cni_type must be a string';
      assert std.member(['native', 'overlay'], params.config_params.cni_type) :
        'config_params.cni_type must be one of: native, overlay';
      params.config_params.cni_type
    else
      'native';
  local cni =
    if std.objectHas(params.config_params, 'cni') && params.config_params.cni != null then
      assert std.type(params.config_params.cni) == 'string' :
        'config_params.cni must be a string';
      assert std.member(['vcn_native', 'flannel'], params.config_params.cni) :
        'config_params.cni must be one of: vcn_native, flannel';
      params.config_params.cni
    else if cni_type == 'overlay' then
      'flannel'
    else
      'vcn_native';
  assert cni_type != 'native' || cni == 'vcn_native' :
    'config_params.cni_type native requires config_params.cni vcn_native';
  assert cni_type != 'overlay' || cni == 'flannel' :
    'config_params.cni_type overlay requires config_params.cni flannel';
  local cluster_size =
    if std.objectHas(params.config_params, 'cluster_size') && params.config_params.cluster_size != null then
      params.config_params.cluster_size
    else
      null;
  local is_overlay_network = cni_type == 'overlay';
  local cluster_cni_type =
    if cni == 'vcn_native' then 'native'
    else 'flannel';
  assert is_overlay_network || !std.objectHas(params.config_params, 'pods_cidr') ||
         params.config_params.pods_cidr == null :
    'native OKE must omit config_params.pods_cidr; pod addresses come from the OCI pod subnet';
  local optional_cluster_kubernetes_network_config =
    if is_overlay_network then
      local raw_pods_cidr =
        if std.objectHas(params.config_params, 'pods_cidr') && params.config_params.pods_cidr != null then
          params.config_params.pods_cidr
        else
          '10.244.0.0/16';
      local pods_cidr = cidrs.validate('config_params.pods_cidr', raw_pods_cidr);
      assert !cidrs.overlaps(pods_cidr, services_cidr) :
        if is_overlay_network then
          'config_params.pods_cidr for overlay must not overlap config_params.services_cidr'
        else
          'config_params.pods_cidr must not overlap config_params.services_cidr';
      { pods_cidr: pods_cidr }
    else
      {};
  local create_node_pools =
    if std.objectHas(params.config_params, 'create_node_pools') then
      assert std.type(params.config_params.create_node_pools) == 'boolean' :
        'config_params.create_node_pools must be a boolean';
      params.config_params.create_node_pools
    else true;
  local raw_worker_image =
    if std.objectHas(params.config_params, 'worker_image') && params.config_params.worker_image != null then
      assert std.type(params.config_params.worker_image) == 'string' :
        'config_params.worker_image must be a string';
      params.config_params.worker_image
    else
      '9';
  local worker_image =
    if raw_worker_image == '8\\.[0-9]+' then '8'
    else if raw_worker_image == '9\\.[0-9]+' then '9'
    else raw_worker_image;
  local image_version_parts = std.split(worker_image, '.');
  assert std.startsWith(worker_image, 'ocid1.image.') || (
    std.length(image_version_parts) <= 2 &&
    std.member(['8', '9'], image_version_parts[0]) &&
    std.length([
      part
      for part in image_version_parts
      if std.length(part) == 0 || std.length([
        digit
        for digit in std.stringChars(part)
        if !std.member(std.stringChars('0123456789'), digit)
      ]) > 0
    ]) == 0
  ) : 'config_params.worker_image must be an Oracle Linux 8/9 version or image OCID';
  local worker_boot_volume_size =
    if std.objectHas(params.config_params, 'worker_boot_volume_size') &&
       params.config_params.worker_boot_volume_size != null then
      assert std.type(params.config_params.worker_boot_volume_size) == 'number' :
        'config_params.worker_boot_volume_size must be a number';
      assert std.floor(params.config_params.worker_boot_volume_size) ==
             params.config_params.worker_boot_volume_size :
        'config_params.worker_boot_volume_size must be an integer';
      assert params.config_params.worker_boot_volume_size >= 50 &&
             params.config_params.worker_boot_volume_size <= 32768 :
        'config_params.worker_boot_volume_size must be between 50 and 32768 GB';
      params.config_params.worker_boot_volume_size
    else
      60;
  local sn_key(suffix) =
    n.key('SN', key_segments + [suffix]);
  local rt_key(suffix) =
    n.key('RT', key_segments + [suffix]);
  local checked_oke_name(label, value, max_len) =
    assert std.length(value) <= max_len :
      '%s must be %d characters or less: %s (%d)' % [label, max_len, value, std.length(value)];
    value;
  local cluster_key =
    n.key('CLR', display_segments);
  local cluster_name =
    checked_oke_name('OKE cluster name', n.display('clr', display_segments), 32);
  local node_pool_key =
    n.key('NDP', display_segments);
  local node_pool_name =
    checked_oke_name('OKE node pool name', n.display('ndp', display_segments), 32);
  local vault_key =
    n.key_global('VLT', ['SHARED', 'SECURITY']);
  local kube_secret_key =
    n.key('KEY', display_segments + ['KUBE', 'SECRETS']);
  {
    params: params,
    metadata: metadata,
    n: n,
	    scope: scope,
	    env: env,
    env_long_title: env_long_title,
	    plat: plat,
	    key_segments: key_segments,
	    display_segments: display_segments,
    cmp_key: cmp_key,
    routing: routing,
    has_hub: has_hub,
    hub_lb_cidr: hub_lb_cidr,
    public_load_balancer: public_load_balancer,
    create_fss: create_fss,
    database: database.settings(params.config_params),
    streaming: streaming.settings(params.config_params),
    platform_tag_value: public_lb.platform_tag_value(scope.qualified_name, plat),
    internet_default_target: internet_default_target,
    peer_vcn_cidrs:
      local raw = if std.objectHas(params.config_params, 'peer_vcn_cidrs') then params.config_params.peer_vcn_cidrs else [];
      assert std.type(raw) == 'array' : 'config_params.peer_vcn_cidrs must be an array';
      std.set([
        local cidr = cidrs.validate('config_params.peer_vcn_cidrs[%d]' % i, raw[i]);
        assert cidr != '0.0.0.0/0' : 'Peering CIDRs must not include 0.0.0.0/0';
        assert !cidrs.overlaps(cidr, params.network.vcn) : 'Peering CIDRs must not overlap the OKE VCN';
        cidr
        for i in std.range(0, std.length(raw) - 1)
      ]),
    worker_spoke_access: internet_access('worker_spoke_access', false),
    pod_spoke_access: internet_access('pod_spoke_access', false),
    worker_internet_access: internet_access('worker_internet_access'),
    pod_internet_access: internet_access('pod_internet_access'),
    use_local_natgw: use_local_natgw,
    category_key: category_key,
    services_cidr: services_cidr,
    api_endpoint_ingress_rules: api_endpoint_ingress_rules,
    api_endpoint_egress_rules: api_endpoint_egress_rules,
    cni_type: cni_type,
    cni: cni,
    cluster_size: cluster_size,
    cluster_cni_type: cluster_cni_type,
    is_overlay_network: is_overlay_network,
    optional_cluster_kubernetes_network_config: optional_cluster_kubernetes_network_config,
    create_node_pools: create_node_pools,
    worker_image: worker_image,
    worker_boot_volume_size: worker_boot_volume_size,
    cis_level: params.cis_level,
    cluster_key: cluster_key,
    cluster_name: cluster_name,
    node_pool_key: node_pool_key,
    node_pool_name: node_pool_name,
    vault_key: vault_key,
    vault_name: n.display_global('vlt', ['shared', 'security']),
    kube_secret_key: kube_secret_key,
    kube_secret_key_name: n.display('key', display_segments + ['kube', 'secrets']),
    subnets: params.network.subnets,
	    vcn_key: n.key('VCN', key_segments),
	    hub_vcn_key: n.key('VCN', ['HUB']),
	    sgw_key: n.key('SGW', key_segments),
	    ngw_key: n.key('NGW', key_segments),
    drg_key: n.key('DRG', ['HUB']),
    sn_cp_key: sn_key('CP'),
    sn_fss_key: sn_key('FSS'),
    sn_lb_key: sn_key('INT-LB'),
    sn_pods_key: sn_key('PODS'),
    sn_workers_key: sn_key('WORKERS'),
    rt_cp_key: rt_key('CP'),
    rt_fss_key: rt_key('FSS'),
    rt_lb_key: rt_key('INT-LB'),
    rt_pods_key: rt_key('PODS'),
    rt_workers_key: rt_key('WORKERS'),
	    sl_cp_key: n.key('SL', key_segments + ['CP']),
	    sl_fss_key: n.key('SL', key_segments + ['FSS']),
	    sl_lb_key: n.key('SL', key_segments + ['INT-LB']),
	    sl_pods_key: n.key('SL', key_segments + ['PODS']),
	    sl_workers_key: n.key('SL', key_segments + ['WORKERS']),
	    nsg_cp_key: n.key('NSG', key_segments + ['CP']),
	    nsg_fss_key: n.key('NSG', key_segments + ['FSS']),
	    nsg_lb_key: n.key('NSG', key_segments + ['INT-LB']),
	    nsg_pods_key: n.key('NSG', key_segments + ['PODS']),
	    nsg_workers_key: n.key('NSG', key_segments + ['WORKERS']),
    hub_frontend_nsg_key: n.key('NSG', ['HUB'] + key_segments + ['PUBLIC-LB']),
    dns: scope.dns,
  },
}
