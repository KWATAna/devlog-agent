import { getCoreServices } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
type Context = {params: Promise<{taskId:string}>};
export const POST = (request: Request, {params}: Context) =>
  handle(async () => getCoreServices().taskHandlers.createSubtasks(request,(await params).taskId));
