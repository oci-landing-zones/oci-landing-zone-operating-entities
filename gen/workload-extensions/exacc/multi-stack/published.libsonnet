local render_context = import '../../../render_context.libsonnet';
local descriptions = import '../descriptions.libsonnet';
local exacc = import '../exacc.libsonnet';
local products = import '../../exadb/products.libsonnet';
local publication = import '../../exadb/publication.libsonnet';

{
  render(config)::
    publication(
      render_context.from_raw_config(config),
      products.exacc,
      exacc,
      descriptions,
      'ExaCC multi-stack'
    ),
}
