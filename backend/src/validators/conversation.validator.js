import { body, param } from 'express-validator';

const normalizeOptions = { gmail_remove_dots: false, gmail_remove_subaddress: false };

/**
 * Rules for sending a message: `content` is a required non-blank string, and
 * `conversation` is an optional ObjectId of an existing conversation to continue.
 * Ownership of the conversation must still be checked by the controller.
 */
export const sendMessageValidator = [
  body('content')
    .exists()
    .withMessage('Message content is required').bail()
    .isString()
    .withMessage('Message content must be a string').bail()
    .custom((value) => value.trim().length > 0).withMessage('Message content cannot be empty'),
  body('conversation')
    .optional({ values: 'null' })
    .isMongoId().withMessage('Conversation must be a valid id'),
];

/**
 * Rules for delivering a conversation's latest research report via n8n.
 */
export const sendReportValidator = [
  param('conversationId')
    .isMongoId()
    .withMessage('Conversation must be a valid id'),
  body('recipientMode')
    .exists()
    .withMessage('Recipient mode is required').bail()
    .isString()
    .withMessage('Recipient mode must be a string').bail()
    .isIn(['registered', 'custom'])
    .withMessage('Recipient mode must be registered or custom'),
  body('customEmail')
    .if(body('recipientMode').equals('custom'))
    .exists()
    .withMessage('Custom email is required').bail()
    .isString()
    .withMessage('Enter a valid email address').bail()
    .trim()
    .isEmail()
    .withMessage('Enter a valid email address').bail()
    .normalizeEmail(normalizeOptions),
];
