// function(profile) -> published One-OE security with the landing-zone baseline only.
function(profile)
  local result = (import '../../../../landing_zone.libsonnet')(profile.config);
  local recipe1_only = import '../../../../lib/baseline_security.libsonnet';
  {
    security_cis1: recipe1_only(result.security_cis1_pre),
    security_cis2: recipe1_only(result.security_cis2_pre),
  }
