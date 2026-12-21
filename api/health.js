import { verifier, getReplyKey } from '../lib/linq-config.js';
import { projectId } from '../lib/shipmas.js';
import { gatewayReady } from '../lib/gateway.js';
import { inferenceConfig } from '../lib/santa.js';
import { rewardsReady } from '../lib/rewards.js';

export function GET() {
  return Response.json(
    {
      ok: true,
      version: 8,
      designerConfigured: gatewayReady(),
      rewardsConfigured: rewardsReady(),
      inferenceConfigured: !!inferenceConfig(),
      webhookConfigured: !!verifier,
      repliesConfigured: !!(verifier && getReplyKey()),
      webCounterConfigured: !!projectId(),
      senderCounterConfigured: !!(projectId() && process.env.MS_INGEST_KEY?.trim()),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
