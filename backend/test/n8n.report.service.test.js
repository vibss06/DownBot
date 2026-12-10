import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { before, test } from 'node:test';

let deliverResearchReport;
let AppError;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/downbot_n8n_test';
  process.env.ACCESS_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.REFRESH_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.GROQ_API_KEY = 'test-groq-key';

  ({ deliverResearchReport } = await import('../src/services/n8n/report.service.js'));
  ({ AppError } = await import('../src/utils/AppError.js'));
});

test('deliverResearchReport posts expected payload and returns documentUrl on success', async () => {
  let capturedUrl = null;
  let capturedInit = null;

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return new Response(
      JSON.stringify({
        success: true,
        documentUrl: 'https://docs.google.com/document/d/abc123/edit',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const result = await deliverResearchReport({
    topic: 'Quantum Computing Trends',
    recipientEmail: 'ada@example.com',
    userName: 'Ada Lovelace',
    researchContent: '# Summary\nDetailed findings.',
    webhookUrl: 'http://localhost:5678/webhook/research-report-delivery',
    webhookSecret: 'super-secret-token',
    timeoutMs: 5000,
    fetchImpl: mockFetch,
  });

  assert.equal(result.documentUrl, 'https://docs.google.com/document/d/abc123/edit');
  assert.equal(capturedUrl, 'http://localhost:5678/webhook/research-report-delivery');
  assert.equal(capturedInit.method, 'POST');
  assert.equal(capturedInit.headers['Content-Type'], 'application/json');
  assert.equal(capturedInit.headers.Authorization, 'Bearer super-secret-token');
  assert.deepEqual(JSON.parse(capturedInit.body), {
    topic: 'Quantum Computing Trends',
    recipientEmail: 'ada@example.com',
    userName: 'Ada Lovelace',
    researchContent: '# Summary\nDetailed findings.',
  });
});

test('deliverResearchReport omits Authorization header when webhookSecret is empty', async () => {
  let capturedHeaders = null;

  const mockFetch = async (_url, init) => {
    capturedHeaders = init.headers;
    return new Response(
      JSON.stringify({
        success: true,
        documentUrl: 'https://docs.google.com/document/d/xyz/edit',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  await deliverResearchReport({
    topic: 'Topic',
    recipientEmail: 'user@example.com',
    userName: 'User',
    researchContent: 'Content',
    webhookUrl: 'http://localhost:5678/webhook/research-report-delivery',
    webhookSecret: '',
    fetchImpl: mockFetch,
  });

  assert.equal(capturedHeaders.Authorization, undefined);
});

test('deliverResearchReport throws 503 when webhookUrl is missing', async () => {
  await assert.rejects(
    () =>
      deliverResearchReport({
        topic: 'Topic',
        recipientEmail: 'user@example.com',
        userName: 'User',
        researchContent: 'Content',
        webhookUrl: '',
      }),
    (error) => error instanceof AppError && error.statusCode === 503,
  );
});

test('deliverResearchReport does not retry and throws 502 on HTTP error', async () => {
  let callCount = 0;

  const mockFetch = async () => {
    callCount += 1;
    return new Response('Internal Server Error', { status: 500 });
  };

  await assert.rejects(
    () =>
      deliverResearchReport({
        topic: 'Topic',
        recipientEmail: 'user@example.com',
        userName: 'User',
        researchContent: 'Content',
        webhookUrl: 'http://localhost:5678/webhook/research-report-delivery',
        fetchImpl: mockFetch,
      }),
    (error) => error instanceof AppError && error.statusCode === 502,
  );

  assert.equal(callCount, 1);
});

test('deliverResearchReport throws 502 when n8n returns success: false or invalid documentUrl', async () => {
  const mockFetchFailureFlag = async () =>
    new Response(
      JSON.stringify({
        success: false,
        documentUrl: 'https://docs.google.com/document/d/abc/edit',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  await assert.rejects(
    () =>
      deliverResearchReport({
        topic: 'Topic',
        recipientEmail: 'user@example.com',
        userName: 'User',
        researchContent: 'Content',
        webhookUrl: 'http://localhost:5678/webhook/research-report-delivery',
        fetchImpl: mockFetchFailureFlag,
      }),
    (error) => error instanceof AppError && error.statusCode === 502,
  );

  const mockFetchBadUrl = async () =>
    new Response(
      JSON.stringify({
        success: true,
        documentUrl: 'not-a-valid-url',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  await assert.rejects(
    () =>
      deliverResearchReport({
        topic: 'Topic',
        recipientEmail: 'user@example.com',
        userName: 'User',
        researchContent: 'Content',
        webhookUrl: 'http://localhost:5678/webhook/research-report-delivery',
        fetchImpl: mockFetchBadUrl,
      }),
    (error) => error instanceof AppError && error.statusCode === 502,
  );
});

test('deliverResearchReport throws 504 on timeout without retrying', async () => {
  let callCount = 0;

  const mockFetchTimeout = (_url, init) => {
    callCount += 1;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  await assert.rejects(
    () =>
      deliverResearchReport({
        topic: 'Topic',
        recipientEmail: 'user@example.com',
        userName: 'User',
        researchContent: 'Content',
        webhookUrl: 'http://localhost:5678/webhook/research-report-delivery',
        timeoutMs: 25,
        fetchImpl: mockFetchTimeout,
      }),
    (error) => error instanceof AppError && error.statusCode === 504,
  );

  assert.equal(callCount, 1);
});
