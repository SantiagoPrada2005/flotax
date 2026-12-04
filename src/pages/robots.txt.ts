import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { generarRobotsTxt } from '@/lib/seo';

export const GET: APIRoute = async ({ url }) => {
  const cuerpo = generarRobotsTxt(url, env.APP_ENV);

  return new Response(cuerpo, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
};
