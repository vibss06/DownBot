import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';

let database;
let disconnectDB;
let documentDao;
let createSearchKnowledgeBaseTool;

before(async () => {
  database = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = database.getUri('downbot_knowledge_test');
  process.env.ACCESS_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.REFRESH_TOKEN_SECRET = randomBytes(48).toString('hex');
  process.env.GROQ_API_KEY = 'test-groq-key';

  const db = await import('../src/config/db.js');
  disconnectDB = db.disconnectDB;
  await db.connectDB();

  documentDao = await import('../src/DAO/document.dao.js');
  ({ createSearchKnowledgeBaseTool } = await import('../src/services/ai/knowledge.tool.js'));
});

after(async () => {
  if (disconnectDB) await disconnectDB();
  if (database) await database.stop();
});

test('searchKnowledgeBase returns formatted chunks with filename, page, and score', async () => {
  let capturedQueryArgs = null;

  const toolInstance = createSearchKnowledgeBaseTool({
    findReadyDocuments: async () => [],
    embedQuery: async (query) => {
      assert.equal(query, 'refund policy');
      return [0.1, 0.2, 0.3];
    },
    queryVectors: async (args) => {
      capturedQueryArgs = args;
      return [
        {
          id: 'doc1_chunk_0',
          score: 0.9123,
          metadata: {
            filename: 'handbook.pdf',
            pageNumber: 4,
            content: 'Refunds are processed within 14 business days.',
          },
        },
      ];
    },
  });

  const output = await toolInstance.invoke(
    { query: 'refund policy' },
    { configurable: { userId: '507f1f77bcf86cd799439011' } },
  );

  assert.equal(capturedQueryArgs.userId, '507f1f77bcf86cd799439011');
  assert.deepEqual(capturedQueryArgs.documentIds, []);
  assert.match(output, /handbook\.pdf/);
  assert.match(output, /Page: 4/);
  assert.match(output, /0\.912/);
  assert.match(output, /Refunds are processed within 14 business days\./);
});

test('searchKnowledgeBase handles empty retrieval results gracefully', async () => {
  const toolInstance = createSearchKnowledgeBaseTool({
    embedQuery: async () => [0.1, 0.2],
    queryVectors: async () => [],
  });

  const output = await toolInstance.invoke(
    { query: 'nonexistent topic' },
    { configurable: { userId: '507f1f77bcf86cd799439011' } },
  );

  assert.match(output, /No relevant passages were found/);
});

test('searchKnowledgeBase requires authenticated userId in configurable', async () => {
  const toolInstance = createSearchKnowledgeBaseTool({
    embedQuery: async () => {
      throw new Error('Should not be called');
    },
    queryVectors: async () => [],
  });

  const output = await toolInstance.invoke({ query: 'anything' }, { configurable: {} });
  assert.match(output, /authenticated user context is missing/i);
});

test('searchKnowledgeBase blocks invalid or unauthorized documentIds', async () => {
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();

  const docB = await documentDao.createDocument({
    user: userB,
    filename: 'secret.pdf',
    originalName: 'secret.pdf',
    mimeType: 'application/pdf',
    size: 1024,
    status: 'ready',
    chunkCount: 2,
    pineconeNamespace: `user_${userB}`,
  });

  const toolInstance = createSearchKnowledgeBaseTool({
    findReadyDocuments: documentDao.findReadyDocumentsByIdsAndUser,
    embedQuery: async () => {
      throw new Error('Should not embed when user does not own requested documentIds');
    },
    queryVectors: async () => [],
  });

  const unauthorizedOutput = await toolInstance.invoke(
    { query: 'secrets', documentIds: [String(docB._id)] },
    { configurable: { userId: String(userA) } },
  );
  assert.match(unauthorizedOutput, /No accessible ready documents matched/);

  const invalidIdOutput = await toolInstance.invoke(
    { query: 'secrets', documentIds: ['not-a-mongo-id'] },
    { configurable: { userId: String(userA) } },
  );
  assert.match(invalidIdOutput, /No valid document IDs/);
});

test('searchKnowledgeBase filters by owned ready documentIds', async () => {
  const userA = new mongoose.Types.ObjectId();
  const docA = await documentDao.createDocument({
    user: userA,
    filename: 'guide.pdf',
    originalName: 'guide.pdf',
    mimeType: 'application/pdf',
    size: 2048,
    status: 'ready',
    chunkCount: 3,
    pineconeNamespace: `user_${userA}`,
  });

  let capturedDocIds = null;
  const toolInstance = createSearchKnowledgeBaseTool({
    findReadyDocuments: documentDao.findReadyDocumentsByIdsAndUser,
    embedQuery: async () => [0.5, 0.6],
    queryVectors: async ({ documentIds }) => {
      capturedDocIds = documentIds;
      return [
        {
          id: `${docA._id}_chunk_0`,
          score: 0.88,
          metadata: { filename: 'guide.pdf', pageNumber: 1, content: 'Guide content.' },
        },
      ];
    },
  });

  const output = await toolInstance.invoke(
    { query: 'guide', documentIds: [String(docA._id)] },
    { configurable: { userId: String(userA) } },
  );

  assert.deepEqual(capturedDocIds, [String(docA._id)]);
  assert.match(output, /guide\.pdf/);
  assert.match(output, /Guide content\./);
});

test('searchKnowledgeBase catches embedding or Pinecone errors without leaking secrets', async () => {
  const toolInstance = createSearchKnowledgeBaseTool({
    embedQuery: async () => {
      throw new Error('Cohere API failed with key secret_cohere_123');
    },
    queryVectors: async () => [],
  });

  const output = await toolInstance.invoke(
    { query: 'anything' },
    { configurable: { userId: '507f1f77bcf86cd799439011' } },
  );

  assert.match(output, /temporarily unavailable/i);
  assert.doesNotMatch(output, /secret_cohere_123/);
});
