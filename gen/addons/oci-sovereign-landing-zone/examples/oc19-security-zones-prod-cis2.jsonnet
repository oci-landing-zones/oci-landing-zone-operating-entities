// Frankfurt sovereign example: optional Recipe 02 for production at CIS Level 2.
local profiles = import '../../oci-security-zones/profiles.libsonnet';
local publish = import '../../oci-security-zones/published.libsonnet';
publish(profiles.environment_cis2 + { realm: 'oc19', reporting_region: 'eu-frankfurt-2' })
