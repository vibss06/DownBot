import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { AIMessageChunk } from 'langchain';

let database;
let disconnectDB;
let documentDao;
let conversationDao;
let messageDao;
let extractAndChunkPdf;
let createKnowledgeController;
let createSearchKnowledgeBaseTool;
let memoryTools;

/**
 * Builds a minimal valid single-page PDF buffer containing `text`.
 */
function buildMinimalPdfBuffer(text) {
  const streamContent = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];

  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'utf8');
}

function createMockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function extractTextFromChunk(chunk) {
  if (!(chunk instanceof AIMessageChunk)) return '';
  if (typeof chunk.content === 'string') return chunk.content;
  if (Array.isArray(chunk.content)) {
    return chunk.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && part.type === 'text' && typeof part.text === 'string') return part.text;
        if (part && !part.type && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('');
  }
  return '';
}

before(async () => {
  database = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = database.getUri('downbot_knowledge_integration_test');
  process.env.ACCESS_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.REFRESH_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.GROQ_API_KEY = 'test-groq-key';

  const db = await import('../src/config/db.js');
  disconnectDB = db.disconnectDB;
  await db.connectDB();

  documentDao = await import('../src/DAO/document.dao.js');
  conversationDao = await import('../src/DAO/conversation.dao.js');
  messageDao = await import('../src/DAO/message.dao.js');
  ({ extractAndChunkPdf } = await import('../src/services/rag/pdf.service.js'));
  ({ createKnowledgeController } = await import('../src/controller/knowledge.controller.js'));
  ({ createSearchKnowledgeBaseTool } = await import('../src/services/ai/knowledge.tool.js'));
  memoryTools = await import('../src/services/ai/memory.tool.js');
});

after(async () => {
  if (disconnectDB) await disconnectDB();
  if (database) await database.stop();
});

test('1. PDF extraction extracts text and builds chunk metadata', async () => {
  const userId = new mongoose.Types.ObjectId().toString();
  const documentId = new mongoose.Types.ObjectId().toString();
  const buffer = buildMinimalPdfBuffer('Downbot Knowledge Hub integration test content');

  const result = await extractAndChunkPdf({
    buffer,
    documentId,
    userId,
    filename: 'sample.pdf',
  });

  assert.equal(result.pageCount, 1);
  assert.ok(result.chunks.length >= 1);
  assert.equal(result.chunks[0].id, `${documentId}_chunk_0`);
  assert.equal(result.chunks[0].metadata.userId, userId);
  assert.equal(result.chunks[0].metadata.documentId, documentId);
  assert.equal(result.chunks[0].metadata.filename, 'sample.pdf');
  assert.equal(result.chunks[0].metadata.pageNumber, 1);
  assert.match(result.chunks[0].content, /Downbot Knowledge Hub/);

  await assert.rejects(
    () => extractAndChunkPdf({ buffer: Buffer.from('not a pdf'), documentId, userId, filename: 'bad.pdf' }),
    (err) => err.statusCode === 400,
  );
});

test('2. Knowledge upload succeeds and persists ready document metadata', async () => {
  const userId = new mongoose.Types.ObjectId().toString();
  let upsertedNamespace = null;

  const controller = createKnowledgeController({
    extractPdf: async () => ({
      pageCount: 2,
      chunks: [
        {
          id: 'c0',
          content: 'Chunk zero',
          metadata: { userId, documentId: 'doc', filename: 'notes.pdf', pageNumber: 1, chunkIndex: 0, content: 'Chunk zero' },
        },
      ],
    }),
    embedTexts: async (texts) => texts.map(() => [0.1, 0.2, 0.3]),
    upsertChunks: async ({ userId: uid }) => {
      upsertedNamespace = `user_${uid}`;
    },
  });

  const req = {
    user: { id: userId },
    file: {
      originalname: 'notes.pdf',
      mimetype: 'application/pdf',
      size: 512,
      buffer: Buffer.from('mock-pdf'),
    },
  };
  const res = createMockRes();

  await controller.uploadDocument(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.document.status, 'ready');
  assert.equal(res.body.data.document.pageCount, 2);
  assert.equal(res.body.data.document.chunkCount, 1);
  assert.equal(upsertedNamespace, `user_${userId}`);
});

