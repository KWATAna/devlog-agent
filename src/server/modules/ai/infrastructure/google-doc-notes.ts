import { googleDocExportUrl, MAX_NOTE_LENGTH } from '@/contracts/notes';
import { AppError } from '@/server/core/errors';

const unavailable = () => new AppError('NOTE_SOURCE_UNAVAILABLE',
  'Could not download these Google Docs notes. Check that the link allows viewing and downloading, or paste the notes or import a TXT file.');

export async function importGoogleDoc(source: string | undefined, signal: AbortSignal) {
  const exportUrl = googleDocExportUrl(source);
  if (!exportUrl) throw new AppError('INVALID_INPUT','Enter a Google Docs link or paste the notes.');
  let url: URL = exportUrl;
  const deadline = AbortSignal.any([signal,AbortSignal.timeout(10_000)]);
  try {
    for (let hop = 0; hop < 3; hop++) {
      const response = await fetch(url,{signal:deadline,redirect:'manual',cache:'no-store'});
      if ([301,302,303,307,308].includes(response.status)) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (!location || !URL.canParse(location,url)) throw unavailable();
        const next = new URL(location,url);
        // Anonymous TXT exports redirect to Google's document-serving host.
        if (next.protocol !== 'https:' || next.port || next.username || next.password ||
          !/^doc-[a-z0-9-]+-docstext\.googleusercontent\.com$/.test(next.hostname) ||
          !next.pathname.startsWith('/export/')) throw unavailable();
        url = next;
        continue;
      }
      if (!response.ok || !response.body || !/^text\/plain(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        throw unavailable();
      }
      return await readNotes(response.body);
    }
    throw unavailable();
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (signal.aborted) throw new AppError('AI_CANCELLED','The AI run was cancelled.');
    throw unavailable();
  }
}

async function readNotes(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_NOTE_LENGTH * 4) throw tooLong();
      text += decoder.decode(value,{stream:true});
      if (text.length > MAX_NOTE_LENGTH) throw tooLong();
    }
    text = (text+decoder.decode()).trim();
    if (!text) throw new AppError('NOTE_SOURCE_UNAVAILABLE','This Google Doc has no text to analyze.');
    return text;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function tooLong() {
  return new AppError('NOTE_SOURCE_UNAVAILABLE','This Google Doc is too long. Paste or import an excerpt of up to 50,000 characters.');
}
