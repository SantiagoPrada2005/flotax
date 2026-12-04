import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '@/lib/db';
import {
  construirLlmsTxtDesdeD1,
  esEntornoIndexable,
  resolveSiteUrl,
} from '@/lib/seo';

export const GET: APIRoute = async ({ site, url }) => {
  const baseUrl = resolveSiteUrl(site);
  const db = env.DB ? getDb(env.DB) : undefined;
  const cuerpo = await construirLlmsTxtDesdeD1(db, baseUrl);
  const indexable = esEntornoIndexable(url, env.APP_ENV);

  return new Response(cuerpo, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': indexable
        ? 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400'
        : 'no-store',
      ...(indexable ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }),
    },
  });
};
