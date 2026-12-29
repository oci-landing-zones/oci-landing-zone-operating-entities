// ExaCS platforms in one environment share administration and retain separate database alarms.
// contains: "passed": true
local profiles = import 'gen/workload-extensions/exacs/multi-stack/profiles.libsonnet';
local published = import 'gen/workload-extensions/exacs/multi-stack/published.libsonnet';
local config = profiles.uc3.config;
local prod = config.environments.prod;
local exacs = prod.platforms.exacs;
local db2 = exacs + { network: { vcn: '10.0.216.0/21' } };
local render(platforms) = published.render(config + {
  environments: { prod: prod + { platforms: platforms } },
});
local canonical = render({ exacs: exacs });
local alias = render({ db2: db2 });
local both = render({ exacs: exacs, db2: db2 });

local policies(d) = d.identity.policies_configuration.supplied_policies;
local groups(d) = d.identity.identity_domain_groups_configuration.groups;
local alarms(d) = d.observability.alarms_configuration.alarms;
local combined = policies(both);
local exacs_db = 'CMP-LZ-PROD-EXACS-DB-KEY';
local db2_db = 'CMP-LZ-PROD-DB2-DB-KEY';

assert groups(both) == groups(canonical) : 'Adding a second platform must reuse the environment roles';
assert std.all([
  local key = 'PCY-LZ-PROD-EXACS-' + role + '-ADMIN-KEY';
  local expected = std.set(policies(canonical)[key].statements + policies(alias)[key].statements);
  local actual = combined[key];
  actual.compartment_id == 'CMP-LZ-PROD-KEY' &&
  std.length([p for p in std.objectValues(combined) if p.name == actual.name]) == 1 &&
  std.sort(actual.statements) == expected
  for role in ['DB', 'GENERIC', 'INFRA']
]) : 'Each environment policy must include both platform grants and deduplicate shared statements';

local dba = "'id_lz_common'/'grp-lz-prod-exacs-db-admin'";
local infra = "'id_lz_common'/'grp-lz-prod-exacs-infra-admin'";
assert std.all([
  local path = 'cmp-lz-prod-platform:cmp-lz-prod-' + platform;
  std.member(combined['PCY-LZ-PROD-EXACS-DB-ADMIN-KEY'].statements,
             'allow group %s to manage databases in compartment %s:cmp-lz-prod-%s-db' % [dba, path, platform]) &&
  std.member(combined['PCY-LZ-PROD-EXACS-GENERIC-ADMIN-KEY'].statements,
             'allow group %s,%s to manage alarms in compartment %s' % [infra, dba, path])
  for platform in ['exacs', 'db2']
]) : 'DBAs must manage databases and the environment admins must manage alarms in each platform';

local acd_read = 'PCY-LZ-PROD-EXACS-PROJECT-ACD-READ-KEY';
local expected_acd = [policies(d)[acd_read] for d in [canonical, alias]];
assert std.all([
  std.length([
    p for p in std.objectValues(combined)
    if p.compartment_id == expected.compartment_id && p.statements == expected.statements
  ]) == 1
  for expected in expected_acd
]) : 'Project ACD grants must be attached to each hosting DB compartment';

local baseline = alarms(canonical);
local actual = alarms(both);
assert std.objectFields(alarms(alias)) == std.objectFields(baseline) : 'A standalone alias must keep its historical alarm keys';
assert std.length(baseline) == 7 && std.length(actual) == 14 : 'Expected seven alarms per platform';
assert std.all([
  local alias_key = std.strReplace(key, 'PROD-EXACS-', 'PROD-EXACS-PLATFORM-DB2-');
  local original = baseline[key];
  original.compartment_id == exacs_db && actual[key] == original &&
  actual[alias_key].compartment_id == db2_db &&
  actual[alias_key].display_name != original.display_name &&
  actual[alias_key].supplied_alarm == original.supplied_alarm &&
  actual[alias_key].destination_topic_ids == original.destination_topic_ids &&
  actual[alias_key].is_enabled == original.is_enabled
  for key in std.objectFields(baseline)
]) : 'Both platforms must retain the full alarm catalog and the canonical keys';

local uc2 = profiles.uc2.config;
local env = uc2.environments.prod;
local shared_host = published.render(uc2 + {
  shared_platforms: { sharedhost: uc2.shared_platforms.exacs },
  environments: { prod: env + { platforms: {
    db2: env.platforms.exacs,
    zdb: env.platforms.exacs + { network: { vcn: '10.0.216.0/21' } },
  } } },
});
local use_infra = policies(shared_host)['PCY-LZ-PROD-EXACS-SHARED-INFRA-USE-KEY'];
assert use_infra.compartment_id == 'CMP-LZ-SHARED-SHAREDHOST-KEY' && std.all([
  std.member(std.split(s, ' '), 'cmp-lz-shared-sharedhost-infra') for s in use_infra.statements
]) : 'Both environment platforms must use the configured shared infrastructure compartment';

{ passed: true }
