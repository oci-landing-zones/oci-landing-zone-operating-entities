import { describe, expect, it } from 'vitest';
import { extractGeneratedResources } from './generatedResources';

const compartments = { compartments: {
  ROOT: { name: 'enclosing', children: {
    SECURITY: { name: 'security', children: { WORKLOAD: { name: 'workload' } } },
  } },
} };

const artifacts = () => ({
  'security.json': {
    vaults_configuration: { default_compartment_id: 'SECURITY', vaults: { 'arbitrary-vault-key': { name: 'renamed vault' } }, keys: { 'not-a-vault': { name: 'encryption key' } } },
    scanning_configuration: {
      default_compartment_id: 'SECURITY',
      host_recipes: { 'host-recipe': { name: 'host scanner' } },
      container_recipes: { 'container-recipe': { name: 'container scanner', compartment_id: 'WORKLOAD' } },
      host_targets: { 'not-a-recipe': { name: 'scan target', target_compartment_id: 'WORKLOAD' } },
      container_targets: { 'registry-target': { name: 'registry target', compartment_id: 'WORKLOAD' } },
    },
    security_zones_configuration: { recipes: { 'recipe-key': { name: 'shared policy recipe', compartment_id: 'SECURITY' } } },
  },
  'observability.json': {
    events_configuration: { default_compartment_id: 'ROOT', event_rules: { 'event-key': { event_display_name: 'resource change', compartment_id: 'WORKLOAD' } } },
    home_region_events_configuration: { default_compartment_id: 'TENANCY-ROOT', event_rules: { 'tenancy-event': { event_display_name: 'identity change' } } },
    notifications_configuration: { default_compartment_id: 'SECURITY', topics: { 'topic-key': { name: 'operations', subscriptions: [{ name: 'not a topic' }] } } },
    logging_configuration: {
      default_compartment_id: 'SECURITY',
      flow_logs: { 'flow-key': { log_group_id: 'unrelated-key', target_resource_type: 'subnet', target_compartment_ids: ['WORKLOAD'] } },
      log_groups: { 'unrelated-key': { name: 'custom flow group' }, 'unused-key': { name: 'application logs' } },
    },
    alarms_configuration: { default_compartment_id: 'SECURITY', alarms: { 'alarm-key': { display_name: 'cpu utilization' } } },
  },
});

