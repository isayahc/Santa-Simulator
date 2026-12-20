import { verifier, getReplyKey } from '../lib/linq-config.js';
import { projectId } from '../lib/shipmas.js';

export function GET() {
  return Response.json(
    {
      ok: true,
      webhookConfigured: !!verifier,
      repliesConfigured: !!(verifier && getReplyKey()),
      webCounterConfigured: !!projectId(),
      senderCounterConfigured: !!(projectId() && process.env.MS_INGEST_KEY?.trim()),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