test('3. Partial Pinecone upsert failure triggers scoped cleanup without hiding original error', async () => {
  const userId = new mongoose.Types.ObjectId().toString();
  let cleanupArgs = null;

  const controller = createKnowledgeController({
    extractPdf: async () => ({
      pageCount: 1,
      chunks: [{ id: 'c0', content: 'Text', metadata: {} }],
    }),
    embedTexts: async () => [[0.1, 0.2]],
    upsertChunks: async () => {
      throw new Error('Pinecone batch 2 failed');
    },
    deleteVectors: async (args) => {
      cleanupArgs = args;
      throw new Error('Cleanup also failed');
    },
  });

  const req = {
    user: { id: userId },
    file: {
      originalname: 'broken.pdf',
      mimetype: 'application/pdf',
      size: 256,
      buffer: Buffer.from('mock-pdf'),
    },
  };
  const res = createMockRes();

  await assert.rejects(
    () => controller.uploadDocument(req, res),
    (err) => err.message === 'Pinecone batch 2 failed',
  );

  assert.equal(cleanupArgs.userId, userId);
  assert.ok(cleanupArgs.documentId);

  const docs = await documentDao.findDocumentsByUser(userId);
  assert.equal(docs.length, 1);
  assert.equal(docs[0].status, 'failed');
  assert.equal(docs[0].errorMessage, 'Pinecone batch 2 failed');
});

test('4 & 5. Knowledge search isolates users and handles DB lookup errors inside try/catch', async () => {
  const userA = new mongoose.Types.ObjectId().toString();
  const userB = new mongoose.Types.ObjectId().toString();

  const docB = await documentDao.createDocument({
    user: userB,
    filename: 'b.pdf',
    originalName: 'b.pdf',
    mimeType: 'application/pdf',
    size: 100,
    status: 'ready',
    chunkCount: 1,
    pineconeNamespace: `user_${userB}`,
  });

  const controller = createKnowledgeController({
    embedQuery: async () => [0.1],
    queryVectors: async () => [],
  });

  const res = createMockRes();
  await controller.searchDocuments(
    { user: { id: userA }, body: { query: 'test', documentIds: [String(docB._id)] } },
    res,
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data.matches, []);

  const failingTool = createSearchKnowledgeBaseTool({
    findReadyDocuments: async () => {
      throw new Error('Mongo connection reset');
    },
  });

  const toolOutput = await failingTool.invoke(
    { query: 'test', documentIds: [String(docB._id)] },
    { configurable: { userId: userA } },
  );
  assert.match(toolOutput, /temporarily unavailable/i);
  assert.doesNotMatch(toolOutput, /Mongo connection reset/);
});

test('6. Streaming chunk extraction preserves text with tool_call_chunks and skips tool_use payloads', () => {
  const chunkWithTextAndToolCall = new AIMessageChunk({
    content: 'Let me check your PDF. ',
    tool_call_chunks: [{ name: 'searchKnowledgeBase', args: '{"query":', id: 'call_1', index: 0 }],
  });
  const toolUseOnlyChunk = new AIMessageChunk({
    content: [{ type: 'tool_use', id: 'call_1', name: 'searchKnowledgeBase', input: {} }],
    tool_call_chunks: [{ name: 'searchKnowledgeBase', args: '{"query":"test"}', id: 'call_1', index: 0 }],
  });
  const finalDeltaChunk = new AIMessageChunk({
    content: [{ type: 'text', text: 'Here is what I found.' }],
  });

  const chunks = [chunkWithTextAndToolCall, toolUseOnlyChunk, finalDeltaChunk];
  let fullText = '';
  const emitted = [];

  for (const chunk of chunks) {
    const text = extractTextFromChunk(chunk);
    if (!text) continue;
    fullText += text;
    emitted.push(text);
  }

  assert.deepEqual(emitted, ['Let me check your PDF. ', 'Here is what I found.']);
  assert.equal(fullText, 'Let me check your PDF. Here is what I found.');
});

test('7 & 8. Final assistant message persists and existing memory tools remain compatible', async () => {
  const userId = new mongoose.Types.ObjectId();
  const conversation = await conversationDao.createConversation({
    user: userId,
    title: 'RAG Test Chat',
  });

  await messageDao.createMessage({
    role: 'user',
    content: 'What does notes.pdf say?',
    conversation: conversation._id,
  });

  await messageDao.createMessage({
    role: 'assistant',
    content: 'According to notes.pdf (Page 1), Downbot indexes PDFs privately.',
    conversation: conversation._id,
  });

  const history = await messageDao.findMessagesByConversation(conversation._id);
  assert.equal(history.length, 2);
  assert.equal(history[1].role, 'assistant');
  assert.match(history[1].content, /notes\.pdf/);

  const saved = await memoryTools.setUserContext.invoke(
    { context: 'Prefers concise answers' },
    { configurable: { userId: String(userId) } },
  );
  assert.equal(saved, 'Prefers concise answers');

  const loaded = await memoryTools.getUserContext.invoke(
    {},
    { configurable: { userId: String(userId) } },
  );
  assert.equal(loaded, 'Prefers concise answers');
});
