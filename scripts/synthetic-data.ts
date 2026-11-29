import {
  DEFAULT_OUTPUT_DIR,
  resetSyntheticDataset,
  seedSyntheticDataset,
} from '../src/domain/synthetic/seed.js';

// Seed/reset commands for the reproducible synthetic dataset. They run via
// `npx tsx scripts/synthetic-data.ts seed|reset` because package.json is a
// protected governance file (see state/decisions-required.md D04).
const [command, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const index = rest.indexOf(`--${name}`);
  return index >= 0 ? rest[index + 1] : undefined;
};
const outputDir = flag('out') ?? DEFAULT_OUTPUT_DIR;

switch (command) {
  case 'seed': {
    const seedFlag = flag('seed');
    const seed = seedFlag === undefined ? undefined : Number(seedFlag);
    if (seed !== undefined && (!Number.isInteger(seed) || seed < 0)) {
      console.error('--seed must be a non-negative integer');
      process.exit(1);
    }
    const { manifest, datasetPath } = seedSyntheticDataset({
      ...(seed === undefined ? {} : { seed }),
      outputDir,
    });
    console.log(
      `Seeded synthetic dataset at ${datasetPath} (seed ${manifest.seed}, asOf ${manifest.asOf}, sha256 ${manifest.datasetSha256})`,
    );
    for (const [name, count] of Object.entries(manifest.counts))
      console.log(`  ${name}: ${count}`);
    break;
  }
  case 'reset': {
    const removed = resetSyntheticDataset(outputDir);
    console.log(
      removed.length
        ? `Removed generated files: ${removed.join(', ')}`
        : `No generated files to remove in ${outputDir}`,
    );
    break;
  }
  default:
    console.error(
      'Usage: npx tsx scripts/synthetic-data.ts seed [--seed N] [--out DIR] | reset [--out DIR]',
    );
    process.exit(1);
}
