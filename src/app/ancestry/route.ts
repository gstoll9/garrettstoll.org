// A private, password-protected page. Nothing on the site links here, on purpose.
//
// This repo is public, so tree.json holds the page encrypted (AES-256-GCM, gzipped HTML) and a keyed
// check value for the password. Both are useless without ANCESTRY_KEY, which is only set in the hosting
// environment. The page is a complete HTML document with its own styles, so it is served from a route
// handler rather than page.tsx: the root layout and globals.css would clash with it.
import { createDecipheriv, createHmac, timingSafeEqual } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import tree from './tree.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COOKIE = 'ancestry_session';
const SESSION_SECONDS = 30 * 24 * 60 * 60;

// Every third wrong password from one address starts a wait, and each wait is longer than the last.
const TRIES_PER_ROUND = 3;
const WAIT_MINUTES = [1, 5, 15, 60, 4 * 60, 24 * 60]; // the last one repeats
const FORGET_AFTER_MS = 24 * 60 * 60 * 1000; // counted from the end of the latest wait

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

// Read per request, never at module level: a missing key must not break the build of the whole site.
function readKey(): Buffer | null {
  const hex = process.env.ANCESTRY_KEY?.trim() ?? '';
  return /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, 'hex') : null;
}

function decryptPage(key: Buffer): Buffer | null {
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(tree.iv, 'base64'), { authTagLength: 16 });
    decipher.setAuthTag(Buffer.from(tree.tag, 'base64'));
    return gunzipSync(Buffer.concat([decipher.update(Buffer.from(tree.data, 'base64')), decipher.final()]));
  } catch {
    return null; // wrong key
  }
}

const mac = (key: Buffer, text: string) => createHmac('sha256', key).update(text).digest('hex');

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// "session:" and "password:" keep the two uses apart, so the public check value is not a valid session.
// Including it here signs everyone out when the password changes.
const signSession = (key: Buffer, expires: string) => mac(key, `session:${expires}:${tree.check}`);

function hasSession(request: Request, key: Buffer): boolean {
  const cookie = request.headers.get('cookie')?.split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`));
  const [expires, signature] = cookie?.slice(COOKIE.length + 1).split('.') ?? [];
  if (!expires || !signature || !/^\d{1,12}$/.test(expires)) return false;
  return Number(expires) > Date.now() / 1000 && same(signature, signSession(key, expires));
}

type Tries = { wrong: number; lockedUntil: number; forgetAt: number };

// Wrong tries are kept in Vercel's Runtime Cache, which all running copies of this function share, and
// also in memory, which still works if the cache is down and closes the gap between its read and write.
const localTries = new Map<string, Tries>();

// The same lookup that getCache() in @vercel/functions does, without adding that package and its 16
// dependencies. It is undefined outside Vercel.
type SharedCache = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options: { ttl: number }): Promise<void>;
  delete(key: string): Promise<void>;
};
type VercelContext = { get?: () => { cache?: SharedCache } | undefined };
const sharedTries = () =>
  (globalThis as Record<symbol, VercelContext | undefined>)[Symbol.for('@vercel/request-context')]?.get?.()?.cache;

// Vercel sets x-forwarded-for itself, so visitors cannot fake it. Only a keyed hash of it is stored.
const visitorId = (request: Request, key: Buffer) =>
  mac(key, `visitor:${request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'}`);

function latestTries(a: Tries | null | undefined, b: Tries | null | undefined): Tries {
  const known = [a, b].filter((t): t is Tries => !!t && t.forgetAt > Date.now());
  return known.sort((x, y) => y.wrong - x.wrong)[0] ?? { wrong: 0, lockedUntil: 0, forgetAt: 0 };
}

function addWrongTry(before: Tries): Tries {
  const wrong = before.wrong + 1;
  const round = wrong / TRIES_PER_ROUND;
  const minutes = Number.isInteger(round) ? WAIT_MINUTES[Math.min(round, WAIT_MINUTES.length) - 1] : 0;
  const lockedUntil = Date.now() + minutes * 60_000;
  return { wrong, lockedUntil, forgetAt: lockedUntil + FORGET_AFTER_MS };
}

function waitText(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : [Math.ceil(minutes / 60), 'hour'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

function screen(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Private page</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;background:#f5f4ef;color:#16211b;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:100%;max-width:360px}
h1{font-size:24px;line-height:1.2;margin:0 0 20px}
label{display:block;font-weight:600;margin-bottom:6px}
input,button{width:100%;font:inherit;border-radius:8px;padding:11px 14px}
input{border:1px solid #7d887f;background:#fff;color:inherit}
button{margin-top:14px;border:0;background:#22764a;color:#fff;font-weight:600;cursor:pointer}
button:hover{background:#185a37}
:focus-visible{outline:3px solid #22764a;outline-offset:2px}
.error{margin:8px 0 0;color:#a3222a}
p{margin:0}
</style>
</head>
<body><main>${body}</main></body>
</html>`, { status, headers: { ...HEADERS, ...headers } });
}

const unavailable = () => screen(503, '<h1>This page is not available right now</h1><p>Please try again later.</p>');

const passwordForm = (status = 200, error = '', headers: Record<string, string> = {}) => screen(status, `<h1>This page is private</h1>
<form method="post" action="/ancestry">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus${error ? ' aria-invalid="true" aria-describedby="error"' : ''}>
${error ? `<p class="error" id="error" role="alert">${error}</p>` : ''}
<button type="submit">Open page</button>
</form>`, headers);

function waitForm(reason: string, lockedUntil: number, headers: Record<string, string>): Response {
  const ms = lockedUntil - Date.now();
  return passwordForm(429, `${reason} You can try again in ${waitText(ms)}.`, { ...headers, 'Retry-After': String(Math.ceil(ms / 1000)) });
}

export async function GET(request: Request): Promise<Response> {
  const key = readKey();
  const page = key && decryptPage(key);
  if (!key || !page) return unavailable();
  if (!hasSession(request, key)) return passwordForm();
  return new Response(new Uint8Array(page), { headers: HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  const key = readKey();
  if (!key || !decryptPage(key)) return unavailable();

  const form = await request.formData().catch(() => null);
  const entered = form?.get('password');
  const password = typeof entered === 'string' ? entered.trim() : '';
  const visitor = visitorId(request, key);
  const cache = sharedTries();
  const shared = await cache?.get(visitor).catch(() => null) as Tries | null | undefined;
  const source = { 'X-Tries-From': shared ? 'shared' : 'local' }; // shows from outside that the shared count works

  // Nothing is awaited between here and localTries.set, so a burst of guesses cannot slip past the count.
  const before = latestTries(shared, localTries.get(visitor));
  if (before.lockedUntil > Date.now()) return waitForm('Too many wrong passwords.', before.lockedUntil, source);
  if (!same(mac(key, `password:${password}`), tree.check)) {
    const tries = addWrongTry(before);
    localTries.set(visitor, tries);
    await cache?.set(visitor, tries, { ttl: Math.ceil((tries.forgetAt - Date.now()) / 1000) }).catch(() => {});
    if (tries.lockedUntil > Date.now()) return waitForm('That password is not right.', tries.lockedUntil, source);
    return passwordForm(401, 'That password is not right. Try again.', source);
  }
  localTries.delete(visitor);
  if (before.wrong) await cache?.delete(visitor).catch(() => {});

  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  return new Response(null, {
    status: 303,
    headers: {
      ...HEADERS,
      Location: '/ancestry',
      'Set-Cookie': `${COOKIE}=${expires}.${signSession(key, expires)}; Path=/ancestry; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
