import { expect,it,vi } from 'vitest';
import { importGoogleDoc } from '@/server/modules/ai/infrastructure/google-doc-notes';

const source = 'https://docs.google.com/document/d/example/edit?usp=sharing';
const signal = new AbortController().signal;

it('imports a shared Doc as text via the Google Docs download host', async () => {
  const download = 'https://doc-1-example-docstext.googleusercontent.com/export/fixture';
  const request = vi.fn().mockResolvedValueOnce(new Response(null,{status:307,headers:{location:download}}))
    .mockResolvedValueOnce(new Response('\ufeff  Нотатки зі зустрічі\n'));
  vi.stubGlobal('fetch',request);
  try {
    await expect(importGoogleDoc(source,signal)).resolves.toBe('Нотатки зі зустрічі');
    expect(request.mock.calls.map(([url]) => String(url))).toEqual([
      'https://docs.google.com/document/d/example/export?format=txt',download,
    ]);
  } finally {vi.unstubAllGlobals();}
});

it('stops at login redirects and preserves the manual import fallback', async () => {
  const request = vi.fn().mockResolvedValue(new Response(null,{status:302,headers:{location:'https://accounts.google.com/ServiceLogin'}}));
  vi.stubGlobal('fetch',request);
  try {
    await expect(importGoogleDoc(source,signal)).rejects.toMatchObject({
      code:'NOTE_SOURCE_UNAVAILABLE',message:expect.stringContaining('paste the notes or import a TXT file'),
    });
    expect(request).toHaveBeenCalledTimes(1);
  } finally {vi.unstubAllGlobals();}
});

it('rejects oversized exported text before asking the agent', async () => {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('а'.repeat(50_001))));
  try {
    await expect(importGoogleDoc(source,signal)).rejects.toMatchObject({
      code:'NOTE_SOURCE_UNAVAILABLE',message:expect.stringContaining('50,000'),
    });
  } finally {vi.unstubAllGlobals();}
});
