import { getSlackHandlers } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const GET = (request:Request) => handle(() => getSlackHandlers().info(request));
export const POST = (request:Request) => handle(() => getSlackHandlers().send(request));
