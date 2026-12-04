#!/usr/bin/env node
/**
 * Auditoría estática SEO para FlotaX.
 * Verifica invariantes de RUL-FLX-022 antes de compilar y desplegar.
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const REPO_ROOT = join(import.meta.dirname, '..');
const PAGES_DIR = join(REPO_ROOT, 'src', 'pages');
const SEO_LIB_DIR = join(REPO_ROOT, 'src', 'lib', 'seo');

function walkFiles(dir, extRegex) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extRegex));
    } else if (extRegex.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const errors = [];

// 1. Verificar que no exista public/robots.txt estático bloqueando el endpoint dinámico
if (existsSync(join(REPO_ROOT, 'public', 'robots.txt'))) {
  errors.push('public/robots.txt debe permanecer eliminado; usar src/pages/robots.txt.ts.');
}

// 1b. Verificar endpoint /llms.txt y ausencia de inline styles en shell SSR
if (!existsSync(join(REPO_ROOT, 'src', 'pages', 'llms.txt.ts'))) {
  errors.push('Falta src/pages/llms.txt.ts para cobertura GEO.');
}
for (const shellRel of [
  'src/layouts/LayoutApp.astro',
  'src/components/navigation/PwaBootSplash.astro',
]) {
  const shellContent = readFileSync(join(REPO_ROOT, shellRel), 'utf8');
  if (/\sstyle=/.test(shellContent)) {
    errors.push(`${shellRel}: contiene atributo style= inline prohibido en el shell SSR.`);
  }
}

// 2. Verificar que src/lib/seo/ no hardcodee reviewCount literal
for (const file of walkFiles(SEO_LIB_DIR, /\.ts$/)) {
  const content = readFileSync(file, 'utf8');
  if (/reviewCount\s*:\s*\d+/.test(content)) {
    errors.push(`${relative(REPO_ROOT, file)}: contiene reviewCount hardcodeado literal.`);
  }
}

// 3. Verificar páginas Astro públicas que usan LayoutApp
for (const file of walkFiles(PAGES_DIR, /\.astro$/)) {
  const rel = relative(REPO_ROOT, file);
  const content = readFileSync(file, 'utf8');
  const lines = content.split('\n').length;

  // Regla de páginas delgadas (<150 LOC) en rutas nuevas SEO
  const isSeoRoute =
    rel.startsWith('src/pages/alquiler/') ||
    rel.startsWith('src/pages/sedes/') ||
    rel === 'src/pages/para-patios.astro' ||
    rel === 'src/pages/requisitos.astro' ||
    rel === 'src/pages/preguntas-frecuentes.astro' ||
    rel === 'src/pages/privacidad.astro' ||
    rel === 'src/pages/terminos.astro';
  if (isSeoRoute && lines >= 150) {
    errors.push(`${rel}: supera el límite de 150 LOC (${lines} líneas).`);
  }

  if (content.includes('<LayoutApp')) {
    const isAdminOrPrivate =
      rel.startsWith('src/pages/admin/') ||
      rel.startsWith('src/pages/reservas/') ||
      rel.startsWith('src/pages/perfil/') ||
      rel.startsWith('src/pages/configuracion/') ||
      rel.startsWith('src/pages/notificaciones/') ||
      rel.startsWith('src/pages/alquilar/') ||
      rel === 'src/pages/login.astro' ||
      rel === 'src/pages/registro.astro' ||
      rel === 'src/pages/offline.astro' ||
      rel === 'src/pages/404.astro' ||
      rel === 'src/pages/500.astro' ||
      rel === 'src/pages/animacion.astro';

    if (!isAdminOrPrivate) {
      if (!/\btitle=/.test(content)) {
        errors.push(`${rel}: página pública sin prop title en <LayoutApp>.`);
      }
      if (!/\bdescription=/.test(content)) {
        errors.push(`${rel}: página pública sin prop description en <LayoutApp>.`);
      }
    }
  }

  // Verificar que ninguna <img> en páginas carezca de alt
  for (const match of content.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt=/.test(match[0])) {
      errors.push(`${rel}: etiqueta <img> sin atributo alt.`);
    }
  }
}

// 4. Verificar imágenes en componentes landing y seo
for (const dir of [
  join(REPO_ROOT, 'src', 'components', 'landing'),
  join(REPO_ROOT, 'src', 'components', 'seo'),
]) {
  for (const file of walkFiles(dir, /\.(astro|tsx)$/)) {
    const rel = relative(REPO_ROOT, file);
    const content = readFileSync(file, 'utf8');
    for (const match of content.matchAll(/<img\b[^>]*>/g)) {
      if (!/\balt=/.test(match[0])) {
        errors.push(`${rel}: etiqueta <img> sin atributo alt.`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error('❌ Auditoría SEO fallida:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('✅ Auditoría SEO superada (0 incumplimientos).');
