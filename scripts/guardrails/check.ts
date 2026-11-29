import { readFileSync } from 'node:fs';
import { projectSchema } from '../../src/state/schema.js';
import { assertOfflineEnvironment } from '../../src/security/policy.js';
projectSchema.parse(JSON.parse(readFileSync('state/project.json', 'utf8')));
assertOfflineEnvironment(process.env);
for (const path of [
  'AGENTS.md',
  '.github/CODEOWNERS',
  'docs/security.md',
  '.github/workflows/ci.yml',
  '.github/workflows/agent-review.yml',
])
  if (!readFileSync(path, 'utf8').trim())
    throw new Error('Missing governance ' + path);
const workflow = readFileSync('.github/workflows/agent-review.yml', 'utf8');
if (workflow.includes('pull_request_target:'))
  throw new Error('Unsafe review trigger');
console.log(
  'Local safety configuration verified; external repository enforcement not implied.',
);
