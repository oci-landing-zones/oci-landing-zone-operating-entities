import type { LzModel } from '../model/types';
import type { DrDesignDraft } from './disasterRecoveryDesign';
import type { LzOutputs, LzRecord } from './lzStore';
import { serializeConfig } from './lzConfig';

export function drDesignFingerprint(model: LzModel, draft: DrDesignDraft): string {
  return JSON.stringify({ home: serializeConfig(model), draft });
}

export function isCurrentDrOutputSet(record: LzRecord, outputs: LzOutputs): boolean {
  return !!record.disasterRecovery
    && outputs.config === drDesignFingerprint(record.model, record.disasterRecovery.draft)
    && ['Home/config.jsonnet', 'Home/network.json', 'DR/config.jsonnet', 'DR/network.json'].every((path) => Object.hasOwn(outputs.files, path))
    && !Object.keys(outputs.files).some((path) => /^(Home|DR)\/(network|(?:security|observability)_cis[12])_pre\.json$/.test(path));
}
