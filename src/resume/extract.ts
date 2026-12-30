import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';

export async function resumeText(bytes: Uint8Array): Promise<string> {
  const head = Buffer.from(bytes.subarray(0, 4)).toString('latin1');
  let text: string;
  if (head === '%PDF') text = (await extractText(await getDocumentProxy(bytes), { mergePages: true })).text;
  else if (head.startsWith('PK')) text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  else if (!bytes.subarray(0, 1000).includes(0)) text = new TextDecoder().decode(bytes);
  else throw new Error('Use a PDF, Word (.docx) or text file');
  if (text.trim().length < 100) throw new Error('Could not read text from that file. If it is a scan, use the original document.');
  return text;
}
