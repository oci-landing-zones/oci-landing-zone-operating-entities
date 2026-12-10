local defaults = import '../../defaults.libsonnet';

{ [hub]: { config: defaults[hub] } for hub in std.objectFields(defaults) }
