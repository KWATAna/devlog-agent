import { getCoreServices } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = {params: Promise<{taskId:string}>};
export const GET = (request: Request, {params}: Context) => handle(async () => getCoreServices().taskHandlers.get(request,(await params).taskId));
export const PATCH = (request: Request, {params}: Context) => handle(async () => getCoreServices().taskHandlers.update(request,(await params).taskId));
export const DELETE = (request: Request, {params}: Context) => handle(async () => getCoreServices().taskHandlers.remove(request,(await params).taskId));
