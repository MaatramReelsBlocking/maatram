import crypto from 'node:crypto';

const MAX_NUMBER = 100000;
const GATE_COOKIE = 'maatram_gate';
const GATE_TTL_SEC = 60 * 60 * 24; // 24 hours (once per day per browser)

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ verified: false, error: 'Method not allowed' });
  }

  const secret = process.env.ALTCHA_HMAC_SECRET;
  if (!secret) {
    return res.status(500).json({ verified: false, error: 'Server missing ALTCHA_HMAC_SECRET' });
  }

  res.setHeader('Cache-Control', 'no-store');

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const raw = body && typeof body.altcha === 'string' ? body.altcha : '';
  if (!raw || raw.length > 2048) {
    return res.status(400).json({ verified: false, error: 'Missing payload' });
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    return res.status(400).json({ verified: false, error: 'Malformed payload' });
  }

  const { algorithm, challenge, number, salt, signature } = payload || {};
  if (
    algorithm !== 'SHA-256' ||
    typeof challenge !== 'string' ||
    typeof salt !== 'string' ||
    typeof signature !== 'string' ||
    typeof number !== 'number' ||
    !Number.isInteger(number) ||
    number < 0 ||
    number > MAX_NUMBER
  ) {
    return res.status(400).json({ verified: false, error: 'Invalid fields' });
  }

  // 1. Check expiration encoded in salt
  const match = /\?expires=(\d+)$/.exec(salt);
  const now = Math.floor(Date.now() / 1000);
  if (!match) {
    return res.status(400).json({ verified: false, error: 'Missing expiry' });
  }
  const expires = Number(match[1]);
  if (!Number.isFinite(expires) || expires < now || expires > now + 300) {
    return res.status(403).json({ verified: false, expired: true, error: 'Challenge expired' });
  }

  // 2. Verify HMAC signature on challenge
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(challenge)
    .digest('hex');
  if (!safeEqualHex(signature, expectedSig)) {
    return res.status(403).json({ verified: false, error: 'Invalid signature' });
  }

  // 3. Verify SHA-256 Proof-of-Work solution
  const expectedChallenge = crypto
    .createHash('sha256')
    .update(salt + String(number))
    .digest('hex');
  if (!safeEqualHex(challenge, expectedChallenge)) {
    return res.status(403).json({ verified: false, error: 'Invalid solution' });
  }

  // 4. Issue signed HttpOnly one-time gate cookie (zero PII — only expiry + HMAC)
  const gateExp = now + GATE_TTL_SEC;
  const gateSig = crypto
    .createHmac('sha256', secret)
    .update(`maatram-gate-v1:${gateExp}`)
    .digest('hex');

  const isHttps = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL === '1';
  const cookieParts = [
    `${GATE_COOKIE}=${gateExp}.${gateSig}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${GATE_TTL_SEC}`,
  ];
  if (isHttps) cookieParts.push('Secure');

  res.setHeader('Set-Cookie', cookieParts.join('; '));
  return res.status(200).json({ verified: true });
}
