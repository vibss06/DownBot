import { CohereEmbeddings } from '@langchain/cohere';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

const COHERE_BATCH_SIZE = 96;

let documentEmbeddingsClient = null;
let queryEmbeddingsClient = null;

function createEmbeddingsClient(inputType) {
  if (!env.COHERE_API_KEY?.trim()) {
    throw new AppError(500, 'COHERE_API_KEY is not configured');
  }

  return new CohereEmbeddings({
    apiKey: env.COHERE_API_KEY,
    model: env.COHERE_EMBED_MODEL,
    batchSize: COHERE_BATCH_SIZE,
    inputType,
  });
}

function getDocumentEmbeddingsClient() {
  if (!documentEmbeddingsClient) {
    documentEmbeddingsClient = createEmbeddingsClient('search_document');
  }
  return documentEmbeddingsClient;
}

function getQueryEmbeddingsClient() {
  if (!queryEmbeddingsClient) {
    queryEmbeddingsClient = createEmbeddingsClient('search_query');
  }
  return queryEmbeddingsClient;
}

/**
 * Generates Cohere document embeddings in batches of up to 96 texts.
 *
 * @param {string[]} texts Chunk texts to embed.
 * @returns {Promise<number[][]>} Embedding vectors aligned with `texts`.
 */
export async function embedDocumentTexts(texts) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  const client = getDocumentEmbeddingsClient();
  const vectors = [];

  for (let i = 0; i < texts.length; i += COHERE_BATCH_SIZE) {
    const batch = texts.slice(i, i + COHERE_BATCH_SIZE);
    const batchVectors = await client.embedDocuments(batch);
    vectors.push(...batchVectors);
  }

  return vectors;
}

/**
 * Generates a Cohere query embedding for semantic retrieval.
 *
 * @param {string} query Search query text.
 * @returns {Promise<number[]>} Query embedding vector.
 */
export async function embedQueryText(query) {
  if (!query?.trim()) {
    throw new AppError(400, 'Search query cannot be empty');
  }

  const client = getQueryEmbeddingsClient();
  return client.embedQuery(query);
}
