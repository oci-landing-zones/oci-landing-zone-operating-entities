// Render the CIS audit bucket and the home-region service connector.
local cost_tags = import '../../lib/cost_tags.libsonnet';

function(config, n, cis_level)
  local regional = config.stack_scope == 'regional';
  local security_cmp_key = n.key_global('CMP', ['SECURITY']);
  local tags = cost_tags.field(config, 'observability');
  local default_tags = cost_tags.field(config, 'observability', field='default_defined_tags');
  local segments = ['SERVICE', 'CONNECTOR'];
  local bucket_key = if regional then n.key('BKT', segments) else n.key_global('BKT', segments);
  local bucket_name = if regional then n.display('bkt', segments) else n.display_global('bkt', segments);
  {
    default_compartment_id: security_cmp_key,
    buckets: {
      [bucket_key]: {
        name: bucket_name,
        compartment_id: security_cmp_key,
        cis_level: std.toString(cis_level),
        [if cis_level == 2 then 'kms_key_id']: n.key_global('KEY', ['SHARED', 'OSS', 'AUDIT', 'BKT']),
      } + tags,
    },
    service_connectors: if regional then {} else {
      [n.key_global('SCH', ['MONITOR'])]: {
        display_name: n.display_global('sch', ['monitor']),
        policy: {
          name: 'service-connector-audit-policy',
          description: 'IAM policy for letting Service Connector to push data to target resource.',
          compartment_id: security_cmp_key,
        },
        source: {
          kind: 'logging',
          audit_logs: [{ cmp_id: 'ALL' }],
        },
        target: {
          bucket_name: bucket_name,
          bucket_object_name_prefix: 'sch',
          kind: 'objectstorage',
        },
      } + tags,
    },
  } + default_tags
