import type { LzModel } from '../model/types';

export const DEFAULT_IDENTITY_DOMAIN_NAME = 'id_lz_common';

export function identityDomainNameError(name: string): string | null {
  if (!name) return 'Enter an identity domain name.';
  if (name.length > 100) return 'Use 100 characters or fewer.';
  return /[^a-zA-Z0-9_.-]/.test(name) ? 'Use only letters, numbers, hyphens, periods, and underscores.' : null;
}

export function validateIdentityDomain(model: LzModel): string[] {
  const name = model.foundation.identityDomainName ?? DEFAULT_IDENTITY_DOMAIN_NAME;
  const error = identityDomainNameError(name);
  if (!error) return [];
  if (model.foundation.stackScope === 'regional') {
    return [`Existing identity domain: ${error} In a standalone Secondary, go to Foundations → Foundation → Secondary settings. For a linked Secondary, edit the domain in the Primary configuration under Foundations → IAM.`];
  }
  return [`Foundations → IAM → Identity domains: ${error}`];
}
