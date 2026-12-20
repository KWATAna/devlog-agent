import { getAiHandlers } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (_request: Request,{params}: {params:Promise<{runId:string}>}) =>
  handle(async () => getAiHandlers().getRun((await params).runId));
