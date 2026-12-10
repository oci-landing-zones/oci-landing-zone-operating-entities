import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { generateDeploymentFiles, type DeploymentGenerationResult } from './deploymentGeneration';

function validModel() {
  const model = emptyLzModel();
  model.foundation.notifications!.default = 'ops@example.com';
  return model;
}

function installWorker() {
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: undefined as ((event: { data: DeploymentGenerationResult }) => void) | undefined,
    onmessageerror: undefined as (() => void) | undefined,
  };
  vi.stubGlobal('Worker', vi.fn(function () { return worker; }));
  return worker;
}

afterEach(() => vi.unstubAllGlobals());

describe('deployment generation worker', () => {
  it('forwards the request and releases the worker after receiving the files', async () => {
    const worker = installWorker();
    const request = { model: validModel() };
    const pending = generateDeploymentFiles(request, new AbortController().signal);
    const outputs = { config: '{}', files: { 'network.json': '{}' } };

    expect(worker.postMessage).toHaveBeenCalledWith(request);
    worker.onmessage?.({ data: { ok: true, outputs } });

    await expect(pending).resolves.toEqual(outputs);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid recipients before starting a worker', async () => {
    installWorker();
    const model = validModel();
    model.foundation.notifications!.default += ',';
    await expect(generateDeploymentFiles({ model }, new AbortController().signal))
      .rejects.toThrow('Foundations → Observability → Notifications (all topics): Enter valid email addresses separated by commas.');
    expect(Worker).not.toHaveBeenCalled();
  });

  it('terminates the worker when the request is cancelled', async () => {
    const worker = installWorker();
    const controller = new AbortController();
    const pending = generateDeploymentFiles({ model: validModel() }, controller.signal);

    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('releases the worker if its response cannot be deserialized', async () => {
    const worker = installWorker();
    const pending = generateDeploymentFiles({ model: validModel() }, new AbortController().signal);

    worker.onmessageerror?.();

    await expect(pending).rejects.toThrow('Could not run the deployment generator');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
});
