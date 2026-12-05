import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomBytes } from 'node:crypto';

let runOpenClawResearch;
let createOpenClawResearchTool;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/downbot_openclaw_test';
  process.env.ACCESS_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.REFRESH_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.GROQ_API_KEY = 'test-groq-key';

  ({ runOpenClawResearch } = await import('../src/services/research/openclaw.service.js'));
  ({ createOpenClawResearchTool } = await import('../src/services/ai/openclaw.tool.js'));
});

test('runOpenClawResearch posts to /v1/responses with openclaw/<agentId> and extracts output_text', async () => {
  let capturedUrl = null;
  let capturedInit = null;

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return new Response(
      JSON.stringify({
        id: 'resp_123',
        object: 'response',
        status: 'completed',
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: 'Verified research summary.' }],
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const result = await runOpenClawResearch({
    query: 'Compare Express 5 and Express 4 error handling',
    gatewayUrl: 'http://127.0.0.1:18789',
    gatewayToken: 'secret-gateway-token',
    agentId: 'research',
    fetchImpl: mockFetch,
  });

  assert.equal(result.ok, true);
  assert.equal(result.text, 'Verified research summary.');
  assert.equal(capturedUrl, 'http://127.0.0.1:18789/v1/responses');
  assert.equal(capturedInit.method, 'POST');
  assert.equal(capturedInit.headers.Authorization, 'Bearer secret-gateway-token');
  assert.equal(capturedInit.headers['x-openclaw-agent-id'], 'research');

  const body = JSON.parse(capturedInit.body);
  assert.equal(body.model, 'openclaw/research');
  assert.deepEqual(body.input, [
    { role: 'user', content: 'Compare Express 5 and Express 4 error handling' },
  ]);
});

test('runOpenClawResearch rejects external or non-18789 gateway URLs', async () => {
  const disallowedUrls = [
    'https://evil.example.com:18789',
    'http://127.0.0.1:5001',
    'http://169.254.169.254:18789',
    'http://localhost:8080/extra',
  ];

  for (const gatewayUrl of disallowedUrls) {
    const result = await runOpenClawResearch({
      query: 'test query',
      gatewayUrl,
      gatewayToken: 'secret-gateway-token',
      fetchImpl: async () => {
        throw new Error('fetch should not be called for invalid gateway URL');
      },
    });
    assert.equal(result.ok, false);
    assert.match(result.message, /local loopback port 18789/i);
  }
});

test('runOpenClawResearch returns safe message when configuration is missing', async () => {
  const result = await runOpenClawResearch({
    query: 'test query',
    gatewayUrl: '',
    gatewayToken: '',
  });

  assert.equal(result.ok, false);
  assert.match(result.message, /not configured/i);
});

test('runOpenClawResearch handles timeout and external abort cancellation', async () => {
  const hangingFetch = (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      });
    });

  const timeoutResult = await runOpenClawResearch({
    query: 'slow query',
    gatewayUrl: 'http://localhost:18789',
    gatewayToken: 'secret-gateway-token',
    timeoutMs: 20,
    fetchImpl: hangingFetch,
  });
  assert.equal(timeoutResult.ok, false);
  assert.match(timeoutResult.message, /timed out/i);

  const externalController = new AbortController();
  const cancelPromise = runOpenClawResearch({
    query: 'cancelled query',
    gatewayUrl: 'http://127.0.0.1:18789',
    gatewayToken: 'secret-gateway-token',
    timeoutMs: 5000,
    signal: externalController.signal,
    fetchImpl: hangingFetch,
  });
  externalController.abort();
  const cancelResult = await cancelPromise;
  assert.equal(cancelResult.ok, false);
  assert.match(cancelResult.message, /cancelled/i);
});

test('runOpenClawResearch handles HTTP and network errors without leaking gateway token', async () => {
  const httpFail = await runOpenClawResearch({
    query: 'test query',
    gatewayUrl: 'http://127.0.0.1:18789',
    gatewayToken: 'super-secret-token-value',
    fetchImpl: async () => new Response('Unauthorized', { status: 401 }),
  });
  assert.equal(httpFail.ok, false);
  assert.match(httpFail.message, /401/);
  assert.doesNotMatch(httpFail.message, /super-secret-token-value/);

  const netFail = await runOpenClawResearch({
    query: 'test query',
    gatewayUrl: 'http://127.0.0.1:18789',
    gatewayToken: 'super-secret-token-value',
    fetchImpl: async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:18789 with super-secret-token-value');
    },
  });
  assert.equal(netFail.ok, false);
  assert.match(netFail.message, /temporarily unavailable/i);
  assert.doesNotMatch(netFail.message, /super-secret-token-value/);
});

test('openClawResearch tool passes only query and prevents fabrication on failure', async () => {
  let capturedArgs = null;
  const toolInstance = createOpenClawResearchTool({
    runResearch: async (args) => {
      capturedArgs = args;
      return { ok: false, message: 'OpenClaw deep research is not configured on this server.' };
    },
  });

  assert.equal(toolInstance.name, 'openClawResearch');

  const output = await toolInstance.invoke(
    { query: 'latest Node.js LTS release' },
    { configurable: { userId: '507f1f77bcf86cd799439011' } },
  );

  assert.equal(capturedArgs.query, 'latest Node.js LTS release');
  assert.equal('userId' in capturedArgs, false);
  assert.match(output, /not configured/i);
  assert.match(output, /do not fabricate/i);
});
