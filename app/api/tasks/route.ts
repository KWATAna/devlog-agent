import { getCoreServices } from '@/server/composition';
import { handle } from '@/server/http/error-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => handle(() => getCoreServices().taskHandlers.list(request));
export const POST = (request: Request) => handle(() => getCoreServices().taskHandlers.create(request));
