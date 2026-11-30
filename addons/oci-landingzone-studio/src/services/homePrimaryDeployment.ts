import type { LzModel } from '../model/types';
import { buildConfig, type LzConfig } from './lzConfig';
import { CONFIG_FILENAME } from '../generator/outputNames';
import { deploymentReadme } from './deployment';
import { costCenterCoverage, costCenterCoverageError } from './costCenterCoverage';

/** Each Studio configuration downloads one complete deployment stack. */
export async function deploymentDownloadFiles(model: LzModel, generated: { config: string; files: Record<string, string> }, configOverride?: LzConfig): Promise<Record<string, string>> {
  const config = configOverride ?? buildConfig(model);
  const error = costCenterCoverageError(costCenterCoverage(generated.files), model);
  if (error) throw new Error(error);
  return {
    [CONFIG_FILENAME]: generated.config,
    ...generated.files,
    'README.txt': deploymentReadme(config, Object.keys(generated.files)),
  };
}
