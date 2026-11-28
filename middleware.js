/* Maatram One-Time ALTCHA Entry Gate (Vercel Routing Middleware)
   Protects all HTML pages once per 24h via a signed HttpOnly cookie.
   Uses Web Crypto API so it works with zero external npm dependencies. */

const GATE_COOKIE = 'maatram_gate';

function getCookie(cookieHeader, name) {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return '';
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyGateCookie(raw, secret) {
  if (!raw || !secret) return false;
  const dot = raw.indexOf('.');
  if (dot === -1) return false;
  const expStr = raw.slice(0, dot);
  const sigHex = raw.slice(dot + 1);
  if (!/^\d{10,12}$/.test(expStr) || !/^[0-9a-f]{64}$/i.test(sigHex)) return false;

  const exp = Number(expStr);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(exp) || exp <= now) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(`maatram-gate-v1:${expStr}`));
  const expectedHex = Array.from(new Uint8Array(mac), b => b.toString(16).padStart(2, '0')).join('');
  return constantTimeEqual(sigHex.toLowerCase(), expectedHex);
}

function isPagePath(pathname) {
  // Always allow the verification page, APIs, and crawler/metadata files
  if (
    pathname === '/verify.html' ||
    pathname.startsWith('/api/') ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/llms.txt' ||
    pathname === '/site.webmanifest'
  ) {
    return false;
  }
  // Allow static assets (anything with an extension other than .html)
  const lastSeg = pathname.slice(pathname.lastIndexOf('/') + 1);
  if (lastSeg.includes('.') && !lastSeg.toLowerCase().endsWith('.html')) {
    return false;
  }
  return true;
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (!isPagePath(url.pathname)) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }

  const secret = process.env.ALTCHA_HMAC_SECRET;
  if (!secret) {
    // Fail open if env var is not configured yet so the site never locks itself out
    return new Response(null, {
      headers: { 'x-middleware-next': '1', 'x-maatram-gate': 'unconfigured' },
    });
  }

  const cookieVal = getCookie(request.headers.get('cookie') || '', GATE_COOKIE);
  if (await verifyGateCookie(cookieVal, secret)) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }

  const nextPath = url.pathname + url.search;
  const redirectUrl = new URL('/verify.html', url.origin);
  redirectUrl.searchParams.set('next', nextPath);

  return Response.redirect(redirectUrl, 302);
}
