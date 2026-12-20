import { getAiHandlers } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const GET = () => handle(() => getAiHandlers().dailyPlans());
export const POST = (request: Request) => handle(() => getAiHandlers().prioritize(request));
