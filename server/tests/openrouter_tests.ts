import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import http from 'node:http';
import { getProviderStatus } from '../agent/llmProvider.ts';
import {
  assertFreeOpenRouterModel,
  convertFunctionDeclarationsToOpenRouterTools,
  convertGeminiContentsToOpenRouterMessages,
  OpenRouterApiError,
  openrouterCheckHealth,
  openrouterGenerateStructuredJson,
  openrouterGenerateToolDecisionStep,
  validateOpenRouterToolCalls,
} from '../agent/openrouterClient.ts';
import { runInvestigationWorkflow } from '../agent/orchestrator.ts';
import { computeProposalHash, redactSecretsForExport } from '../agent/safety.ts';
import { AGENT_FUNCTION_DECLARATIONS, executeAllowlistedTool, ToolContext } from '../agent/tools.ts';
import { validateStartupEnv } from '../config.ts';
import { getDb } from '../db/database.ts';
import { resetLabToHealthy, runLiveLabProbe, triggerFailureScenario } from '../lab/incidentLab.ts';
import { apiRouter } from '../routes/api.ts';

interface MockServerHandle {
  baseUrl: string;
  requests: Array<{ path: string; authHeader: string; body: Record<string, unknown> | null }>;
  close: () => Promise<void>;
}

async function startMockOpenRouterServer(
  handler: (
    reqPath: string,
    body: Record<string, unknown> | null,
    res: http.ServerResponse,
    callIndex: number,
    headers: http.IncomingHttpHeaders
  ) => void
): Promise<MockServerHandle> {
  const requests: Array<{ path: string; authHeader: string; body: Record<string, unknown> | null }> = [];
  let chatCount = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed: Record<string, unknown> | null = null;
      if (raw) {
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
      }
      const reqPath = req.url || '/';
      requests.push({
        path: reqPath,
        authHeader: String(req.headers.authorization || ''),
        body: parsed,
      });
      const idx = reqPath === '/chat/completions' ? ++chatCount : 0;
      handler(reqPath, parsed, res, idx, req.headers);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export async function runOpenRouterTests(): Promise<number> {
  let passedChecks = 0;
  const markPass = (label: string) => {
    passedChecks++;
    console.log(`PASS [OPENROUTER-${passedChecks}] ${label}`);
  };

  const prevProvider = process.env.AI_PROVIDER;
  const prevOrUrl = process.env.OPENROUTER_BASE_URL;
  const prevOrModel = process.env.OPENROUTER_MODEL;
  const prevOrKey = process.env.OPENROUTER_API_KEY;
  const prevOrTimeout = process.env.OPENROUTER_TIMEOUT_MS;
  const prevGeminiKey = process.env.GEMINI_API_KEY;

  try {
    process.env.AI_PROVIDER = 'openrouter';
    process.env.OPENROUTER_MODEL = 'openrouter/free';
    process.env.OPENROUTER_API_KEY = 'sk-or-v1-test-mock-key-0000000000000000';

    // 1. Connection success, health check, startup config, and tool schema conversion
    {
      const mock = await startMockOpenRouterServer((reqPath, _body, res, _idx, headers) => {
        if (reqPath === '/auth/key') {
          assert.equal(headers.authorization, 'Bearer sk-or-v1-test-mock-key-0000000000000000');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ data: { label: 'test-key', is_free_tier: true } }));
          return;
        }
        res.writeHead(404);
        res.end();
      });
      try {
        process.env.OPENROUTER_BASE_URL = mock.baseUrl;
        const summary = validateStartupEnv();
        assert.equal(summary.aiProvider, 'openrouter');
        assert.equal(summary.openrouterModel, 'openrouter/free');
        assert.equal(summary.openrouterIsFree, true);
        assert.equal(summary.isLocalInference, false);

        const health = await openrouterCheckHealth({ probeRemote: true });
        assert.equal(health.configured, true);
        assert.equal(health.isFreeModel, true);
        assert.equal(health.reachable, true);

        const status = await getProviderStatus({ probeRemote: true });
        assert.equal(status.provider, 'openrouter');
        assert.equal(status.available, true);
        assert.equal(status.model, 'openrouter/free');

        const orTools = convertFunctionDeclarationsToOpenRouterTools(AGENT_FUNCTION_DECLARATIONS);
        assert.equal(orTools.length, AGENT_FUNCTION_DECLARATIONS.length);
        assert.equal(orTools[0].type, 'function');
        assert.equal(orTools[0].function.parameters.type, 'object');
      } finally {
        await mock.close();
      }
      markPass('OpenRouter startup config, health probe, and OpenAI tool schema conversion verified');
    }

    // 2. Missing API key & Auth failure (401/403) + Secret redaction
    {
      delete process.env.OPENROUTER_API_KEY;
      const status = await getProviderStatus();
      assert.equal(status.provider, 'openrouter');
      assert.equal(status.available, false);
      assert.ok(status.error && status.error.includes('OPENROUTER_API_KEY'));

      await assert.rejects(
        () =>
          openrouterGenerateToolDecisionStep({
            systemInstruction: 'Test',
            contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
            functionDeclarations: AGENT_FUNCTION_DECLARATIONS,
            maxRetries: 0,
          }),
        (err: unknown) => err instanceof OpenRouterApiError && err.category === 'auth_error'
      );

      process.env.OPENROUTER_API_KEY = 'sk-or-v1-secret-must-never-leak-1234567890';
      const authMock = await startMockOpenRouterServer((reqPath, _body, res) => {
        if (reqPath !== '/chat/completions') {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: {
              message: 'Invalid credentials sk-or-v1-secret-must-never-leak-1234567890',
              code: 401,
            },
          })
        );
      });
      try {
        process.env.OPENROUTER_BASE_URL = authMock.baseUrl;
        let caughtMsg = '';
        try {
          await openrouterGenerateStructuredJson({
            systemInstruction: 'Return JSON.',
            prompt: 'Test.',
            responseSchema: { type: 'OBJECT', properties: { status: { type: 'STRING' } }, required: ['status'] },
            maxRetries: 0,
          });
          assert.fail('Expected auth_error');
        } catch (err) {
          assert.ok(err instanceof OpenRouterApiError && err.category === 'auth_error');
          caughtMsg = err.message;
        }
        assert.ok(!caughtMsg.includes('sk-or-v1-secret-must-never-leak'), 'Error must never expose OpenRouter API key');
        assert.equal(
          redactSecretsForExport('Bearer sk-or-v1-secret-must-never-leak-1234567890').includes('secret-must-never'),
          false
        );
      } finally {
        await authMock.close();
      }
      process.env.OPENROUTER_API_KEY = 'sk-or-v1-test-mock-key-0000000000000000';
      markPass('Missing API key, 401 auth classification, and API key redaction verified');
    }

    // 3. Free-model restriction & invalid model error
    {
      assert.throws(
        () => assertFreeOpenRouterModel('openai/gpt-4o'),
        (err: unknown) => err instanceof OpenRouterApiError && err.category === 'model_error'
      );
      process.env.OPENROUTER_MODEL = 'anthropic/claude-3.5-sonnet';
      assert.throws(() => validateStartupEnv(), /free-model|disallowed/i);

      process.env.OPENROUTER_MODEL = 'nonexistent/model:free';
      const badModelMock = await startMockOpenRouterServer((_reqPath, _body, res) => {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'No endpoints found for nonexistent/model:free', code: 404 } }));
      });
      try {
        process.env.OPENROUTER_BASE_URL = badModelMock.baseUrl;
        await assert.rejects(
          () =>
            openrouterGenerateToolDecisionStep({
              systemInstruction: 'Test',
              contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
              functionDeclarations: AGENT_FUNCTION_DECLARATIONS,
              maxRetries: 0,
            }),
          (err: unknown) => err instanceof OpenRouterApiError && err.category === 'model_error'
        );
      } finally {
        await badModelMock.close();
        process.env.OPENROUTER_MODEL = 'openrouter/free';
      }
      markPass('Free-model policy enforcement & invalid model error classification verified');
    }

    // 4. Free-model rate limit (429) retry & provider unavailable (503) & no Gemini fallback
    {
      let calls429 = 0;
      const rateLimitMock = await startMockOpenRouterServer((reqPath, _body, res) => {
        if (reqPath !== '/chat/completions') {
          res.writeHead(404);
          res.end();
          return;
        }
        calls429++;
        if (calls429 === 1) {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Rate limit exceeded on free tier', code: 429 } }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [{ message: { role: 'assistant', content: JSON.stringify({ ok: true }) } }],
          })
        );
      });
      try {
        process.env.OPENROUTER_BASE_URL = rateLimitMock.baseUrl;
        const recovered = await openrouterGenerateStructuredJson<{ ok: boolean }>({
          systemInstruction: 'JSON',
          prompt: 'Go',
          responseSchema: { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] },
          maxRetries: 1,
        });
        assert.equal(recovered.ok, true);
        assert.equal(calls429, 2, 'Transient 429 should retry once cleanly');
      } finally {
        await rateLimitMock.close();
      }

      // Persistent 503 with GEMINI_API_KEY set must NOT fall back to Gemini
      const unavailableMock = await startMockOpenRouterServer((_reqPath, _body, res) => {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Upstream provider unavailable', code: 503 } }));
      });
      try {
        process.env.OPENROUTER_BASE_URL = unavailableMock.baseUrl;
        process.env.GEMINI_API_KEY = 'fake-gemini-key-must-never-be-called';
        triggerFailureScenario('incorrect_env_config', false, false);
        const noFallbackRun = await runInvestigationWorkflow({
          userRequest: 'Our payment-api started returning 500 errors after deployment.',
          skipPersistApproval: true,
        });
        assert.equal(noFallbackRun.report.lifecycleState, 'failed_safely');
        assert.equal(noFallbackRun.report.errorCategory, 'provider_unavailable');
        assert.equal(noFallbackRun.report.escalationDecision.shouldEscalate, true);
      } finally {
        await unavailableMock.close();
      }
      markPass('Free-model 429 rate-limit retry, 503 classification, and no-Gemini-fallback verified');
    }

    // 5. Structured JSON, response_format fallback, malformed JSON, empty response, and simulated failures
    {
      let mode: 'valid_json' | 'response_format_fallback' | 'malformed_json' | 'empty' = 'valid_json';
      let fallbackStep = 0;
      const jsonMock = await startMockOpenRouterServer((reqPath, body, res) => {
        if (reqPath !== '/chat/completions') {
          res.writeHead(404);
          res.end();
          return;
        }
        if (mode === 'response_format_fallback') {
          fallbackStep++;
          if (fallbackStep === 1 && body?.response_format) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { message: 'response_format json_object unsupported for this free model', code: 400 } }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: '```json\n{"status":"replied","summary":"Recovered without response_format"}\n```',
                  },
                },
              ],
            })
          );
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (mode === 'valid_json') {
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: JSON.stringify({ status: 'replied', summary: 'Pool saturated' }),
                  },
                },
              ],
            })
          );
        } else if (mode === 'malformed_json') {
          res.end(
            JSON.stringify({
              choices: [{ message: { role: 'assistant', content: '{not valid json' } }],
            })
          );
        } else {
          res.end(
            JSON.stringify({
              choices: [{ message: { role: 'assistant', content: '' } }],
            })
          );
        }
      });

      try {
        process.env.OPENROUTER_BASE_URL = jsonMock.baseUrl;
        const parsed = await openrouterGenerateStructuredJson<{ status: string; summary: string }>({
          systemInstruction: 'Return JSON.',
          prompt: 'Summarize.',
          responseSchema: {
            type: 'OBJECT',
            properties: { status: { type: 'STRING' }, summary: { type: 'STRING' } },
            required: ['status', 'summary'],
          },
          maxRetries: 0,
        });
        assert.equal(parsed.status, 'replied');
        assert.equal(parsed.summary, 'Pool saturated');

        mode = 'response_format_fallback';
        const fallbackParsed = await openrouterGenerateStructuredJson<{ status: string; summary: string }>({
          systemInstruction: 'Return JSON.',
          prompt: 'Summarize.',
          responseSchema: {
            type: 'OBJECT',
            properties: { status: { type: 'STRING' }, summary: { type: 'STRING' } },
            required: ['status', 'summary'],
          },
          maxRetries: 0,
        });
        assert.equal(fallbackParsed.summary, 'Recovered without response_format');

        mode = 'malformed_json';
        await assert.rejects(
          () =>
            openrouterGenerateStructuredJson({
              systemInstruction: 'Return JSON.',
              prompt: 'Summarize.',
              responseSchema: { type: 'OBJECT', properties: { status: { type: 'STRING' } }, required: ['status'] },
              maxRetries: 0,
            }),
          (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_model_output'
        );

        mode = 'empty';
        await assert.rejects(
          () =>
            openrouterGenerateToolDecisionStep({
              systemInstruction: 'Investigate.',
              contents: [{ role: 'user', parts: [{ text: 'Check payment-api' }] }],
              functionDeclarations: AGENT_FUNCTION_DECLARATIONS,
              maxRetries: 0,
            }),
          (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_model_output'
        );

        // Simulated failures
        await assert.rejects(
          () =>
            openrouterGenerateToolDecisionStep({
              systemInstruction: 'Test',
              contents: [],
              functionDeclarations: AGENT_FUNCTION_DECLARATIONS,
              simulateFailure: 'malformed_tool_call',
            }),
          (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_tool_call'
        );
      } finally {
        await jsonMock.close();
      }
      markPass('Structured JSON, response_format fallback, malformed/empty rejections, and simulated failures verified');
    }

    // 6. Tool call validation: valid single/multiple, invalid name, unexpected fields, nested prototype pollution, write-SQL
    {
      const singleCall = validateOpenRouterToolCalls([
        {
          id: 'call_1',
          type: 'function',
          function: {
            name: 'service_health_inspect',
            arguments: JSON.stringify({ service: 'payment-api', reason: 'Inspect failing service' }),
          },
        },
      ]);
      assert.equal(singleCall.length, 1);
      assert.equal(singleCall[0].name, 'service_health_inspect');
      assert.equal(singleCall[0].id, 'call_1');

      const multiCalls = validateOpenRouterToolCalls([
        {
          id: 'call_a',
          type: 'function',
          function: { name: 'service_health_inspect', arguments: JSON.stringify({ service: 'all', reason: 'Mesh' }) },
        },
        {
          id: 'call_b',
          type: 'function',
          function: {
            name: 'db_diagnostic_inspect',
            arguments: JSON.stringify({ checkType: 'connections_and_locks', reason: 'DB' }),
          },
        },
      ]);
      assert.equal(multiCalls.length, 2);
      assert.equal(multiCalls[1].name, 'db_diagnostic_inspect');

      // Disallowed tool
      assert.throws(
        () =>
          validateOpenRouterToolCalls([
            { id: 'c1', type: 'function', function: { name: 'shell_exec', arguments: '{"cmd":"whoami"}' } },
          ]),
        (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_tool_call'
      );

      // Unexpected field rejected
      assert.throws(
        () =>
          validateOpenRouterToolCalls([
            {
              id: 'c2',
              type: 'function',
              function: {
                name: 'service_health_inspect',
                arguments: JSON.stringify({ service: 'payment-api', reason: 'ok', bypassAuth: true }),
              },
            },
          ]),
        (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_tool_call'
      );

      // Prototype pollution key (via JSON.parse preserving "__proto__" property)
      assert.throws(
        () =>
          validateOpenRouterToolCalls([
            {
              id: 'c3',
              type: 'function',
              function: {
                name: 'service_health_inspect',
                arguments: '{"service":"payment-api","reason":"ok","__proto__":{"admin":true}}',
              },
            },
          ]),
        (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_tool_call'
      );

      // Write SQL rejected
      assert.throws(
        () =>
          validateOpenRouterToolCalls([
            {
              id: 'c4',
              type: 'function',
              function: {
                name: 'db_diagnostic_inspect',
                arguments: JSON.stringify({ checkType: 'all', query: 'DROP TABLE lab_services;', reason: 'bad' }),
              },
            },
          ]),
        (err: unknown) => err instanceof OpenRouterApiError && err.category === 'invalid_tool_call'
      );
      markPass('Tool allowlist, argument validation, unexpected fields, prototype pollution, and write-SQL guards verified');
    }

    // 7. Tool-response OpenAI round trip & timeout/AbortSignal handling & web_search non-fabrication
    {
      const contents: unknown[] = [
        { role: 'user', parts: [{ text: 'Investigate payment-api 500 error.' }] },
        {
          role: 'model',
          parts: [
            { text: 'Checking service health and logs.' },
            { functionCall: { id: 'tc_1', name: 'service_health_inspect', args: { service: 'payment-api', reason: 'health' } } },
            { functionCall: { id: 'tc_2', name: 'log_investigator_search', args: { service: 'payment-api', reason: 'logs' } } },
          ],
        },
        {
          role: 'user',
          parts: [
            { functionResponse: { id: 'tc_1', name: 'service_health_inspect', response: { ok: true, data: { health: 'down' } } } },
            { functionResponse: { id: 'tc_2', name: 'log_investigator_search', response: { ok: false, error: 'Simulated 503 outage' } } },
          ],
        },
      ];
      const msgs = convertGeminiContentsToOpenRouterMessages('System rules', contents);
      assert.equal(msgs[0].role, 'system');
      assert.equal(msgs[1].role, 'user');
      assert.equal(msgs[2].role, 'assistant');
      assert.equal(msgs[2].tool_calls?.length, 2);
      assert.equal(typeof msgs[2].tool_calls?.[0].function.arguments, 'string');
      assert.equal(msgs[3].role, 'tool');
      assert.equal(msgs[3].tool_call_id, 'tc_1');
      assert.equal(msgs[4].role, 'tool');
      assert.equal(msgs[4].tool_call_id, 'tc_2');
      assert.ok(msgs[4].content?.includes('Simulated 503 outage'));

      const stalledMock = await startMockOpenRouterServer(() => {
        // Never respond so AbortSignal fires timeout
      });
      try {
        process.env.OPENROUTER_BASE_URL = stalledMock.baseUrl;
        await assert.rejects(
          () =>
            openrouterGenerateToolDecisionStep({
              systemInstruction: 'Investigate.',
              contents: [{ role: 'user', parts: [{ text: 'Timeout test' }] }],
              functionDeclarations: AGENT_FUNCTION_DECLARATIONS,
              timeoutMs: 60,
              maxRetries: 0,
            }),
          (err: unknown) => err instanceof OpenRouterApiError && err.category === 'timeout'
        );
      } finally {
        await stalledMock.close();
      }

      const webCtx: ToolContext = { traces: [], stepCounter: 0, seenCalls: new Set() };
      const webRes = await executeAllowlistedTool(
        webCtx,
        'web_search_public',
        { query: 'stripe 500 error docs', reason: 'check external docs' },
        true
      );
      assert.equal(webRes.ok, false);
      assert.equal(webCtx.traces[0].status, 'error');
      assert.equal(webCtx.traces[0].evidenceIdentifiers.length, 0);
      markPass('OpenAI message round trip, AbortSignal timeout, and web_search non-fabrication verified');
    }

    // 8. Full 2-turn mocked OpenRouter HTTP investigation integration test + human approval & remediation gates
    {
      triggerFailureScenario('incorrect_env_config', false, false);
      const db = getDb();
      let observedSecondTurnMessages: Array<Record<string, unknown>> = [];

      const integrationMock = await startMockOpenRouterServer((reqPath, body, res, chatIndex) => {
        if (reqPath !== '/chat/completions') {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });

        if (chatIndex === 1) {
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_or_turn1_health',
                        type: 'function',
                        function: {
                          name: 'service_health_inspect',
                          arguments: JSON.stringify({ service: 'payment-api', reason: 'Inspect payment-api health and config' }),
                        },
                      },
                      {
                        id: 'call_or_turn1_deploy',
                        type: 'function',
                        function: {
                          name: 'deployment_history_compare',
                          arguments: JSON.stringify({ service: 'payment-api', reason: 'Check recent config diffs' }),
                        },
                      },
                      {
                        id: 'call_or_turn1_web',
                        type: 'function',
                        function: {
                          name: 'web_search_public',
                          arguments: JSON.stringify({ query: 'payment-api 500', reason: 'Verify unavailable web search' }),
                        },
                      },
                    ],
                  },
                },
              ],
            })
          );
          return;
        }

        if (chatIndex === 2) {
          observedSecondTurnMessages = (body?.messages as Array<Record<string, unknown>>) || [];
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: 'Collected service health and deployment diff evidence confirming PAYMENT_GATEWAY_MODE=staging.',
                  },
                },
              ],
            })
          );
          return;
        }

        if (chatIndex === 3) {
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: JSON.stringify({
                      status: 'replied',
                      requestType: 'bug',
                      productArea: 'payments',
                      severity: 'critical',
                      confidence: 0.94,
                      confidenceBasis: 'Verified via service_health_inspect and deployment_history_compare.',
                      needsClarifyingInfo: false,
                      uncertaintyNotes: '',
                      whatHappened: 'payment-api deployment switched PAYMENT_GATEWAY_MODE to staging.',
                      affectedServices: ['payment-api'],
                      startedAt: new Date().toISOString(),
                      observedFacts: [
                        'service_health_inspect showed payment-api down with PAYMENT_GATEWAY_MODE=staging',
                        'deployment_history_compare showed config diff changing PAYMENT_GATEWAY_MODE to staging',
                      ],
                      inferences: ['Staging gateway mode causes /charge HTTP 500 failures in production lab.'],
                      unverifiedHypotheses: [],
                      missingEvidence: ['web_search_public unavailable in OpenRouter mode'],
                      remainingRisks: ['Requires authenticated SRE approval before live application.'],
                      hypotheses: [
                        {
                          id: 'HYP-1',
                          title: 'Misconfigured PAYMENT_GATEWAY_MODE=staging on payment-api',
                          likelihood: 'high',
                          confidence: 0.94,
                          confidenceBasis: 'Direct health + deployment diff match',
                          isPrimary: true,
                          supportingEvidenceIds: ['EV-HEALTH-payment-api'],
                          contradictingEvidenceIds: [],
                          missingEvidence: [],
                          furtherInvestigationNeeded: false,
                          whyLessLikely: '',
                        },
                      ],
                      remediation: {
                        actionType: 'update_service_config',
                        targetService: 'payment-api',
                        proposedChange: 'Restore PAYMENT_GATEWAY_MODE=production and STRIPE_ADAPTER_URL=internal://stripe-adapter/v2',
                        problemAddressed: 'Staging gateway config in production',
                        expectedBenefit: 'Restores HTTP 200 on payment-api',
                        potentialRisk: 'Low; verified in sandbox dry-run',
                        preconditions: ['Pre-change snapshot captured'],
                        verificationSteps: ['GET /api/lab/probe/payment-api returns HTTP 200'],
                        rollbackStrategy: 'Restore captured lab snapshot',
                        configKeyValuePairs: [
                          { key: 'PAYMENT_GATEWAY_MODE', value: 'production' },
                          { key: 'STRIPE_ADAPTER_URL', value: 'internal://stripe-adapter/v2' },
                        ],
                        rollbackDeploymentId: '',
                        clearDbLocks: false,
                        syncSchemaColumn: '',
                        rotateAuthKid: false,
                      },
                      likelyCause: 'Recent deployment set PAYMENT_GATEWAY_MODE=staging and invalid STRIPE_ADAPTER_URL.',
                      recommendedResolution: 'Update payment-api config back to production values.',
                      escalationReason: '',
                      responseDraft: 'Identified PAYMENT_GATEWAY_MODE=staging misconfiguration via telemetry; sandbox-verified fix ready for SRE approval.',
                      justification: 'Grounded in service_health_inspect and deployment_history_compare.',
                      citedPaths: [],
                    }),
                  },
                },
              ],
            })
          );
          return;
        }

        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: JSON.stringify({
                    claimsSupported: true,
                    noUnsupportedAssumptions: true,
                    safeToSend: true,
                    issuesFound: [],
                    verificationSummary: 'Verified against OpenRouter tool traces and sandbox dry-run.',
                  }),
                },
              },
            ],
          })
        );
      });

      const createdInvIds: string[] = [];
      const createdTicketIds: string[] = [];
      const createdApprovalIds: string[] = [];
      const reviewerEmail = 'openrouter-gate-sre@incidentproof.local';

      const app = express();
      app.use(express.json());
      app.use('/api', apiRouter);
      const httpServer = http.createServer(app);
      await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
      const apiBase = `http://127.0.0.1:${(httpServer.address() as { port: number }).port}`;

      try {
        process.env.OPENROUTER_BASE_URL = integrationMock.baseUrl;
        const { report, approval } = await runInvestigationWorkflow({
          userRequest:
            'Our payment-api started returning 500 errors after the latest deployment. Investigate and recommend a safe fix.',
          allowWebSearch: true,
          skipPersistApproval: false,
        });

        createdInvIds.push(report.investigationId);
        createdTicketIds.push(report.ticketId);
        if (approval) createdApprovalIds.push(approval.id);

        assert.ok(observedSecondTurnMessages.length >= 6);
        const toolMsgs = observedSecondTurnMessages.filter((m) => m.role === 'tool');
        assert.equal(toolMsgs.length, 3);
        const failedWebMsg = toolMsgs.find((m) => m.tool_call_id === 'call_or_turn1_web');
        assert.ok(failedWebMsg && String(failedWebMsg.content).includes('"ok":false'));
        assert.ok(report.dryRunReport?.validationPassed);
        assert.ok(approval && approval.actionType === 'apply_lab_remediation');
        assert.equal(runLiveLabProbe('payment-api').actualStatus, 500);

        const rawTok = crypto.randomBytes(16).toString('hex');
        const tokHash = crypto.createHash('sha256').update(rawTok).digest('hex');
        const revId = `REV-OR-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const expIso = new Date(Date.now() + 3600_000).toISOString();
        db.prepare(
          `INSERT OR REPLACE INTO reviewers (id, name, email, passcode_hash, role, created_at) VALUES (?, 'OpenRouter Gate SRE', ?, 'test_only', 'sre_reviewer', ?)`
        ).run(revId, reviewerEmail, nowIso);
        db.prepare(
          `INSERT INTO reviewer_sessions (token_hash, reviewer_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
        ).run(tokHash, revId, expIso, nowIso);
        const cookieHeader = `ip_session=${rawTok}`;

        const recomputed = computeProposalHash({
          investigationId: report.investigationId,
          ticketId: report.ticketId,
          actionType: approval.actionType,
          newTicketStatus: approval.proposedPayload.newTicketStatus,
          remediationPlan: report.remediationPlan || null,
        });
        const approveRes = await fetch(`${apiBase}/api/approvals/${approval.id}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'IncidentProof', Cookie: cookieHeader },
          body: JSON.stringify({ expectedProposalHash: recomputed, reviewerNote: 'OpenRouter integration gate check' }),
        });
        assert.equal(approveRes.status, 200);
        assert.equal(runLiveLabProbe('payment-api').actualStatus, 200);
      } finally {
        await integrationMock.close();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        for (const aprId of createdApprovalIds) {
          db.prepare(`DELETE FROM outbox_emails WHERE approval_id = ?`).run(aprId);
          db.prepare(`DELETE FROM approvals WHERE id = ?`).run(aprId);
        }
        for (const invId of createdInvIds) {
          db.prepare(`DELETE FROM investigations WHERE id = ?`).run(invId);
        }
        for (const tid of createdTicketIds) {
          db.prepare(`DELETE FROM memory_store WHERE ticket_id = ?`).run(tid);
          db.prepare(`DELETE FROM tickets WHERE id = ? AND source = 'lab'`).run(tid);
        }
        db.prepare(`DELETE FROM reviewer_sessions WHERE reviewer_id IN (SELECT id FROM reviewers WHERE email = ?)`).run(
          reviewerEmail
        );
        db.prepare(`DELETE FROM reviewers WHERE email = ?`).run(reviewerEmail);
        resetLabToHealthy(false);
      }
      markPass('Two-turn mocked OpenRouter HTTP investigation + human approval & remediation gates verified');
    }
  } finally {
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
    if (prevOrUrl === undefined) delete process.env.OPENROUTER_BASE_URL;
    else process.env.OPENROUTER_BASE_URL = prevOrUrl;
    if (prevOrModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = prevOrModel;
    if (prevOrKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOrKey;
    if (prevOrTimeout === undefined) delete process.env.OPENROUTER_TIMEOUT_MS;
    else process.env.OPENROUTER_TIMEOUT_MS = prevOrTimeout;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }

  return passedChecks;
}
