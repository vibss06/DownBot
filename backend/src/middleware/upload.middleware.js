import multer from 'multer';
import { AppError } from '../utils/AppError.js';

export const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_SIZE_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = file.originalname?.toLowerCase().endsWith('.pdf');
    if (!isPdfMime || !isPdfExt) {
      return cb(new AppError(400, 'Only PDF files are allowed'));
    }
    return cb(null, true);
  },
});

const singlePdfUpload = upload.single('file');

/**
 * Parses a single multipart `file` field as an in-memory PDF buffer and
 * normalizes Multer errors into AppError instances.
 *
 * @type {import('express').RequestHandler}
 */
export function uploadPdf(req, res, next) {
  singlePdfUpload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError(413, 'PDF file size must not exceed 10 MB'));
      }
      return next(new AppError(400, error.message));
    }
    return next(error);
  });
}
