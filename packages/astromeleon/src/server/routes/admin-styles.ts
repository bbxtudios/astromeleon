import type { APIRoute } from 'astro';
import { adminCssBundle } from 'virtual:astromeleon/admin-assets';

export const prerender = true;

export const GET: APIRoute = () => {
  return new Response(adminCssBundle, {
    status: 200,
    headers: {
      'Content-Type': 'text/css; charset=utf-8',
    },
  });
};
