import mongoose from 'mongoose';

export const DOCUMENT_STATUSES = Object.freeze(['processing', 'ready', 'failed']);

export const documentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  filename: {
    type: String,
    required: true,
    trim: true,
    maxlength: 255,
  },
  originalName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 255,
  },
  mimeType: {
    type: String,
    required: true,
    default: 'application/pdf',
  },
  size: {
    type: Number,
    required: true,
    min: 1,
  },
  pageCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  chunkCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  status: {
    type: String,
    enum: DOCUMENT_STATUSES,
    default: 'processing',
    required: true,
  },
  errorMessage: {
    type: String,
    default: null,
  },
  pineconeNamespace: {
    type: String,
    required: true,
    trim: true,
  },
}, { timestamps: true });

// Supports listing a user's knowledge documents, most recently uploaded first.
documentSchema.index({ user: 1, createdAt: -1 });

export const DocumentModel = mongoose.model('Document', documentSchema);
