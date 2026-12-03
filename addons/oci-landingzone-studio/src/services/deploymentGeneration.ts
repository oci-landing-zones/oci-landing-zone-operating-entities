import type { LzModel } from '../model/types';
import type { DrDesignDraft } from './disasterRecoveryDesign';
import { deploymentNotificationErrors } from './notificationEmails';

export type DeploymentGenerationRequest = {
  model: LzModel;
  legacyDr?: DrDesignDraft;
};

export type DeploymentFiles = { config: string; files: Record<string, string> };
export type DeploymentGenerationResult =
  | { ok: true; outputs: DeploymentFiles }
  | { ok: false; message: string };

export async function generateDeploymentFiles(request: DeploymentGenerationRequest, signal: AbortSignal): Promise<DeploymentFiles> {
  signal.throwIfAborted();
  const errors = deploymentNotificationErrors(request.model, request.legacyDr);
  if (errors.length) throw new Error(errors.join('\n'));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./deploymentGeneration.worker.ts', import.meta.url), { type: 'module' });
    const cleanup = () => {
      signal.removeEventListener('abort', abort);
      worker.terminate();
    };
    const abort = () => { cleanup(); reject(signal.reason); };
    const failed = () => {
      cleanup();
      reject(new Error('Could not run the deployment generator. Reload Studio and try again.'));
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<DeploymentGenerationResult>) => {
      cleanup();
      if (event.data.ok) resolve(event.data.outputs);
      else reject(new Error(event.data.message));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      failed();
    };
    worker.onmessageerror = failed;
    try { worker.postMessage(request); }
    catch (error) { cleanup(); reject(error); }
  });
}
