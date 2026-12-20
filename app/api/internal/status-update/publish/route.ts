import { getSlackHandlers } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const POST = (request:Request) => handle(() => getSlackHandlers().publish(request));
