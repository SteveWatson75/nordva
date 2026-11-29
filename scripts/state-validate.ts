import { readFileSync } from 'node:fs';
import { validateState } from '../src/state/schema.js';
const result = validateState(
  JSON.parse(readFileSync('state/project.json', 'utf8')),
  JSON.parse(readFileSync('state/roadmap.json', 'utf8')),
);
console.log(
  `State valid: ${result.roadmap.tasks.length} tasks across ${result.roadmap.phases.length} phases`,
);
