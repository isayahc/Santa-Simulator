import { Webhook } from 'standardwebhooks';
import { publicLine } from './shipmas.js';

export const number = publicLine();
const secret = process.env.LINQ_WEBHOOK_SECRET?.trim() || '';
export const verifier =
  number && Buffer.from(secret.replace(/^whsec_/, ''), 'base64').length >= 16
    ? new Webhook(secret)
    : null;
export const getReplyKey = () =>
  process.env.LINQ_AUTO_REPLY === 'true' && process.env.LINQ_API_KEY?.trim();
