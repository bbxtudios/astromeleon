import type { APIRoute } from 'astro';
import { previewBridgeJsBundle } from 'virtual:astromeleon/admin-assets';

export const prerender = true;

export const GET: APIRoute = () => {
  return new Response(previewBridgeJsBundle, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
    },
  });
};
