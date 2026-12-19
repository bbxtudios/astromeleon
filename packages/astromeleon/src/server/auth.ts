import type { CmsEnv } from '../types.js';

const COOKIE_NAME = 'astromeleon_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
/** Máximo que admite Web Crypto en Cloudflare Workers. */
const PBKDF2_ITERATIONS = 100_000;
const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

const encoder = new TextEncoder();

export interface SessionPayload {
  email: string;
  exp: number;
}

export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function requireSecret(env: CmsEnv): string {
  const secret = env.CMS_SESSION_SECRET ?? '';
  if (secret.length < 32) {
    throw new AuthError(
      503,
      'AUTH_NOT_CONFIGURED',
      'Falta CMS_SESSION_SECRET o tiene menos de 32 caracteres.'
    );
  }
  return secret;
}

export async function createSessionToken(
  email: string,
  secret: string,
  now = Date.now()
): Promise<string> {
  const payload: SessionPayload = { email, exp: Math.floor(now / 1000) + SESSION_SECONDS };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await importHmacKey(secret),
    encoder.encode(body)
  );
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifySessionToken(
  token: string,
  secret: string,
  now = Date.now()
): Promise<SessionPayload | null> {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return null;
  try {
    // `verify` de Web Crypto compara en tiempo constante.
    const valid = await crypto.subtle.verify(
      'HMAC',
      await importHmacKey(secret),
      fromBase64Url(signature),
      encoder.encode(body)
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as SessionPayload;
    return typeof payload.exp === 'number' && payload.exp > now / 1000 ? payload : null;
  } catch {
    return null;
  }
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

/** Compara los hashes completos: ni la longitud ni el primer fallo alteran el tiempo. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

async function derivePbkdf2(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256
  );
  return toBase64Url(new Uint8Array(bits));
}

/** Formato para CMS_ADMIN_PASSWORD: `pbkdf2:iteraciones:sal:hash` (sin `$`, que rompe los .env). */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2:${PBKDF2_ITERATIONS}:${toBase64Url(salt)}:${hash}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split(':');
  if (scheme === 'pbkdf2' && iterations && salt && hash) {
    const derived = await derivePbkdf2(password, fromBase64Url(salt), Number(iterations));
    return safeEqual(derived, hash);
  }
  return safeEqual(password, stored);
}

// Freno por instancia. En serverless no es global, pero corta la fuerza bruta sencilla.
const attempts = new Map<string, { count: number; resetAt: number }>();

function assertNotRateLimited(client: string): void {
  const entry = attempts.get(client);
  if (entry && entry.resetAt > Date.now() && entry.count >= MAX_ATTEMPTS) {
    throw new AuthError(429, 'TOO_MANY_ATTEMPTS', 'Demasiados intentos. Espera unos minutos.');
  }
}

function recordFailure(client: string): void {
  const now = Date.now();
  if (attempts.size > 5000) attempts.clear();
  const entry = attempts.get(client);
  if (!entry || entry.resetAt <= now) {
    attempts.set(client, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
  } else {
    entry.count++;
  }
}

function getClientId(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

function buildCookie(request: Request, value: string, maxAge: number): string {
  const { protocol, hostname } = new URL(request.url);
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  const secure = protocol === 'https:' || !isLocal ? '; Secure' : '';
  return `${COOKIE_NAME}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readToken(request: Request): string | null {
  const bearer = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (bearer) return bearer;
  const cookie = new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`).exec(
    request.headers.get('cookie') ?? ''
  );
  return cookie?.[1] ?? null;
}

export async function getSession(
  request: Request,
  env: CmsEnv
): Promise<{ authenticated: boolean; email?: string }> {
  const token = readToken(request);
  if (!token || (env.CMS_SESSION_SECRET ?? '').length < 32) return { authenticated: false };
  const session = await verifySessionToken(token, env.CMS_SESSION_SECRET ?? '');
  // Cambiar el email de acceso invalida las sesiones antiguas.
  return session && session.email === env.CMS_ADMIN_EMAIL
    ? { authenticated: true, email: session.email }
    : { authenticated: false };
}

export interface LoginResult {
  email: string;
  token: string;
  cookie: string;
}

export async function login(request: Request, env: CmsEnv): Promise<LoginResult> {
  const secret = requireSecret(env);
  const expectedEmail = env.CMS_ADMIN_EMAIL;
  const expectedPassword = env.CMS_ADMIN_PASSWORD;
  if (!expectedEmail || !expectedPassword) {
    throw new AuthError(
      503,
      'AUTH_NOT_CONFIGURED',
      'Faltan CMS_ADMIN_EMAIL y CMS_ADMIN_PASSWORD en el servidor.'
    );
  }
  const client = getClientId(request);
  assertNotRateLimited(client);

  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    password?: unknown;
  } | null;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  const [emailOk, passwordOk] = await Promise.all([
    safeEqual(email, expectedEmail.toLowerCase()),
    verifyPassword(password, expectedPassword),
  ]);
  if (!emailOk || !passwordOk) {
    recordFailure(client);
    throw new AuthError(401, 'INVALID_CREDENTIALS', 'El email o la contraseña no son correctos.');
  }
  attempts.delete(client);
  const token = await createSessionToken(expectedEmail, secret);
  return { email: expectedEmail, token, cookie: buildCookie(request, token, SESSION_SECONDS) };
}

export function buildLogoutCookie(request: Request): string {
  return buildCookie(request, '', 0);
}
