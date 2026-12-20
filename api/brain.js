import { classify, reply } from '../lib/wishes.js';

// Browser trials have no access to chats, the public feed or sender telemetry.
export async function POST(request) {
  const error = (status) =>
    Response.json({ error: 'Send a message of 1–512 characters.' }, { status });
  if (Number(request.headers.get('content-length')) > 4096) return error(413);
  const raw = await request.text();
  if (raw.length > 4096) return error(413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return error(400);
  }
  const message = body?.message ?? body?.text ?? body?.input;
  if (typeof message !== 'string' || !message.trim() || message.length > 512) return error(400);
  const kind = classify(message);
  return Response.json({ kind, reply: reply(kind) }, { headers: { 'Cache-Control': 'no-store' } });
}
