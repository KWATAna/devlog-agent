import { AnalyzeNotesSchema } from '@/contracts/notes';
import { getNotesService } from '@/server/composition';
import { handle } from '@/server/http/error-response';
import { parseBody } from '@/server/http/parse-request';
import { freshJson } from '@/server/http/task-response';

export const runtime = 'nodejs';
export const POST = (request: Request) => handle(async () => {
  const input = await parseBody(AnalyzeNotesSchema,request);
  return freshJson(await getNotesService().preview(input,request.signal));
});
