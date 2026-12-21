local generate = import 'gen/landing_zone_multi.jsonnet';

local files = generate(config={
  region: 'eu-frankfurt-1',
  region_short_name: 'fra',
  cis_level: 1,
  stack_scope: 'complete',
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/16' } },
  environments: {
    prod: { projects: { app: {} } },
    preprod: { projects: { app: {} } },
  },
  bastion: {
    client_cidr_block_allow_list: ['203.0.113.0/24'],
    max_session_ttl_in_seconds: 3600,
  },
});

{
  'iam.json': files['iam.json'],
  'governance.json': files['governance.json'],
  'network.json': files['network.json'],
  // Security Zones are unavailable in the testing tenancy. Select only Bastion from the security output.
  'bastion.json': {
    bastions_configuration: files['security_cis1.json'].bastions_configuration,
  },
}
