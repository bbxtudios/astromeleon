import { describe, expect, it } from 'vitest';
import {
  createSessionToken,
  hashPassword,
  safeEqual,
  verifyPassword,
  verifySessionToken,
} from '../src/server/auth.js';
import { handleCmsApiRequest } from '../src/server/router.js';
import { config, MemoryAdapter } from './fixture.js';

const SECRET = 'un-secreto-de-prueba-de-mas-de-32-caracteres';

describe('sesión', () => {
  it('acepta un token propio y lo rechaza caducado, manipulado o con otro secreto', async () => {
    const token = await createSessionToken('ana@example.com', SECRET);
    expect((await verifySessionToken(token, SECRET))?.email).toBe('ana@example.com');
    expect(await verifySessionToken(token, `${SECRET}x`)).toBeNull();
    expect(await verifySessionToken(token, SECRET, Date.now() + 400 * 86_400_000)).toBeNull();
    const [, signature] = token.split('.');
    const forged = btoa(JSON.stringify({ email: 'otra@example.com', exp: 9e9 })).replace(/=+$/, '');
    expect(await verifySessionToken(`${forged}.${signature}`, SECRET)).toBeNull();
    expect(await verifySessionToken('basura', SECRET)).toBeNull();
  });

  it('cifra la contraseña con sal y la comprueba', async () => {
    const [first, second] = await Promise.all([hashPassword('correcta'), hashPassword('correcta')]);
    expect(first).not.toBe(second);
    expect(await verifyPassword('correcta', first)).toBe(true);
    expect(await verifyPassword('incorrecta', first)).toBe(false);
  });

  it('compara textos de distinta longitud', async () => {
    expect(await safeEqual('a', 'a')).toBe(true);
    expect(await safeEqual('a', 'ab')).toBe(false);
  });
});

describe('acceso a la API en producción', () => {
  const adapter = new MemoryAdapter('github', { 'src/data/home.json': '{}' });
  const call = async (path: string, init?: RequestInit) =>
    handleCmsApiRequest(new Request(`https://web.test/api/cms/${path}`, init), {
      config,
      adapter,
      env: {
        CMS_ADMIN_EMAIL: 'ana@example.com',
        CMS_ADMIN_PASSWORD: await hashPassword('correcta'),
        CMS_SESSION_SECRET: SECRET,
      },
    });
  const login = (password: string) =>
    call('auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://web.test' },
      body: JSON.stringify({ email: 'ana@example.com', password }),
    });

  it('no enseña nada sin entrar', async () => {
    for (const path of ['schema', 'pages', 'media', 'content?type=page&id=home']) {
      expect((await call(path)).status).toBe(401);
    }
  });

  it('rechaza una contraseña incorrecta', async () => {
    const response = await login('incorrecta');
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('entra con la correcta y la cookie no es legible desde JavaScript', async () => {
    const response = await login('correcta');
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite/i);
    const session = cookie.split(';')[0] ?? '';
    expect((await call('schema', { headers: { Cookie: session } })).status).toBe(200);
  });
});
