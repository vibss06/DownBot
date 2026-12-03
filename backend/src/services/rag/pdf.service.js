import {
  FormatError,
  InvalidPDFException,
  PDFParse,
  PasswordException,
} from 'pdf-parse';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { AppError } from '../../utils/AppError.js';

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_CHUNK_OVERLAP = 200;

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: DEFAULT_CHUNK_SIZE,
  chunkOverlap: DEFAULT_CHUNK_OVERLAP,
});

/**
 * Extracts text per page from a PDF buffer and splits it into chunks
 * with source metadata for vector indexing.
 *
 * @param {{
 *   buffer: Buffer,
 *   documentId: string,
 *   userId: string,
 *   filename: string,
 * }} input
 * @returns {Promise<{
 *   pageCount: number,
 *   chunks: Array<{
 *     id: string,
 *     content: string,
 *     metadata: {
 *       userId: string,
 *       documentId: string,
 *       filename: string,
 *       pageNumber: number,
 *       chunkIndex: number,
 *       content: string,
 *     }
 *   }>
 * }>}
 */
export async function extractAndChunkPdf({ buffer, documentId, userId, filename }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'Uploaded PDF file is empty');
  }

  const parser = new PDFParse({ data: buffer });
  let textResult;

  try {
    textResult = await parser.getText();
  } catch (error) {
    if (error instanceof PasswordException) {
      throw new AppError(422, 'Encrypted or password-protected PDFs are not supported');
    }
    if (error instanceof InvalidPDFException || error instanceof FormatError) {
      throw new AppError(400, 'Invalid or corrupted PDF file');
    }
    throw error;
  } finally {
    await parser.destroy();
  }

  if (!textResult?.text?.trim()) {
    throw new AppError(422, 'No extractable text found in PDF');
  }

  const chunks = [];
  let chunkIndex = 0;

  for (const page of textResult.pages) {
    const pageText = page.text?.trim();
    if (!pageText) continue;

    const pageChunks = await splitter.splitText(pageText);
    for (const rawChunk of pageChunks) {
      const content = rawChunk.trim();
      if (!content) continue;

      chunks.push({
        id: `${documentId}_chunk_${chunkIndex}`,
        content,
        metadata: {
          userId: String(userId),
          documentId: String(documentId),
          filename,
          pageNumber: page.num,
          chunkIndex,
          content,
        },
      });
      chunkIndex += 1;
    }
  }

  if (chunks.length === 0) {
    throw new AppError(422, 'No extractable text found in PDF');
  }

  return {
    pageCount: textResult.total || textResult.pages.length,
    chunks,
  };
}
