/**
 * Names of the generator's artifacts, split out from `generate.ts` so the UI can
 * label and order saved outputs without importing the generator itself — that
 * module eagerly bundles ~0.7 MB of vendored jsonnet.
 */

/** The canonical network artifact. */
export const PRIMARY_OUTPUTS = ['network.json'] as const;

/** Filename the wizard's own config is written under, inside the bundle. */
export const CONFIG_FILENAME = 'config.jsonnet';

export function environmentSecurityZonesFile(cis: 1 | 2): string {
  return `security_zones_environment_cis${cis}.json`;
}

const separateAddOnFiles = ([1, 2] as const).map(environmentSecurityZonesFile);

/** What each surfaced artifact is for, so a reviewer knows which to deploy first. */
export const OUTPUT_BLURB: Record<string, string> = {
  'network.json': 'Creates the network and routing, resolving firewall and NLB targets from resource keys.',
};

/** Old staged-network bundles must be regenerated even when their config matches. */
export function isCurrentOutputSet(output: { config: string; files: Record<string, string> } | null, config: string): boolean {
  return output !== null
    && output.config === config
    && Object.hasOwn(output.files, 'network.json')
    && !Object.keys(output.files).some((file) => /^(security|observability)_cis[12]_pre\.json$/.test(file))
    && !Object.hasOwn(output.files, 'network_pre.json')
    && !Object.hasOwn(output.files, 'oke_clusters.json')
    && !Object.hasOwn(output.files, 'oke_workers.json');
}

export interface DeploymentStage {
  title: string;
  description: string;
  files: string[];
}

const persistent = ['iam.json', 'governance.json'];

/**
 * Builds the rms-facade input sets with the same security and observability files in both phases.
 */
export function deploymentStages(availableFiles: string[], completionNetwork: 'network.json' | 'network_backends.json' = 'network.json'): DeploymentStage[] {
  const deployable = availableFiles.filter((file) => file.endsWith('.json')
    && !file.endsWith('_output.json') && !file.includes('/') && file !== 'network_pre.json'
    && !separateAddOnFiles.includes(file));
  const available = new Set(deployable);
  if (!available.has(completionNetwork)) throw new Error(`Generate ${completionNetwork} before selecting it for deployment.`);
  const keep = (files: string[]) => [...new Set(files.filter((file) => available.has(file)))];
  const controls = deployable.filter((file) => /^(security|observability)_cis[12]\.json$/.test(file));
  const initialControls = controls.map((file) => {
    const pre = file.replace('.json', '_pre.json');
    return available.has(pre) ? pre : file;
  });
  const extensionFiles = deployable.filter((file) =>
    !persistent.includes(file)
    && file !== 'network.json'
    && file !== 'network_pre.json'
    && file !== 'network_backends.json'
    && !file.startsWith('security_cis')
    && !file.startsWith('observability_cis'),
  );

  const firstFiles = keep([...persistent, 'network.json', ...initialControls]);
  const first = {
    title: '1. Create the landing zone',
    description: 'Deploy the network, security controls, and observability together.',
    files: firstFiles,
  };
  const finalFiles = keep([...persistent, completionNetwork, ...controls, ...extensionFiles]);
  if (firstFiles.length === finalFiles.length && firstFiles.every((file) => finalFiles.includes(file))) return [first];
  return [first, {
    title: '2. Complete networking and workloads',
    description: 'Update the same stack with the listed files, then plan and apply again.',
    files: finalFiles,
  }];
}
