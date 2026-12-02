import { generateOutputs } from '../generator/generate';
import { generateDrFileBundle } from './disasterRecoveryGeneration';
import { drDesignFingerprint } from './disasterRecoverySavedDesign';
import type { DeploymentGenerationRequest, DeploymentGenerationResult } from './deploymentGeneration';

self.onmessage = async ({ data: { model, legacyDr } }: MessageEvent<DeploymentGenerationRequest>) => {
  let result: DeploymentGenerationResult;
  try {
    const { config, files } = legacyDr ? {
      config: drDesignFingerprint(model, legacyDr),
      files: await generateDrFileBundle(model, legacyDr),
    } : await generateOutputs(model);
    result = { ok: true, outputs: { config, files } };
  } catch (error) {
    result = { ok: false, message: error instanceof Error ? error.message : 'Could not generate the deployment files.' };
  }
  self.postMessage(result);
};
