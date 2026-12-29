// Pair each model definition with its network renderer.
local definitions = import 'definitions.libsonnet';

{
  hub_a: definitions.hub_a + { render:: import 'hub_a.libsonnet' },
  hub_b: definitions.hub_b + { render:: import 'hub_b.libsonnet' },
  hub_c: definitions.hub_c + { render:: import 'hub_c.libsonnet' },
  hub_d: definitions.hub_d + { render:: import 'hub_d.libsonnet' },
  hub_e: definitions.hub_e + { render:: import 'hub_e.libsonnet' },
}
