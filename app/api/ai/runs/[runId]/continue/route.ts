import { getAiHandlers } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const POST = (request: Request,{params}: {params:Promise<{runId:string}>}) =>
  handle(async () => getAiHandlers().continue(request,(await params).runId));
