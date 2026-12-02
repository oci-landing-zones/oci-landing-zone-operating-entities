// Keep the landing-zone target and only the recipes referenced by that target.
function(security, enabled=true)
  if !enabled then {
    [key]: security[key]
    for key in std.objectFields(security)
    if key != 'security_zones_configuration'
  } else
  local zones = security.security_zones_configuration;
  local targets = {
    [key]: zones.security_zones[key]
    for key in std.objectFields(zones.security_zones)
    if zones.security_zones[key].compartment_id == 'CMP-LANDINGZONE-KEY'
  };
  local recipe_keys = [target.recipe_key for target in std.objectValues(targets)];
  security + {
    security_zones_configuration: zones + {
      recipes: { [key]: zones.recipes[key] for key in recipe_keys },
      security_zones: targets,
    },
  }
