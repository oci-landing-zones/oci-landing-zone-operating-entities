local cost_tags = import '../../../../gen/lib/cost_tags.libsonnet';

function(config, environment)
  local shared_tags = cost_tags.field(config, 'network');
  local finops_network_tags = cost_tags.field(config, 'network', environment);
  {
    network_configuration: {
      default_compartment_id: 'CMP-LZP-NETWORK-KEY',
      default_enable_cis_checks: false,
      network_configuration_categories: {
        finops: {
          category_compartment_id: 'CMP-LZP-NETWORK-KEY',
          vcns: {
            'VCN-FRA-LZP-P-FINOPS-KEY': {
              display_name: 'vcn-fra-lzp-finops',
              cidr_blocks: ['10.0.24.0/27'],
              dns_label: 'vcnfralzpfops',
              block_nat_traffic: false,
              is_attach_drg: false,
              is_create_igw: false,
              is_ipv6enabled: false,
              is_oracle_gua_allocation_enabled: false,
              subnets: {
                'SSN-FRA-LZP-P-APP-KEY': {
                  display_name: 'sn-fra-finops-app',
                  cidr_block: '10.0.24.0/28',
                  dns_label: 'snfrafopsapp',
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: 'RT-01-LZP-FINOPS-VCN-GEN-KEY',
                  security_list_keys: ['SL-LZP-FINOPS-GENERIC-KEY'],
                } + finops_network_tags,
                'SSN-FRA-LZP-P-DB-KEY': {
                  display_name: 'sn-fra-finops-db',
                  cidr_block: '10.0.24.16/28',
                  dns_label: 'snfrafopsdb',
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: 'RT-01-LZP-FINOPS-VCN-GEN-KEY',
                  security_list_keys: ['SL-LZP-FINOPS-GENERIC-KEY'],
                } + finops_network_tags,
              },
              route_tables: {
                'RT-01-LZP-FINOPS-VCN-GEN-KEY': {
                  display_name: 'rt-01-lzp-finops-vcn-gen',
                  route_rules: {
                    'rt-vcn-fra-hub': {
                      description: 'Route to Hub VCN through DRG',
                      destination: '10.0.0.0/21',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'DRG-FRA-LZP-HUB-KEY',
                    },
                    sgw_route: {
                      description: 'Route for sgw',
                      destination: 'all-services',
                      destination_type: 'SERVICE_CIDR_BLOCK',
                      network_entity_key: 'SGW-FRA-LZP-P-PROJECTS-KEY',
                    },
                  },
                } + finops_network_tags,
              },
              default_security_list: {
                egress_rules: [],
                ingress_rules: [
                  {
                    description: 'ICMP type 3 code 4',
                    src: '0.0.0.0/0',
                    src_type: 'CIDR_BLOCK',
                    protocol: 'ICMP',
                    icmp_type: 3,
                    icmp_code: 4,
                    stateless: false,
                  },
                  {
                    description: 'ICMP type 8 (Echo)',
                    src: '10.0.0.0/21',
                    src_type: 'CIDR_BLOCK',
                    protocol: 'ICMP',
                    icmp_type: 8,
                    icmp_code: 0,
                    stateless: false,
                  },
                ],
              } + finops_network_tags,
              security_lists: {
                'SL-LZP-FINOPS-GENERIC-KEY': {
                  display_name: 'sl-lzp-finops-generic',
                  ingress_rules: [
                    {
                      description: 'ingress from 10.0.1.0/24 over TCP22',
                      src: '10.0.1.0/24',
                      src_type: 'CIDR_BLOCK',
                      dst_port_min: 22,
                      dst_port_max: 22,
                      protocol: 'TCP',
                      stateless: false,
                    },
                    {
                      description: 'ICMP type 3 code 4',
                      src: '0.0.0.0/0',
                      src_type: 'CIDR_BLOCK',
                      protocol: 'ICMP',
                      icmp_type: 3,
                      icmp_code: 4,
                      stateless: false,
                    },
                    {
                      description: 'ICMP type 8 (Echo)',
                      src: '10.0.0.0/21',
                      src_type: 'CIDR_BLOCK',
                      protocol: 'ICMP',
                      icmp_type: 8,
                      icmp_code: 0,
                      stateless: false,
                    },
                  ],
                  egress_rules: [
                    {
                      description: 'egress to 0.0.0.0/0 over ALL protocols',
                      dst: '0.0.0.0/0',
                      dst_type: 'CIDR_BLOCK',
                      protocol: 'ALL',
                      stateless: false,
                    },
                    {
                      description: 'egress rule for OSN',
                      dst: 'all-services',
                      dst_type: 'SERVICE_CIDR_BLOCK',
                      protocol: 'ALL',
                      stateless: false,
                    },
                  ],
                } + finops_network_tags,
              },
              network_security_groups: {
                'NSG-LZP-P-PROJECTS-DB1-KEY': {
                  display_name: 'nsg-lzp-finops-db1',
                  compartment_id: 'CMP-LZP-PLATFORM-FINOPS-KEY',
                  ingress_rules: {
                    nsg_app1_1521: {
                      description: 'ingress over TCP 1521-1522',
                      src: '10.0.1.0/24',
                      src_type: 'CIDR_BLOCK',
                      dst_port_min: 1521,
                      dst_port_max: 1522,
                      protocol: 'TCP',
                      stateless: false,
                    },
                  },
                  egress_rules: {
                    anywhere: {
                      description: 'egress to 0.0.0.0/0 over TCP',
                      dst: '0.0.0.0/0',
                      dst_type: 'CIDR_BLOCK',
                      protocol: 'TCP',
                      stateless: false,
                    },
                  },
                } + finops_network_tags,
              },
              vcn_specific_gateways: {
                service_gateways: {
                  'SGW-FRA-LZP-P-PROJECTS-KEY': {
                    display_name: 'sgw-fra-lzp-p-projects',
                    services: 'all-services',
                  } + finops_network_tags,
                },
              },
            } + finops_network_tags,
          },
        },
        shared: {
          category_compartment_id: 'CMP-LZP-NETWORK-KEY',
          vcns: {
            'VCN-FRA-LZP-HUB-KEY': {
              display_name: 'vcn-fra-lzp-hub',
              cidr_blocks: ['10.0.0.0/21'],
              dns_label: 'vcnfralzphub',
              block_nat_traffic: false,
              is_attach_drg: false,
              is_create_igw: false,
              is_ipv6enabled: false,
              is_oracle_gua_allocation_enabled: false,
              subnets: {
                'SN-FRA-LZP-HUB-LB-KEY': {
                  display_name: 'sn-fra-lzp-hub-lb',
                  cidr_block: '10.0.0.0/24',
                  dns_label: 'snfrahublb',
                  availability_domain: null,
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: false,
                  prohibit_public_ip_on_vnic: false,
                  route_table_key: 'RT-01-FRA-LZP-HUB-VCN-LB-KEY',
                  security_list_keys: ['default_security_list'],
                } + shared_tags,
                'SN-FRA-LZP-HUB-MGMT-KEY': {
                  display_name: 'sn-fra-lzp-hub-mgmt',
                  cidr_block: '10.0.1.0/24',
                  dns_label: 'snfrahubmgmt',
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: 'RT-02-LZP-HUB-VCN-MGMT-KEY',
                  security_list_keys: ['SL-FRA-LZP-HUB-MGMT-KEY'],
                } + shared_tags,
                'SN-FRA-LZP-HUB-MON-KEY': {
                  display_name: 'sn-fra-lzp-hub-mon',
                  cidr_block: '10.0.2.0/24',
                  dns_label: 'snfrahubmon',
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: 'RT-02-LZP-HUB-VCN-MGMT-KEY',
                  security_list_keys: ['default_security_list'],
                } + shared_tags,
                'SN-FRA-LZP-HUB-DNS': {
                  display_name: 'sn-fra-lzp-hub-dns',
                  cidr_block: '10.0.3.0/24',
                  dns_label: 'snfrahubdns',
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: 'RT-02-LZP-HUB-VCN-MGMT-KEY',
                  security_list_keys: ['default_security_list'],
                } + shared_tags,
              },
              route_tables: {
                'RT-01-FRA-LZP-HUB-VCN-LB-KEY': {
                  display_name: 'rt-fra-lzp-hub-lb',
                  route_rules: {
                    'rt-internet': {
                      description: 'Route to the Internet through Internet GW',
                      destination: '0.0.0.0/0',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'IGW-FRA-LZP-HUB-KEY',
                    },
                    'rt-vcn-fra-p-projects': {
                      description: 'Route to VCN Prod Projects through DRG',
                      destination: '10.0.64.0/21',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'DRG-FRA-LZP-HUB-KEY',
                    },
                    'rt-vcn-fra-pp-projects': {
                      description: 'Route to VCN Preprod Projects through DRG',
                      destination: '10.0.128.0/21',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'DRG-FRA-LZP-HUB-KEY',
                    },
                  },
                } + shared_tags,
                'RT-02-LZP-HUB-VCN-MGMT-KEY': {
                  display_name: 'rt-fra-lzp-hub-mgmt',
                  route_rules: {
                    'rt-natgw': {
                      description: 'Route to Internet through NAT GW',
                      destination: '0.0.0.0/0',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'NGW-FRA-LZP-HUB-KEY',
                    },
                    'rt-sgw': {
                      description: 'Route for sgw',
                      destination: 'all-services',
                      destination_type: 'SERVICE_CIDR_BLOCK',
                      network_entity_key: 'SGW-FRA-LZP-HUB-KEY',
                    },
                    'rt-vcn-fra-p-projects': {
                      description: 'Route to VCN Prod Projects through DRG',
                      destination: '10.0.64.0/21',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'DRG-FRA-LZP-HUB-KEY',
                    },
                    'rt-vcn-fra-pp-projects': {
                      description: 'Route to VCN Preprod Projects through DRG',
                      destination: '10.0.128.0/21',
                      destination_type: 'CIDR_BLOCK',
                      network_entity_key: 'DRG-FRA-LZP-HUB-KEY',
                    },
                  },
                } + shared_tags,
              },
              default_security_list: {
                egress_rules: [],
                ingress_rules: [
                  {
                    description: 'ICMP type 3 code 4',
                    src: '0.0.0.0/0',
                    src_type: 'CIDR_BLOCK',
                    protocol: 'ICMP',
                    icmp_type: 3,
                    icmp_code: 4,
                    stateless: false,
                  },
                ],
              } + shared_tags,
              security_lists: {
                'SL-FRA-LZP-HUB-MGMT-KEY': {
                  display_name: 'sl-fra-lzp-hub-mgmt',
                  ingress_rules: [
                    {
                      description: 'ICMP type 3 code 4',
                      src: '0.0.0.0/0',
                      src_type: 'CIDR_BLOCK',
                      protocol: 'ICMP',
                      icmp_type: 3,
                      icmp_code: 4,
                      stateless: false,
                    },
                    {
                      description: 'ICMP type 8 (Echo)',
                      src: '10.0.0.0/21',
                      src_type: 'CIDR_BLOCK',
                      protocol: 'ICMP',
                      icmp_type: 8,
                      icmp_code: 0,
                      stateless: false,
                    },
                    {
                      description: 'ingress from the Bastion Managed Service private endpoint IP address',
                      src: '10.0.1.132/32',
                      src_type: 'CIDR_BLOCK',
                      dst_port_min: 22,
                      dst_port_max: 22,
                      protocol: 'TCP',
                      stateless: false,
                    },
                  ],
                  egress_rules: [
                    {
                      description: 'egress to 0.0.0.0/0 over ALL protocols',
                      dst: '0.0.0.0/0',
                      dst_type: 'CIDR_BLOCK',
                      protocol: 'ALL',
                      stateless: false,
                    },
                  ],
                } + shared_tags,
              },
              network_security_groups: {
                'NSG-FRA-LZP-HUB-JUMPSERVER-KEY': {
                  display_name: 'nsg-fra-lzp-hub-jumpserver',
                  ingress_rules: {
                    ssh_22: {
                      description: 'ingress from MGMT over SSH',
                      src: '10.0.0.0/24',
                      src_type: 'CIDR_BLOCK',
                      protocol: 'ALL',
                      stateless: false,
                    },
                  },
                  egress_rules: {
                    anywhere: {
                      description: 'egress to 0.0.0.0/0 over TCP',
                      dst: '0.0.0.0/0',
                      dst_type: 'CIDR_BLOCK',
                      protocol: 'ALL',
                      stateless: false,
                    },
                  },
                } + shared_tags,
                'NSG-FRA-LZP-HUB-LB-KEY': {
                  display_name: 'nsg-fra-lzp-hub-lb',
                  ingress_rules: {
                    http_80: {
                      description: 'ingress from 0.0.0.0/0 over HTTP 80',
                      src: '0.0.0.0/0',
                      src_type: 'CIDR_BLOCK',
                      dst_port_min: 80,
                      dst_port_max: 80,
                      protocol: 'TCP',
                      stateless: false,
                    },
                    http_443: {
                      description: 'ingress from 0.0.0.0/0 over HTTPS 443',
                      src: '0.0.0.0/0',
                      src_type: 'CIDR_BLOCK',
                      dst_port_min: 443,
                      dst_port_max: 443,
                      protocol: 'TCP',
                      stateless: false,
                    },
                  },
                  egress_rules: {
                    anywhere: {
                      description: 'egress to 0.0.0.0/0 over TCP',
                      dst: '0.0.0.0/0',
                      dst_type: 'CIDR_BLOCK',
                      protocol: 'TCP',
                      stateless: false,
                    },
                  },
                } + shared_tags,
              },
              vcn_specific_gateways: {
                internet_gateways: {
                  'IGW-FRA-LZP-HUB-KEY': {
                    display_name: 'igw-fra-lzp-hub',
                  } + shared_tags,
                },
                nat_gateways: {
                  'NGW-FRA-LZP-HUB-KEY': {
                    display_name: 'ngw-fra-lzp-hub',
                  } + shared_tags,
                },
                service_gateways: {
                  'SGW-FRA-LZP-HUB-KEY': {
                    display_name: 'sgw-fra-lzp-hub',
                    services: 'all-services',
                  } + shared_tags,
                },
              },
            } + shared_tags,
          },
          non_vcn_specific_gateways: {
            dynamic_routing_gateways: {
              'DRG-FRA-LZP-HUB-KEY': {
                display_name: 'drg-fra-hub',
                drg_attachments: {
                  'DRGATT-FRA-LZP-HUB-VCN-KEY': {
                    display_name: 'drtatt-fra-lzp-hub-vcn',
                    drg_route_table_key: 'DRGRT-FRA-LZP-HUB-KEY',
                    network_details: {
                      type: 'VCN',
                      attached_resource_key: 'VCN-FRA-LZP-HUB-KEY',
                    },
                  } + shared_tags,
                  'DRGATT-FRA-LZP-P-FINOPS-VCN-KEY': {
                    display_name: 'drgatt-fra-lzp-p-projects-vcn',
                    drg_route_table_key: 'DRGRT-FRA-LZP-SPOKES-KEY',
                    network_details: {
                      type: 'VCN',
                      attached_resource_key: 'VCN-FRA-LZP-P-FINOPS-KEY',
                    },
                  } + finops_network_tags,
                },
                drg_route_distributions: {
                  'IRTD-FRA-LZP-HUB-KEY': {
                    display_name: 'irtd-fra-lzp-hub',
                    distribution_type: 'IMPORT',
                    statements: {
                      'ROUTE-TO-VCN-FINOPS-KEY': {
                        action: 'ACCEPT',
                        priority: 10,
                        match_criteria: {
                          match_type: 'DRG_ATTACHMENT_ID',
                          attachment_type: 'VCN',
                          drg_attachment_key: 'DRGATT-FRA-LZP-P-FINOPS-VCN-KEY',
                        },
                      },
                    },
                  } + shared_tags,
                  'IRTD-FRA-LZP-SPOKE-KEY': {
                    display_name: 'irtd-fra-lzp-spoke',
                    distribution_type: 'IMPORT',
                    statements: {
                      'ROUTE-TO-VCN-S-HUB-KEY': {
                        action: 'ACCEPT',
                        priority: 10,
                        match_criteria: {
                          match_type: 'DRG_ATTACHMENT_ID',
                          attachment_type: 'VCN',
                          drg_attachment_key: 'DRGATT-FRA-LZP-HUB-VCN-KEY',
                        },
                      },
                      'ROUTE-TO-VCN-S-FINOPS-KEY': {
                        action: 'ACCEPT',
                        priority: 20,
                        match_criteria: {
                          match_type: 'DRG_ATTACHMENT_ID',
                          attachment_type: 'VCN',
                          drg_attachment_key: 'DRGATT-FRA-LZP-P-FINOPS-VCN-KEY',
                        },
                      },
                    },
                  } + shared_tags,
                },
                drg_route_tables: {
                  'DRGRT-FRA-LZP-HUB-KEY': {
                    display_name: 'drgrt-fra-lzp-hub',
                    import_drg_route_distribution_key: 'IRTD-FRA-LZP-HUB-KEY',
                    is_ecmp_enabled: false,
                    route_rules: {},
                  } + shared_tags,
                  'DRGRT-FRA-LZP-SPOKES-KEY': {
                    display_name: 'drgrt-fra-lzp-spokes',
                    import_drg_route_distribution_key: 'IRTD-FRA-LZP-SPOKE-KEY',
                    is_ecmp_enabled: false,
                    route_rules: {},
                  } + shared_tags,
                },
              } + shared_tags,
            },
            l7_load_balancers: {
              'LB-FRA-LZP-HUB-01-KEY': {
                display_name: 'lb-fra-lzp-hub-01',
                ip_mode: 'IPV4',
                is_private: false,
                network_security_group_keys: ['NSG-FRA-LZP-HUB-LB-KEY'],
                shape: 'flexible',
                subnet_ids: [],
                subnet_keys: ['SN-FRA-LZP-HUB-LB-KEY'],
                shape_details: {
                  maximum_bandwidth_in_mbps: 10,
                  minimum_bandwidth_in_mbps: 10,
                },
                listeners: {
                  'LBLSNR-FRA-LZP-HUB-011-80-KEY': {
                    name: 'lblsnr-fra-lzp-hub-01-80',
                    port: '80',
                    protocol: 'HTTP',
                    default_backend_set_key: 'LBBKST-FRA-LZP-HUB-00-KEY',
                    routing_policy_key: 'LBRT-FRA-LZP-HUB-01-KEY',
                    connection_configuration: {
                      idle_timeout_in_seconds: 1200,
                    },
                  },
                },
                backend_sets: {
                  'LBBKST-FRA-LZP-HUB-00-KEY': {
                    name: 'lbbkst-fra-lzp-hub-01-00',
                    policy: 'LEAST_CONNECTIONS',
                    health_checker: {
                      interval_ms: 10000,
                      is_force_plain_text: true,
                      port: 80,
                      protocol: 'HTTP',
                      retries: 3,
                      return_code: 200,
                      timeout_in_millis: 3000,
                      url_path: '/',
                    },
                  },
                  'LBBKST-FRA-LZP-HUB-01-01-KEY': {
                    name: 'lbbkst-fra-lzp-hub-01-01-app1',
                    policy: 'LEAST_CONNECTIONS',
                    backends: {
                      'LBBE-FRA-LZP-HUB-01-01-KEY': {
                        ip_address: '10.0.64.10',
                        port: 80,
                      },
                    },
                    health_checker: {
                      interval_ms: 10000,
                      is_force_plain_text: true,
                      port: 80,
                      protocol: 'HTTP',
                      retries: 3,
                      return_code: 200,
                      timeout_in_millis: 3000,
                      url_path: '/testapp1/',
                    },
                  },
                  'LBBKST-FRA-LZP-HUB-01-02-KEY': {
                    name: 'lbbkst-fra-lzp-hub-01-02-app2',
                    policy: 'LEAST_CONNECTIONS',
                    backends: {
                      'LBBE-FRA-LZP-HUB-01-02-KEY': {
                        ip_address: '10.0.128.10',
                        port: 80,
                      },
                    },
                    health_checker: {
                      interval_ms: 10000,
                      is_force_plain_text: true,
                      port: 80,
                      protocol: 'HTTP',
                      retries: 3,
                      return_code: 200,
                      timeout_in_millis: 3000,
                      url_path: '/testapp2/',
                    },
                  },
                },
                routing_policies: {
                  'LBRT-FRA-LZP-HUB-01-KEY': {
                    name: 'lbrt-fra-lzp-hub-01',
                    condition_language_version: 'V1',
                    rules: {
                      lbrouterule_testapp1: {
                        name: 'testapp1',
                        condition: "all(http.request.url.path sw (i '/testapp1/'))",
                        actions: {
                          'action-1': {
                            name: 'FORWARD_TO_BACKENDSET',
                            backend_set_key: 'LBBKST-FRA-LZP-HUB-01-01-KEY',
                          },
                        },
                      },
                      lbrouterule_testapp2: {
                        name: 'testapp2',
                        condition: "all(http.request.url.path sw (i '/testapp2/'))",
                        actions: {
                          'action-2': {
                            name: 'FORWARD_TO_BACKENDSET',
                            backend_set_key: 'LBBKST-FRA-LZP-HUB-01-02-KEY',
                          },
                        },
                      },
                    },
                  },
                },
              } + shared_tags,
            },
          },
        },
      },
    },
  }
