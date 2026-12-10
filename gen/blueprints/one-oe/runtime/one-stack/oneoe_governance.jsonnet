local profiles = import './profiles.libsonnet';
local published = import './published.libsonnet';
published.render(profiles.hub_a.config).governance
