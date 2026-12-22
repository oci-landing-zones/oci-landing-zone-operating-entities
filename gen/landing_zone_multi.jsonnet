// Config-mode entrypoint for the CLI and Studio.
local landing_zone = import 'landing_zone.libsonnet';
local stack_outputs = import 'stack_outputs.libsonnet';

function(config) stack_outputs(landing_zone(config))
