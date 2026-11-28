import crypto from 'node:crypto';

const MAX_NUMBER = 100000;
const CHALLENGE_TTL_SEC = 120; // 2 minutes

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secret = process.env.ALTCHA_HMAC_SECRET;
  if (!secret) {
    return res.status(500).json({ error: 'Server missing ALTCHA_HMAC_SECRET' });
  }

  const expires = Math.floor(Date.now() / 1000) + CHALLENGE_TTL_SEC;
  const salt = `${crypto.randomBytes(12).toString('hex')}?expires=${expires}`;
  const secretNumber = crypto.randomInt(10000, MAX_NUMBER);

  const challenge = crypto
    .createHash('sha256')
    .update(salt + String(secretNumber))
    .digest('hex');

  const signature = crypto
    .createHmac('sha256', secret)
    .update(challenge)
    .digest('hex');

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    algorithm: 'SHA-256',
    challenge,
    maxnumber: MAX_NUMBER,
    salt,
    signature,
  });
}