describe('generated resource inventory', () => {
  it('keeps scan targets in Deployment under their owning compartment and recipes in the regular inventory', () => {
    const inventory = extractGeneratedResources(artifacts(), compartments);
    expect(inventory.deploymentDetails?.filter((group) => group.kind === 'scanning')).toEqual([
      { id: 'scanning:SECURITY', kind: 'scanning', compartmentKey: 'SECURITY', items: [{ key: 'not-a-recipe', name: 'scan target' }] },
      { id: 'scanning:WORKLOAD', kind: 'scanning', compartmentKey: 'WORKLOAD', items: [{ key: 'registry-target', name: 'registry target' }] },
    ]);
    expect(inventory.groups.filter((group) => group.kind === 'scanning').flatMap((group) => group.items.map((item) => item.key))).toEqual(['host-recipe', 'container-recipe']);
  });
  it('keeps each generated identity domain with all its own groups, including extension groups', () => {
    const result = extractGeneratedResources({
      'iam.json': {
        identity_domains_configuration: { identity_domains: {
          COMMON: { display_name: 'id_lz_common', compartment_id: null },
          OTHER: { name: 'other domain', compartment_id: 'ROOT' },
        } },
        identity_domain_groups_configuration: { default_identity_domain_id: 'COMMON', groups: {
          IAM: { name: 'grp-iam-admin' }, COST: { name: 'grp-cost-admin' },
          OTHER_GROUP: { name: 'other group', identity_domain_id: 'OTHER' },
        } },
      },
      'extension_iam.json': { identity_domain_groups_configuration: { default_identity_domain_id: 'COMMON', groups: {
        PROJECT: { name: 'project group' }, IAM: { name: 'grp-iam-admin' },
      } } },
    }, compartments);
    expect(result.groups.find((group) => group.id === 'identitydomain:COMMON')).toEqual({
      id: 'identitydomain:COMMON', kind: 'identitydomain', compartmentKey: 'TENANCY-ROOT',
      items: [{ key: 'COMMON', name: 'id_lz_common' }, { key: 'COST', name: 'grp-cost-admin' }, { key: 'IAM', name: 'grp-iam-admin' }, { key: 'PROJECT', name: 'project group' }],
    });
    expect(result.groups.find((group) => group.id === 'identitydomain:OTHER')?.items).toEqual([{ key: 'OTHER', name: 'other domain' }, { key: 'OTHER_GROUP', name: 'other group' }]);
  });
  it('does not invent domains for groups referring to an existing external domain', () => {
    const result = extractGeneratedResources({ 'regional_iam.json': { identity_domain_groups_configuration: {
      default_identity_domain_id: 'HOME-DOMAIN', groups: { GROUP: { name: 'existing domain group' } },
    } } }, compartments);
    expect(result.groups).toEqual([]);
  });
  it('includes active budgets and only shows the required-tags marker when a Tag Default requires values', () => {
    const governance = {
      budgets_configuration: { budgets: { BUDGET: { name: 'budget-landingzone' } } },
      tags_configuration: { default_compartment_id: 'TENANCY-ROOT', namespaces: { COST: { name: 'cost', tags: {
        PLATFORM: { name: 'platform', tag_defaults: { REQUIRED: { is_user_required: true, compartment_ids: ['ROOT'] } } },
      } } } },
    };
    const result = extractGeneratedResources({ 'governance.json': governance }, compartments);
    expect(result.groups.find((group) => group.kind === 'budgets')?.items).toEqual([{ key: 'BUDGET', name: 'budget-landingzone' }]);
    expect(result.groups.find((group) => group.kind === 'requiredtags')?.items).toEqual([{ key: 'COST.PLATFORM', name: 'cost.platform' }]);
    governance.tags_configuration.namespaces.COST.tags.PLATFORM.tag_defaults.REQUIRED.is_user_required = false;
    expect(extractGeneratedResources({ 'governance.json': governance }, compartments).groups.some((group) => group.kind === 'requiredtags')).toBe(false);
  });
  it('keeps flow-log groups emitted through explicit service logs', () => {
    const result = extractGeneratedResources({ 'observability.json': { logging_configuration: {
      default_compartment_id: 'SECURITY', log_groups: { FLOW: { name: 'generated-flow-log-group' }, APP: { name: 'application-log-group' } },
      flow_logs: {}, service_logs: { SUBNET: { service: 'flowlogs', category: 'subnet', log_group_id: 'FLOW' }, APP: { service: 'application', category: 'custom', log_group_id: 'APP' } },
    } } }, compartments);
    expect(result.groups.find((group) => group.kind === 'flowlogs')?.items).toEqual([{ key: 'FLOW', name: 'generated-flow-log-group' }]);
  });
  it('keeps the generated bucket and connector identities, names and owners in the Observability inventory', () => {
    const config = {
      default_compartment_id: 'SECURITY',
      buckets: { BUCKET: { name: 'audit-archive', compartment_id: 'WORKLOAD', kms_key_id: 'CUSTOM-ARCHIVE-KEY' } },
      service_connectors: { CONNECTOR: { display_name: 'audit-export', target: { bucket_name: 'audit-archive' } } },
    };
    const extract = () => extractGeneratedResources({ 'observability.json': { service_connectors_configuration: config } }, compartments);
    expect(extract().groups).toEqual([]);
    expect(extract().auditArchive).toEqual([
      { id: 'auditbucket:WORKLOAD', kind: 'auditbucket', compartmentKey: 'WORKLOAD', items: [{ key: 'BUCKET', name: 'audit-archive', kmsKey: 'CUSTOM-ARCHIVE-KEY' }] },
      { id: 'auditconnector:SECURITY', kind: 'auditconnector', compartmentKey: 'SECURITY', items: [{ key: 'CONNECTOR', name: 'audit-export' }] },
    ]);
    config.buckets.BUCKET.name = 'renamed-bucket';
    config.service_connectors.CONNECTOR.display_name = 'renamed-connector';
    expect(extract().auditArchive?.flatMap((group) => group.items.map((item) => item.name))).toEqual(['renamed-bucket', 'renamed-connector']);
  });

  it('groups Deployment IAM policies and encryption keys by the actual owning compartment', () => {
    const inventory = extractGeneratedResources({
      'iam.json': { policies_configuration: { supplied_policies: {
        GLOBAL: { name: 'tenancy-policy' }, LOCAL: { name: 'workload-policy', compartment_id: 'WORKLOAD' },
      } } },
      'security.json': { vaults_configuration: {
        default_compartment_id: 'ROOT', vaults: { VAULT: { name: 'shared-vault', compartment_id: 'SECURITY' } },
        keys: {
          AUDIT_KEY: { name: 'audit-key', vault_key: 'VAULT' },
          CLUSTER_KEY: { name: 'cluster-key', vault_key: 'VAULT', compartment_id: 'WORKLOAD' },
        },
      } },
    }, compartments);
    expect(inventory.deploymentDetails?.map((group) => [group.kind, group.compartmentKey, group.items[0].name])).toEqual([
      ['iampolicies', 'TENANCY-ROOT', 'tenancy-policy'], ['iampolicies', 'WORKLOAD', 'workload-policy'],
      ['vaultkeys', 'SECURITY', 'audit-key'], ['vaultkeys', 'WORKLOAD', 'cluster-key'],
    ]);
    expect(inventory.groups.map((group) => group.kind)).toEqual(['vault']);
  });

  it('places Cloud Guard targets by their owning compartment, independently of the monitored resource', () => {
    const { groups } = extractGeneratedResources({ 'security.json': { cloud_guard_configuration: {
      compartment_id: 'TENANCY-ROOT', targets: {
        TENANCY_TARGET: { name: 'tenancy target', compartment_id: 'TENANCY-ROOT', resource_id: 'ROOT' },
        SPECIFIC_TARGET: { name: 'specific target', compartment_id: 'SECURITY', resource_id: 'WORKLOAD' },
      },
    } } }, compartments);
    expect(groups).toEqual([
      { id: 'cloudguard:SECURITY', kind: 'cloudguard', compartmentKey: 'SECURITY', items: [{ key: 'SPECIFIC_TARGET', name: 'specific target' }] },
      { id: 'cloudguard:TENANCY-ROOT', kind: 'cloudguard', compartmentKey: 'TENANCY-ROOT', items: [{ key: 'TENANCY_TARGET', name: 'tenancy target' }] },
    ]);
  });

  it('places the Bastion from generated names and owner references in the security compartment', () => {
    const result = extractGeneratedResources({ 'security_cis2.json': {
      bastions_configuration: { default_compartment_id: 'SECURITY', default_subnet_id: 'HUB-MGMT', bastions: { 'actual-bastion-key': { name: 'actualBastionName', defined_tags: {
        'tagns-lz-cost-governance.tag-lz-platform': 'security', 'tagns-lz-cost-governance.tag-lz-environment': 'shared', 'tagns-lz-cost-governance.tag-lz-project': 'notapplicable',
      } } } },
    } }, compartments);
    expect(result.groups).toEqual([{ id: 'bastion:SECURITY', kind: 'bastion', compartmentKey: 'SECURITY', items: [{ key: 'actual-bastion-key', name: 'actualBastionName', subnetKey: 'HUB-MGMT', scope: { platform: 'security', environment: 'shared', project: 'notapplicable' } }] }]);
  });

  it('uses canonical names, keys and owner inheritance for the six requested families', () => {
    const result = extractGeneratedResources(artifacts(), compartments);
    expect(result.compartments).toEqual([
      { key: 'TENANCY-ROOT', name: 'OCI Tenancy' },
      { key: 'ROOT', name: 'enclosing', parentKey: 'TENANCY-ROOT' },
      { key: 'SECURITY', name: 'security', parentKey: 'ROOT' },
      { key: 'WORKLOAD', name: 'workload', parentKey: 'SECURITY' },
    ]);
    expect(result.groups).toEqual([
      { id: 'alarms:SECURITY', kind: 'alarms', compartmentKey: 'SECURITY', items: [{ key: 'alarm-key', name: 'cpu utilization' }] },
      { id: 'events:TENANCY-ROOT', kind: 'events', compartmentKey: 'TENANCY-ROOT', items: [{ key: 'tenancy-event', name: 'identity change', homeRegion: true }] },
      { id: 'events:WORKLOAD', kind: 'events', compartmentKey: 'WORKLOAD', items: [{ key: 'event-key', name: 'resource change' }] },
      { id: 'flowlogs:SECURITY', kind: 'flowlogs', compartmentKey: 'SECURITY', items: [{ key: 'unrelated-key', name: 'custom flow group' }] },
      { id: 'notifications:SECURITY', kind: 'notifications', compartmentKey: 'SECURITY', items: [{ key: 'topic-key', name: 'operations' }] },
      { id: 'scanning:SECURITY', kind: 'scanning', compartmentKey: 'SECURITY', items: [{ key: 'host-recipe', name: 'host scanner' }] },
      { id: 'scanning:WORKLOAD', kind: 'scanning', compartmentKey: 'WORKLOAD', items: [{ key: 'container-recipe', name: 'container scanner' }] },
      { id: 'securityrecipes:SECURITY', kind: 'securityrecipes', compartmentKey: 'SECURITY', items: [{ key: 'recipe-key', name: 'shared policy recipe' }] },
      { id: 'vault:SECURITY', kind: 'vault', compartmentKey: 'SECURITY', items: [{ key: 'arbitrary-vault-key', name: 'renamed vault' }] },
    ]);
  });

  it('reflects additions, renames and owner moves without a resource-name catalogue', () => {
    const files = artifacts();
    Object.assign(files['observability.json'].events_configuration.event_rules, {
      'new-unfamiliar-key': { display_name: 'new event', compartment_id: 'SECURITY' },
    });
    Object.assign(files['security.json'].vaults_configuration.vaults['arbitrary-vault-key'], { name: 'new vault name', compartment_id: 'WORKLOAD' });
    const result = extractGeneratedResources(files, compartments);
    expect(result.groups.find((group) => group.id === 'events:SECURITY')?.items).toEqual([
      { key: 'new-unfamiliar-key', name: 'new event' },
    ]);
    expect(result.groups.find((group) => group.id === 'vault:WORKLOAD')?.items).toEqual([{ key: 'arbitrary-vault-key', name: 'new vault name' }]);
    expect(result.groups.some((group) => group.id === 'vault:SECURITY')).toBe(false);
  });

  it('groups event rules and alarms by owner, keeping distinct resources and deduplicating repeated outputs', () => {
    const output = {
      events_configuration: { default_compartment_id: 'SECURITY', event_rules: { SHARED: { event_display_name: 'volume change' } } },
      alarms_configuration: {
        default_compartment_id: 'SECURITY',
        alarms: {
          SHARED: { display_name: 'volume threshold', supplied_alarm: { metric_compartment_id: 'WORKLOAD' } },
          OTHER: { display_name: 'workload threshold', compartment_id: 'WORKLOAD' },
        },
      },
    };
    const { groups } = extractGeneratedResources({
      'observability.json': output, 'workload.json': output,
    }, compartments);
    expect(groups).toEqual([
      { id: 'alarms:SECURITY', kind: 'alarms', compartmentKey: 'SECURITY', items: [{ key: 'SHARED', name: 'volume threshold' }] },
      { id: 'alarms:WORKLOAD', kind: 'alarms', compartmentKey: 'WORKLOAD', items: [{ key: 'OTHER', name: 'workload threshold' }] },
      { id: 'events:SECURITY', kind: 'events', compartmentKey: 'SECURITY', items: [{ key: 'SHARED', name: 'volume change' }] },
    ]);
  });

  it('uses flow-log references and hosting compartments rather than names or monitored targets', () => {
    const files = artifacts();
    files['observability.json'].logging_configuration.flow_logs['flow-key'].target_compartment_ids = ['ROOT'];
    files['observability.json'].logging_configuration.log_groups['unrelated-key'].name = 'a completely different group name';
    const result = extractGeneratedResources(files, compartments);
    expect(result.groups.find((group) => group.kind === 'flowlogs')).toEqual({
      id: 'flowlogs:SECURITY', kind: 'flowlogs', compartmentKey: 'SECURITY',
      items: [{ key: 'unrelated-key', name: 'a completely different group name' }],
    });
  });

  it('deduplicates the same actual resource across artifacts', () => {
    const files = artifacts();
    const result = extractGeneratedResources({ ...files,
      'another-final.json': files['security.json'],
    }, compartments);
    expect(result.groups.find((group) => group.kind === 'vault')?.items).toEqual([{ key: 'arbitrary-vault-key', name: 'renamed vault' }]);
  });

  it('retains explicit compartment ancestry and accepts empty resource families', () => {
    const result = extractGeneratedResources({}, { default_parent_id: 'existing-parent', compartments: {
      TOP: { name: 'top', parent_id: 'explicit-parent', children: { CHILD: { name: 'child' } } },
    } });
    expect(result.compartments.slice(1)).toEqual([
      { key: 'TOP', name: 'top', parentKey: 'explicit-parent' },
      { key: 'CHILD', name: 'child', parentKey: 'TOP' },
    ]);
    expect(result.groups).toEqual([]);
  });

  it('rejects missing compartment owners and cyclic or incomplete ancestry before rendering', () => {
    const files = artifacts();
    expect(() => extractGeneratedResources(files, { compartments: { ROOT: { name: 'root' } } })).toThrow('unavailable for resource placement');
    expect(() => extractGeneratedResources(files, { compartments: {
      ROOT: { name: 'root', parent_id: 'SECURITY', children: { SECURITY: { name: 'security', children: { WORKLOAD: { name: 'workload' } } } } },
    } })).toThrow('cycle');
    expect(() => extractGeneratedResources(files, { compartments: {
      ROOT: { name: 'root', parent_id: 'missing', children: { SECURITY: { name: 'security', children: { WORKLOAD: { name: 'workload' } } } } },
    } })).toThrow('unavailable for resource placement');
    expect(() => extractGeneratedResources({}, { compartments: {
      FIRST: { name: 'first', children: { DUPLICATE: { name: 'one' } } },
      SECOND: { name: 'second', children: { DUPLICATE: { name: 'two' } } },
    } })).toThrow('defined more than once');
  });

  it('rejects unavailable ancestry, unowned resources and conflicting names', () => {
    expect(() => extractGeneratedResources({}, undefined)).toThrow('compartment inventory');
    expect(() => extractGeneratedResources({}, { compartments: [] })).toThrow('compartment inventory');
    expect(() => extractGeneratedResources({}, { compartments: { broken: {} } })).toThrow('has no name');
    expect(() => extractGeneratedResources({ 'final.json': { vaults_configuration: { vaults: { vault: { name: 'unowned' } } } } }, compartments)).toThrow('owning compartment');
    const files = artifacts();
    expect(() => extractGeneratedResources({ ...files, 'changed-final.json': {
      vaults_configuration: { default_compartment_id: 'SECURITY', vaults: { 'arbitrary-vault-key': { name: 'conflicting vault' } } },
    } }, compartments)).toThrow('conflicting names');
  });
});
