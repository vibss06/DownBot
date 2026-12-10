import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { sendMessageValidator, sendReportValidator } from '../validators/conversation.validator.js';
import {
  handleMessage,
  getAllConversations,
  getMessagesByConversation,
  handleSendReport,
} from '../controller/conversation.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// Define your conversation routes here

/**
 * @POST 
 * @route /api/v1/conversation
 * @desc handle the user message
 * req.body should contain the user message and conversation ID (conversationId is optional)
 */
router.post("/", requireAuth, sendMessageValidator, validate, handleMessage)


/**
 * @GET
 * @route /api/v1/conversation/
 * @desc get all the conversation of the user
 */
router.get("/", requireAuth, getAllConversations);

/**
 * @GET
 * @route /api/v1/conversation/messages/:conversationId
 * @desc get all messages of a specific conversation
 */
router.get("/messages/:conversationId", requireAuth, getMessagesByConversation);

/**
 * @POST
 * @route /api/v1/conversation/:conversationId/report
 * @desc deliver the latest completed research report via n8n
 */
router.post(
  "/:conversationId/report",
  requireAuth,
  sendReportValidator,
  validate,
  asyncHandler(handleSendReport),
);

export default router;