import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';

function normalizeExtractedText(rawText) {
  return String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts normalized plain text and metadata from an uploaded PDF buffer.
 * @param {Buffer} buffer
 * @returns {Promise<{ text: string, pageCount: number, wordCount: number }>}
 */
export async function extractTextFromPdf(buffer) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded PDF file is empty.');
  }

  const parser = new PDFParse({ data: buffer });

  try {
    const textResult = await parser.getText();
    const normalizedText = normalizeExtractedText(textResult?.text || '');

    if (!normalizedText || normalizedText.length < 30) {
      const err = new Error(
        'Could not extract readable text from this PDF. It may be a scanned image-only PDF or encrypted document.'
      );
      err.statusCode = 422;
      throw err;
    }

    const words = normalizedText.split(/\s+/).filter(Boolean);

    return {
      text: normalizedText,
      pageCount: textResult?.total || textResult?.pages?.length || 1,
      wordCount: words.length,
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

/**
 * Extracts normalized plain text from an uploaded DOCX buffer.
 * @param {Buffer} buffer
 * @returns {Promise<{ text: string, pageCount: number, wordCount: number }>}
 */
export async function extractTextFromDocx(buffer) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded DOCX file is empty.');
  }

  const result = await mammoth.extractRawText({ buffer });
  const normalizedText = normalizeExtractedText(result?.value || '');

  if (!normalizedText || normalizedText.length < 30) {
    const err = new Error('Could not extract readable text from this DOCX file.');
    err.statusCode = 422;
    throw err;
  }

  const words = normalizedText.split(/\s+/).filter(Boolean);
  return {
    text: normalizedText,
    pageCount: Math.max(1, Math.ceil(words.length / 450)),
    wordCount: words.length,
  };
}

/**
 * Unified resume text extractor supporting both PDF and DOCX files.
 * @param {Buffer} buffer
 * @param {string} originalname
 * @param {string} mimetype
 */
export async function extractTextFromResume(buffer, originalname = '', mimetype = '') {
  const isDocx =
    /\.docx$/i.test(originalname) ||
    mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (isDocx) {
    return extractTextFromDocx(buffer);
  }
  return extractTextFromPdf(buffer);
}
