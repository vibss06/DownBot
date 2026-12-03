import { body, param } from 'express-validator';

export const documentIdParamValidator = [
  param('documentId')
    .isMongoId()
    .withMessage('Document must be a valid id'),
];

export const searchKnowledgeValidator = [
  body('query')
    .exists()
    .withMessage('Search query is required')
    .bail()
    .isString()
    .withMessage('Search query must be a string')
    .bail()
    .custom((value) => value.trim().length > 0)
    .withMessage('Search query cannot be empty'),
  body('topK')
    .optional()
    .isInt({ min: 1, max: 20 })
    .withMessage('topK must be an integer between 1 and 20'),
  body('documentIds')
    .optional()
    .isArray()
    .withMessage('documentIds must be an array'),
  body('documentIds.*')
    .optional()
    .isMongoId()
    .withMessage('Each documentId must be a valid id'),
];
