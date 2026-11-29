import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
// Tracked and untracked source, excluding ignored dependencies/build outputs.
const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean);
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /AKIA[0-9A-Z]{16}/,
  /gh[pousr]_[A-Za-z0-9]{30,}/,
  /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/,
];
const violations: string[] = [];
for (const file of new Set(files)) {
  if (file === 'package-lock.json') continue;
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (patterns.some((p) => p.test(text))) violations.push(file);
}
if (violations.length)
  throw new Error('Potential secret found in: ' + violations.join(', '));
console.log(
  `Secret patterns checked across ${files.length} files; not a guarantee of absence.`,
);
