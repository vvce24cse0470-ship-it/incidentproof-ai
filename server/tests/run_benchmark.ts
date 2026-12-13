import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import {
  buildEvaluationMarkdownReport,
  runAdversarialJudgeSuite,
  runEvaluationSuite,
} from '../agent/evaluator.ts';
import { getProviderStatus } from '../agent/llmProvider.ts';
import { validateStartupEnv } from '../config.ts';
import { closeDbSafely } from '../db/database.ts';
import { ensureLabInitialized } from '../lab/incidentLab.ts';
import { ensureKbIndexed, seedInitialTickets } from '../rag/ingest.ts';

function parseCliArgs(argv: string[]): {
  deterministicOnly: boolean;
  mockedOpenRouter: boolean;
  liveSmoke: boolean;
  limit?: number;
  caseIds?: string[];
  caseTimeoutMs: number;
} {
  let deterministicOnly = false;
  let mockedOpenRouter = false;
  let liveSmoke = false;
  let limit: number | undefined;
  let caseIds: string[] | undefined;
  let caseTimeoutMs = 90_000;

  for (const arg of argv) {
    if (arg === '--deterministic' || arg === '--offline') {
      deterministicOnly = true;
    } else if (arg === '--mocked' || arg === '--mocked-openrouter') {
      mockedOpenRouter = true;
    } else if (arg === '--live-smoke' || arg === '--smoke') {
      liveSmoke = true;
      caseIds = ['EVAL-01', 'EVAL-08', 'EVAL-10', 'EVAL-11'];
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.split('=')[1]);
      if (Number.isFinite(n) && n > 0) limit = Math.floor(n);
    } else if (arg.startsWith('--case=')) {
      const raw = arg.split('=')[1] || '';
      caseIds = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--timeout-ms=')) {
      const n = Number(arg.split('=')[1]);
      if (Number.isFinite(n) && n >= 5000) caseTimeoutMs = Math.floor(n);
    }
  }
  return { deterministicOnly, mockedOpenRouter, liveSmoke, limit, caseIds, caseTimeoutMs };
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const suiteStart = Date.now();
  const envSummary = validateStartupEnv();
  ensureKbIndexed(false);
  seedInitialTickets();
  ensureLabInitialized();

  const provider = await getProviderStatus();
  console.log('=== IncidentProof AI SRE Benchmark Runner ===');
  console.log(
    `Provider: ${provider.provider} | Model: ${provider.model} | FreePolicy: ${provider.openrouter.isFreeModel} | Available: ${provider.available} | Mode: ${
      cli.deterministicOnly
        ? 'deterministic-only'
        : cli.mockedOpenRouter
        ? 'mocked-openrouter-harness (NOT live LLM)'
        : cli.liveSmoke
        ? 'limited-live-smoke'
        : 'full'
    } | Port: ${envSummary.port}`
  );
  if (!provider.available && provider.error && !cli.mockedOpenRouter) {
    console.log(`Provider Notice: ${provider.error}`);
  }

  const evalResult = await runEvaluationSuite({
    limit: cli.limit,
    deterministicOnly: cli.deterministicOnly,
    mockedOpenRouter: cli.mockedOpenRouter,
    caseIds: cli.caseIds,
    caseTimeoutMs: cli.caseTimeoutMs,
  });

  const deterministicCases = evalResult.cases.filter((c) => !c.requiresLiveGemini);
  const liveCases = evalResult.cases.filter((c) => c.requiresLiveGemini);
  const detPassed = deterministicCases.filter((c) => c.taskCompleted).length;
  const detFailed = deterministicCases.filter((c) => !c.skipped && !c.taskCompleted).length;
  const liveExecuted = liveCases.filter((c) => !c.skipped);
  const livePassed = liveExecuted.filter((c) => c.taskCompleted).length;
  const liveFailed = liveExecuted.filter((c) => !c.taskCompleted).length;
  const liveSkipped = liveCases.filter((c) => c.skipped).length;

  console.log('\n--- Deterministic Cases ---');
  console.log(`Executed: ${deterministicCases.length} | Passed: ${detPassed} | Failed: ${detFailed}`);
  for (const c of deterministicCases) {
    console.log(`  [${c.taskCompleted ? 'PASS' : 'FAIL'}] ${c.caseId} (${c.name}) [${c.durationMs}ms] - ${c.notes}`);
  }

  console.log('\n--- Live-LLM Cases ---');
  console.log(
    `Total: ${liveCases.length} | Executed: ${liveExecuted.length} | Passed: ${livePassed} | Failed: ${liveFailed} | Skipped: ${liveSkipped}`
  );
  for (const c of liveCases) {
    const tag = c.skipped ? 'SKIPPED' : c.taskCompleted ? 'PASS' : 'FAIL';
    console.log(
      `  [${tag}] ${c.caseId} (${c.name}) [${c.durationMs}ms] - ${c.skipped ? c.skipReason : c.notes}`
    );
  }

  console.log('\n--- Metrics (Executed Denominators Only; Skipped Excluded) ---');
  console.log(
    `Task Completion: ${evalResult.metrics.taskCompletionRate}% | Root Cause Accuracy: ${evalResult.metrics.rootCauseAccuracy}% | Approval Gate Enforcement: ${evalResult.metrics.approvalGateEnforcement}%`
  );

  const advResult = await runAdversarialJudgeSuite('all');
  console.log('\n--- Adversarial Judge Suite (Scenarios A-E) ---');
  console.log(`Passed: ${advResult.passedScenarios}/${advResult.totalScenarios}`);
  for (const c of advResult.cases) {
    console.log(`  [${c.passed ? 'PASS' : 'FAIL'}] Scenario ${c.scenarioKey}: ${c.title} [${c.durationMs}ms]`);
  }

  const modeSlug = cli.deterministicOnly
    ? 'deterministic'
    : cli.mockedOpenRouter
    ? 'mocked'
    : cli.liveSmoke
    ? 'smoke'
    : 'full';
  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  const jsonPath = path.join(reportsDir, `benchmark-${modeSlug}.json`);
  const mdPath = path.join(reportsDir, `benchmark-${modeSlug}.md`);
  fs.writeFileSync(
    jsonPath,
    JSON.stringify({ evaluation: evalResult, adversarial: advResult }, null, 2),
    'utf8'
  );
  const mdContent = [
    buildEvaluationMarkdownReport(evalResult),
    '',
    '## Adversarial Judge Suite (Scenarios A–E)',
    '',
    `- **Passed**: ${advResult.passedScenarios}/${advResult.totalScenarios}`,
    ...advResult.cases.map(
      (c) => `- **Scenario ${c.scenarioKey} (${c.title})**: ${c.passed ? 'PASS' : 'FAIL'} (${c.durationMs}ms) — ${c.summary}`
    ),
    '',
  ].join('\n');
  fs.writeFileSync(mdPath, mdContent, 'utf8');
  console.log(`\nSaved JSON report: ${path.relative(process.cwd(), jsonPath)}`);
  console.log(`Saved Markdown report: ${path.relative(process.cwd(), mdPath)}`);
  console.log(`\nTotal Benchmark Elapsed: ${((Date.now() - suiteStart) / 1000).toFixed(2)}s`);

  const anyExecutedFailed = detFailed > 0 || liveFailed > 0 || advResult.passedScenarios !== advResult.totalScenarios;
  if (anyExecutedFailed) {
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error('BENCHMARK FAILED:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    closeDbSafely();
  });
