import { runCampaignBaseline } from '../evals/campaign-baseline.js';

const report = await runCampaignBaseline(Number(process.argv[2] ?? 1));
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
