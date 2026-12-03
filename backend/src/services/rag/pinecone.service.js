import { Pinecone } from '@pinecone-database/pinecone';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

const PINECONE_UPSERT_BATCH_SIZE = 100;

let pineconeClient = null;
let indexCapabilitiesPromise = null;

function getPineconeClient() {
  if (!env.PINECONE_API_KEY?.trim() || !env.PINECONE_INDEX?.trim()) {
    throw new AppError(500, 'Pinecone configuration is missing (PINECONE_API_KEY or PINECONE_INDEX)');
  }

  if (!pineconeClient) {
    pineconeClient = new Pinecone({ apiKey: env.PINECONE_API_KEY });
  }

  return pineconeClient;
}

async function getIndexCapabilities() {
  if (!indexCapabilitiesPromise) {
    indexCapabilitiesPromise = (async () => {
      const pc = getPineconeClient();
      const desc = await pc.describeIndex(env.PINECONE_INDEX);
      const fields = desc?.schema?.fields;
      if (!fields) {
        return { isDocumentIndex: false, vectorField: null, textField: null };
      }

      const entries = Object.entries(fields);
      const vectorEntry = entries.find(([, def]) => def?.type === 'dense_vector');
      const textEntry = entries.find(([, def]) => def?.type === 'string');

      return {
        isDocumentIndex: true,
        vectorField: vectorEntry?.[0] ?? 'embedding',
        textField: textEntry?.[0] ?? null,
      };
    })().catch((error) => {
      indexCapabilitiesPromise = null;
      throw error;
    });
  }
  return indexCapabilitiesPromise;
}

function getPineconeIndex(namespace) {
  const pc = getPineconeClient();
  return namespace
    ? pc.index({ name: env.PINECONE_INDEX, namespace })
    : pc.index({ name: env.PINECONE_INDEX });
}

/**
 * Computes the isolated Pinecone namespace for an authenticated user.
 *
 * @param {string} userId Authenticated user ID.
 * @returns {string} Pinecone namespace string.
 */
export function getUserNamespace(userId) {
  return `user_${String(userId)}`;
}

/**
 * Upserts chunk vectors into the user's Pinecone namespace in batches.
 *
 * @param {{
 *   userId: string,
 *   chunks: Array<{ id: string, metadata: object }>,
 *   embeddings: number[][],
 * }} input
 * @returns {Promise<void>}
 */
export async function upsertDocumentChunks({ userId, chunks, embeddings }) {
  if (chunks.length !== embeddings.length) {
    throw new AppError(500, 'Chunk count does not match generated embedding count');
  }
  if (chunks.length === 0) return;

  const namespace = getUserNamespace(userId);
  const { isDocumentIndex, vectorField, textField } = await getIndexCapabilities();

  if (isDocumentIndex) {
    const index = getPineconeIndex(namespace);
    const docs = chunks.map((chunk, idx) => {
      const record = {
        _id: chunk.id,
        [vectorField]: embeddings[idx],
        ...chunk.metadata,
      };
      if (textField && !(textField in record)) {
        record[textField] = chunk.metadata?.content ?? '';
      }
      return record;
    });

    for (let i = 0; i < docs.length; i += PINECONE_UPSERT_BATCH_SIZE) {
      const batch = docs.slice(i, i + PINECONE_UPSERT_BATCH_SIZE);
      await index.documents.upsert({ documents: batch });
    }
    return;
  }

  const index = getPineconeIndex();
  const records = chunks.map((chunk, idx) => ({
    id: chunk.id,
    values: embeddings[idx],
    metadata: chunk.metadata,
  }));

  for (let i = 0; i < records.length; i += PINECONE_UPSERT_BATCH_SIZE) {
    const batch = records.slice(i, i + PINECONE_UPSERT_BATCH_SIZE);
    await index.upsert({ records: batch, namespace });
  }
}

/**
 * Queries the user's Pinecone namespace for semantically similar chunks.
 *
 * @param {{
 *   userId: string,
 *   queryVector: number[],
 *   topK?: number,
 *   documentIds?: string[],
 * }} input
 * @returns {Promise<Array<{ id: string, score: number, metadata: object }>>}
 */
export async function queryUserVectors({ userId, queryVector, topK = 5, documentIds = [] }) {
  const namespace = getUserNamespace(userId);
  const { isDocumentIndex, vectorField, textField } = await getIndexCapabilities();
  const filter = Array.isArray(documentIds) && documentIds.length > 0
    ? { documentId: { $in: documentIds.map(String) } }
    : undefined;

  if (isDocumentIndex) {
    const index = getPineconeIndex(namespace);
    const includeFields = ['userId', 'documentId', 'filename', 'pageNumber', 'chunkIndex', 'content'];
    if (textField && !includeFields.includes(textField)) {
      includeFields.push(textField);
    }

    const result = await index.documents.search({
      scoreBy: [{ type: 'dense_vector', field: vectorField, values: queryVector }],
      topK,
      includeFields,
      ...(filter ? { filter } : {}),
    });

    return (result.matches ?? []).map((match) => {
      const { _id, _score, ...fields } = match;
      return {
        id: _id,
        score: _score ?? 0,
        metadata: {
          ...fields,
          content: fields.content ?? (textField ? fields[textField] : '') ?? '',
        },
      };
    });
  }

  const index = getPineconeIndex();
  const queryOptions = {
    vector: queryVector,
    topK,
    includeMetadata: true,
    namespace,
    ...(filter ? { filter } : {}),
  };

  const result = await index.query(queryOptions);

  return (result.matches ?? []).map((match) => ({
    id: match.id,
    score: match.score ?? 0,
    metadata: match.metadata ?? {},
  }));
}

/**
 * Deletes all vectors belonging to a specific document inside the user's namespace.
 *
 * @param {{ userId: string, documentId: string }} input
 * @returns {Promise<void>}
 */
export async function deleteDocumentVectors({ userId, documentId }) {
  const namespace = getUserNamespace(userId);
  const { isDocumentIndex } = await getIndexCapabilities();
  const filter = { documentId: { $eq: String(documentId) } };

  if (isDocumentIndex) {
    const index = getPineconeIndex(namespace);
    await index.documents.delete({ filter });
    return;
  }

  const index = getPineconeIndex();
  await index.deleteMany({
    filter,
    namespace,
  });
}
