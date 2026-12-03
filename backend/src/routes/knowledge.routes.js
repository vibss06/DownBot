import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import { uploadPdf } from '../middleware/upload.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  documentIdParamValidator,
  searchKnowledgeValidator,
} from '../validators/knowledge.validator.js';
import {
  deleteDocument,
  getDocuments,
  searchDocuments,
  uploadDocument,
} from '../controller/knowledge.controller.js';

const router = Router();

/**
 * @POST
 * @route /api/v1/knowledge/upload
 * @desc Upload and index a PDF document
 */
router.post('/upload', requireAuth, uploadPdf, asyncHandler(uploadDocument));

/**
 * @GET
 * @route /api/v1/knowledge
 * @desc Get all documents owned by the authenticated user
 */
router.get('/', requireAuth, asyncHandler(getDocuments));

/**
 * @POST
 * @route /api/v1/knowledge/search
 * @desc Search the authenticated user's indexed PDF chunks
 */
router.post('/search', requireAuth, searchKnowledgeValidator, validate, asyncHandler(searchDocuments));

/**
 * @DELETE
 * @route /api/v1/knowledge/:documentId
 * @desc Delete a document and its Pinecone vectors
 */
router.delete('/:documentId', requireAuth, documentIdParamValidator, validate, asyncHandler(deleteDocument));

export default router;
