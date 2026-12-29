import fs from 'node:fs';
import path from 'node:path';

interface Finding {
  id: string;
  severity?: string;
  ruleId?: string;
  state?: string;
  selector?: string;
}

const SEVERITY_RANK: Record<string, number> = {
  minor: 1,
  moderate: 2,
  serious: 3,
  critical: 4,
};

const baselinePath = process.argv[2] ?? path.resolve('evals', 'baseline-findings.json');
const candidatePath = process.argv[3] ?? path.resolve('evals', 'results', 'normalized-findings.json');
const minSeverity = (process.argv[4] ?? 'serious').toLowerCase();
const minRank = SEVERITY_RANK[minSeverity] ?? 3;

function readFindings(filePath: string): Finding[] {
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Finding[];
}

const baseline = readFindings(baselinePath);
const candidate = readFindings(candidatePath);

const baselineIds = new Set(baseline.map((f) => f.id));
const introduced = candidate.filter((f) => !baselineIds.has(f.id));
const blocking = introduced.filter((f) => (SEVERITY_RANK[f.severity ?? ''] ?? 0) >= minRank);

console.log(`Baseline findings:  ${baseline.length}`);
console.log(`Candidate findings: ${candidate.length}`);
console.log(`Newly introduced:   ${introduced.length}`);
console.log(`Blocking (>= ${minSeverity}): ${blocking.length}`);

if (blocking.length > 0) {
  console.error('\nNew blocking accessibility violations:');
  for (const f of blocking) {
    console.error(`- [${f.severity}] ${f.id}`);
  }
  process.exit(1);
}

console.log('\nPR gate passed: no new blocking violations.');
