import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';

/** The text in a file, however short. */
export async function fileText(bytes: Uint8Array): Promise<string> {
  const head = Buffer.from(bytes.subarray(0, 4)).toString('latin1');
  if (head === '%PDF') return (await extractText(await getDocumentProxy(bytes), { mergePages: true })).text;
  if (head.startsWith('PK')) return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  if (!bytes.subarray(0, 1000).includes(0)) return new TextDecoder().decode(bytes);
  throw new Error('Use a PDF, Word (.docx) or text file');
}
/** The text of a resume the user chose. Almost none means a scan. */
export async function resumeText(bytes: Uint8Array): Promise<string> {
  const text = await fileText(bytes);
  if (text.trim().length < 100)
    throw new Error('Could not read text from that file. If it is a scan, use the original document.');
  return text;
}
