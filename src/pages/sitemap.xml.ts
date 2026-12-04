import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '@/lib/db';
import {
  construirEntradasSitemapDesdeD1,
  esEntornoIndexable,
  generarSitemapXml,
  resolveSiteUrl,
} from '@/lib/seo';

export const GET: APIRoute = async ({ site, url }) => {
  if (!esEntornoIndexable(url, env.APP_ENV)) {
    return new Response(generarSitemapXml([]), {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    });
  }

  const baseUrl = resolveSiteUrl(site);
  const db = env.DB ? getDb(env.DB) : undefined;
  const entradas = await construirEntradasSitemapDesdeD1(db, baseUrl);
  const sitemap = generarSitemapXml(entradas);

  return new Response(sitemap, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
};
