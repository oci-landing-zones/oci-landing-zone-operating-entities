// Public raw-config entrypoint for the complete set of domain documents.
local assemble = import 'assemble.libsonnet';
local render_context = import 'render_context.libsonnet';

function(raw_config) assemble(render_context.from_raw_config(raw_config))
