import { publicTurns } from '../lib/turns.js';

export async function GET() {
  return Response.json(
    { turns: await publicTurns() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
