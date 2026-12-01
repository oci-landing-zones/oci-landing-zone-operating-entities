local cost_tags = import '../../../../gen/lib/cost_tags.libsonnet';

function(config, environment)
  local shared_tags = cost_tags.field(config, 'iam');
  local iam_tags = cost_tags.field(config, 'iam', environment);
  local network_tags = cost_tags.field(config, 'network');
  local security_tags = cost_tags.field(config, 'security');
  local finops_tags = cost_tags.field(config, 'finops', environment);
  local shared_defaults = cost_tags.field(config, 'iam', field='default_defined_tags');
  {
    compartments_configuration: {
      enable_delete: 'true',
      compartments: {
        'CMP-LANDINGZONE-P-KEY': {
          name: 'cmp-landingzone-p',
          description: 'Enclosing Production Landing Zone Compartment',
          children: {
            'CMP-LZP-NETWORK-KEY': {
              name: 'cmp-lzp-network',
              description: 'Shared Network Compartment',
            } + network_tags,
            'CMP-LZP-PLATFORM-KEY': {
              name: 'cmp-lzp-platform',
              description: 'Shared Platform Compartment',
              children: {
                'CMP-LZP-PLATFORM-FINOPS-KEY': {
                  name: 'cmp-lzp-platform-finops',
                  description: 'Finops Platform Environment',
                } + finops_tags,
              },
            } + shared_tags,
            'CMP-LZP-SECURITY-KEY': {
              name: 'cmp-lzp-security',
              description: 'Shared Security Compartment',
            } + security_tags,
          },
        } + shared_tags,
      },
    } + shared_defaults,
    dynamic_groups_configuration: {
      default_freeform_tags: null,
      dynamic_groups: {
        'DG-LZP-PLATFORM-FINOPS-ADB': {
          name: 'dg-lzp-platform-finops-adb',
          description: 'Dynamic group for Autonomous Databases in the lzp-platform-finops compartment.',
          matching_rule: "ALL {resource.type = 'autonomousdatabase', resource.compartment.id = 'CMP-LZP-PLATFORM-FINOPS-KEY'}",
        } + iam_tags,
      },
    } + shared_defaults,
    groups_configuration: {
      groups: {
        'GRP-LZP-PLATFORM-FINOPS-ADMINS': {
          name: 'grp-lzp-platform-finops-admins',
          description: 'Production Landing Zone Environment FinOps platform administration group, including common OE network elements.',
        } + iam_tags,
      },
    } + shared_defaults,
    policies_configuration: {
      enable_cis_benchmark_checks: 'false',
      supplied_policies: {
        'PCY-LZP-FINOPS-ADB-RESOURCE-PRINCIPAL': {
          name: 'pcy-lzp-finops-adb-rp',
          description: 'Policy to allow adb resource principal to access object storage',
          compartment_id: 'TENANCY-ROOT',
          statements: ['define tenancy reporting as ocid1.tenancy.oc1..aaaaaaaaned4fkpkisbwjlr56u7cj63lf3wffbilvqknstgtvzub7vhqkggq', 'endorse dynamic-group dg-lzp-platform-finops-adb to read objects in tenancy reporting'],
        } + iam_tags,
        'PCY-LZP-FINOPS-ADMINISTRATION': {
          name: 'pcy-lzp-finops-administration',
          description: 'Policy to allow grp-lzp-platform-finops-admins group users to manage FinOps resources in the Landing Zone Production environment.',
          compartment_id: 'TENANCY-ROOT',
          statements: [
            'Allow group grp-lzp-platform-finops-admins to read virtual-network-family in compartment cmp-landingzone-p:cmp-lzp-network',
            'Allow group grp-lzp-platform-finops-admins to use subnets in compartment cmp-landingzone-p:cmp-lzp-network',
            'Allow group grp-lzp-platform-finops-admins to use network-security-groups in compartment cmp-landingzone-p:cmp-lzp-platform:cmp-lzp-platform-finops',
            'Allow group grp-lzp-platform-finops-admins to manage private-ips in compartment cmp-landingzone-p:cmp-lzp-network',
            'Allow group grp-lzp-platform-finops-admins to manage autonomous-database-family in compartment cmp-landingzone-p:cmp-lzp-platform:cmp-lzp-platform-finops',
            'Allow group grp-lzp-platform-finops-admins to manage bastion-family in compartment cmp-landingzone-p:cmp-lzp-platform:cmp-lzp-platform-finops',
            'Allow group grp-lzp-platform-finops-admins to manage data-safe-family in compartment cmp-landingzone-p:cmp-lzp-platform:cmp-lzp-platform-finops',
            'Allow group grp-lzp-platform-finops-admins to manage vaults in compartment cmp-landingzone-p:cmp-lzp-platform:cmp-lzp-platform-finops',
            'Allow group grp-lzp-platform-finops-admins to manage secret-family in compartment cmp-landingzone-p:cmp-lzp-platform:cmp-lzp-platform-finops',
          ],
        } + iam_tags,
      },
    },
  }
