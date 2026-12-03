import { DocumentModel } from '../models/document.model.js';

/**
 * @param {object} input Document metadata to persist.
 * @returns {Promise<import('mongoose').Document>} Persisted document record.
 */
export async function createDocument(input) {
  return DocumentModel.create(input);
}

/**
 * @param {string | import('mongoose').Types.ObjectId} userId Owner identifier.
 * @returns {Promise<import('mongoose').Document[]>} Documents owned by the user, newest first.
 */
export async function findDocumentsByUser(userId) {
  return DocumentModel.find({ user: userId }).sort({ createdAt: -1 });
}

/**
 * @param {string | import('mongoose').Types.ObjectId} id Document identifier.
 * @param {string | import('mongoose').Types.ObjectId} userId Owner identifier.
 * @returns {Promise<import('mongoose').Document | null>} Owned document or null.
 */
export async function findDocumentByIdAndUser(id, userId) {
  return DocumentModel.findOne({ _id: id, user: userId });
}

/**
 * @param {Array<string | import('mongoose').Types.ObjectId>} ids Document identifiers.
 * @param {string | import('mongoose').Types.ObjectId} userId Owner identifier.
 * @returns {Promise<import('mongoose').Document[]>} Ready documents owned by the user.
 */
export async function findReadyDocumentsByIdsAndUser(ids, userId) {
  return DocumentModel.find({
    _id: { $in: ids },
    user: userId,
    status: 'ready',
  });
}

/**
 * @param {string | import('mongoose').Types.ObjectId} id Document identifier.
 * @param {string | import('mongoose').Types.ObjectId} userId Owner identifier.
 * @param {object} update Fields to update.
 * @returns {Promise<import('mongoose').Document | null>} Updated document or null.
 */
export async function updateDocumentByIdAndUser(id, userId, update) {
  return DocumentModel.findOneAndUpdate(
    { _id: id, user: userId },
    update,
    { new: true, runValidators: true },
  );
}

/**
 * @param {string | import('mongoose').Types.ObjectId} id Document identifier.
 * @param {string | import('mongoose').Types.ObjectId} userId Owner identifier.
 * @returns {Promise<import('mongoose').Document | null>} Deleted document or null.
 */
export async function deleteDocumentByIdAndUser(id, userId) {
  return DocumentModel.findOneAndDelete({ _id: id, user: userId });
}
