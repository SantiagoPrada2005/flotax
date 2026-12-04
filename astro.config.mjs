// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://flotax.innovaweb.pro',
  output: 'server',
  adapter: cloudflare(),
  integrations: [react()],
  build: {
    inlineStylesheets: 'always',
  },
  prefetch: {
    prefetchAll: false,
    defaultStrategy: 'hover',
  },
  vite: {
    plugins: [tailwindcss()],
    css: {
      // @tailwindcss/vite lee css.devSourcemap también en generate:build;
      // necesario para no romper los sourcemaps SSR que @cloudflare/vite-plugin habilita.
      devSourcemap: true,
    },
    build: {
      // Único chunk > 500 kB esperado tras acotar Tailwind CSS: mapbox-gl (~1.89 MB, carga diferida).
      chunkSizeWarningLimit: 2000,
    },
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: 'react-vendor',
                    test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                    priority: 30,
                  },
                  {
                    name: 'motion-vendor',
                    test: /[\\/]node_modules[\\/]framer-motion[\\/]/,
                    priority: 20,
                  },
                  {
                    name: 'icons-vendor',
                    test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                    priority: 10,
                  },
                ],
              },
            },
          },
        },
      },
    },
    optimizeDeps: {
      exclude: ['better-auth', 'zod', 'drizzle-orm', 'astro:actions', 'framer-motion'],
    },
  },
});
