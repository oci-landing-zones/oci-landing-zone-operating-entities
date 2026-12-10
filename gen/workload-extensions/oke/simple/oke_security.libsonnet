// Shared security Vault and per-cluster OKE encryption key contribution.

local cost_tags = import '../../../lib/cost_tags.libsonnet';

function(ctx) {
  local shared_tags = cost_tags.field(ctx.params.config, 'security'),
  vaults_configuration+: cost_tags.field(ctx.params.config, 'security', field='default_defined_tags') + {
    default_compartment_id: ctx.n.key_global('CMP', ['SECURITY']),

    vaults+: {
      [ctx.vault_key]: shared_tags + {
        name: ctx.vault_name,
      },
    },

    keys+: {
      [ctx.kube_secret_key]: cost_tags.field(ctx.params.config, 'security', environment=ctx.scope.scope_name) + {
        name: ctx.kube_secret_key_name,
        protection_mode: 'HSM',
        vault_key: ctx.vault_key,
        // The shared Vault remains in the security compartment, while each
        // cluster-specific key is created in its owning OKE platform
        // compartment. Orchestrator resolves this configuration key through
        // kms_dependency for the cluster and node-pool modules.
        compartment_id: ctx.cmp_key,
      },
    },
  },
}
