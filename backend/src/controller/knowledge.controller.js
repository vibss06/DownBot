import path from 'node:path';
import { AppError } from '../utils/AppError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createDocument,
  deleteDocumentByIdAndUser,
  findDocumentByIdAndUser,
  findDocumentsByUser,
  findReadyDocumentsByIdsAndUser,
  updateDocumentByIdAndUser,
} from '../DAO/document.dao.js';
import { extractAndChunkPdf } from '../services/rag/pdf.service.js';
import { embedDocumentTexts, embedQueryText } from '../services/rag/embedding.service.js';
import {
  deleteDocumentVectors,
  getUserNamespace,
  queryUserVectors,
  upsertDocumentChunks,
} from '../services/rag/pinecone.service.js';

function sanitizeFilename(originalName) {
  const base = path.basename(originalName || 'document.pdf');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function formatDocument(doc) {
  return {
    id: String(doc._id),
    filename: doc.filename,
    originalName: doc.originalName,
    mimeType: doc.mimeType,
    size: doc.size,
    pageCount: doc.pageCount,
    chunkCount: doc.chunkCount,
    status: doc.status,
    errorMessage: doc.errorMessage,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createKnowledgeController({
  extractPdf = extractAndChunkPdf,
  embedTexts = embedDocumentTexts,
  embedQuery = embedQueryText,
  upsertChunks = upsertDocumentChunks,
  queryVectors = queryUserVectors,
  deleteVectors = deleteDocumentVectors,
  getNamespace = getUserNamespace,
} = {}) {
  return {
    /**
     * @POST
     * @route /api/v1/knowledge/upload
     * @desc Upload a PDF, extract and chunk text, generate Cohere embeddings, and index in Pinecone.
     */
    async uploadDocument(req, res) {
      if (!req.file) {
        throw new AppError(400, 'PDF file is required');
      }

      const userId = req.user.id;
      const namespace = getNamespace(userId);
      const doc = await createDocument({
        user: userId,
        filename: sanitizeFilename(req.file.originalname),
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        status: 'processing',
        pineconeNamespace: namespace,
      });

      let upsertAttempted = false;

      try {
        const { pageCount, chunks } = await extractPdf({
          buffer: req.file.buffer,
          documentId: String(doc._id),
          userId,
          filename: doc.originalName,
        });

        const embeddings = await embedTexts(chunks.map((chunk) => chunk.content));

        upsertAttempted = true;
        await upsertChunks({
          userId,
          chunks,
          embeddings,
        });

        const updatedDoc = await updateDocumentByIdAndUser(doc._id, userId, {
          status: 'ready',
          pageCount,
          chunkCount: chunks.length,
          errorMessage: null,
        });

        return sendSuccess(res, 201, 'Document uploaded and indexed successfully', {
          document: formatDocument(updatedDoc),
        });
      } catch (error) {
        if (upsertAttempted) {
          try {
            await deleteVectors({ userId, documentId: String(doc._id) });
          } catch (cleanupError) {
            console.error('Failed to clean up Pinecone vectors after upload error:', cleanupError.message);
          }
        }
        await updateDocumentByIdAndUser(doc._id, userId, {
          status: 'failed',
          errorMessage: error.message || 'Failed to process PDF',
        });
        throw error;
      }
    },

    /**
     * @GET
     * @route /api/v1/knowledge
     * @desc List all knowledge documents uploaded by the authenticated user.
     */
    async getDocuments(req, res) {
      const documents = await findDocumentsByUser(req.user.id);
      return sendSuccess(res, 200, 'Documents fetched successfully', {
        documents: documents.map(formatDocument),
      });
    },

    /**
     * @POST
     * @route /api/v1/knowledge/search
     * @desc Semantic search across the authenticated user's indexed documents.
     */
    async searchDocuments(req, res) {
      const { query, topK = 5, documentIds = [] } = req.body;
      const userId = req.user.id;

      let scopedIds = [];
      if (documentIds.length > 0) {
        const ownedDocs = await findReadyDocumentsByIdsAndUser(documentIds, userId);
        scopedIds = ownedDocs.map((doc) => String(doc._id));
        if (scopedIds.length === 0) {
          return sendSuccess(res, 200, 'Knowledge base searched successfully', { matches: [] });
        }
      }

      const queryVector = await embedQuery(query);
      const matches = await queryVectors({
        userId,
        queryVector,
        topK: Number(topK),
        documentIds: scopedIds,
      });

      return sendSuccess(res, 200, 'Knowledge base searched successfully', { matches });
    },

    /**
     * @DELETE
     * @route /api/v1/knowledge/:documentId
     * @desc Delete a document and its associated Pinecone vectors.
     */
    async deleteDocument(req, res) {
      const { documentId } = req.params;
      const userId = req.user.id;

      const doc = await findDocumentByIdAndUser(documentId, userId);
      if (!doc) {
        throw new AppError(404, 'Document not found');
      }

      if (doc.chunkCount > 0 || doc.status === 'ready') {
        await deleteVectors({ userId, documentId: String(doc._id) });
      }

      await deleteDocumentByIdAndUser(doc._id, userId);

      return sendSuccess(res, 200, 'Document deleted successfully', {
        documentId: String(doc._id),
      });
    },
  };
}

const defaultController = createKnowledgeController();

export const uploadDocument = defaultController.uploadDocument;
export const getDocuments = defaultController.getDocuments;
export const searchDocuments = defaultController.searchDocuments;
export const deleteDocument = defaultController.deleteDocument;
