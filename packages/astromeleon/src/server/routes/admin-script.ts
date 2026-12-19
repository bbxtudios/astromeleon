import type { APIRoute } from 'astro';
import { adminJsBundle } from 'virtual:astromeleon/admin-assets';

export const prerender = true;

export const GET: APIRoute = () => {
  return new Response(adminJsBundle, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
    },
  });
};
