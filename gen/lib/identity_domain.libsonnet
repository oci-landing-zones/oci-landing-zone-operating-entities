local validation = import 'validation.libsonnet';
local default_name = 'id_lz_common';
local allowed_name_chars = std.stringChars('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-');

{
  default_name:: default_name,

  normalize(domains)::
    local path = 'config.identity_domains';
    local valid_domains = validation.allowed_keys(validation.object(domains, path), path, ['common']);
    local common_path = path + '.common';
    local common = validation.allowed_keys(validation.object(std.get(valid_domains, 'common', {}), common_path), common_path, ['display_name']);
    local name = std.get(common, 'display_name', default_name);
    local name_path = common_path + '.display_name';
    assert std.type(name) == 'string' : name_path + ' must be a string';
    assert std.length(name) >= 1 && std.length(name) <= 100 : name_path + ' must contain between 1 and 100 characters';
    assert std.all([std.member(allowed_name_chars, char) for char in std.stringChars(name)]) :
      name_path + ' may contain only letters, numbers, hyphens, periods, and underscores';
    { common: { display_name: name } },

  common_name(config):: self.normalize(std.get(config, 'identity_domains', {})).common.display_name,

  group(domain, name):: "'" + domain + "'/'" + name + "'",
}
