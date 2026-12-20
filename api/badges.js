import { badges } from '../lib/wish-text.js';
import { badgeToken } from '../lib/rewards.js';

// A shareable, read-only souvenir. It cannot mint gifts or identify a sender.
export function GET(request) {
  const token = new URL(request.url).searchParams.get('card');
  const count = process.env.SANTA_REFERRAL_KEY
    ? badges.findIndex((_, i) => badgeToken(i + 1) === token) + 1 : 0;
  return Response.json({ count }, { status: count ? 200 : 404 });
}
