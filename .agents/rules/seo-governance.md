# Rule: Technical SEO, Indexability & Structured Data Governance

**Código:** RUL-FLX-022  
**Proyecto:** FlotaX — Sistema de Alquiler y Gestión de Flota de Vehículos  
**Directorio Fuente de Verdad:** [`src/layouts/LayoutApp.astro`](../../src/layouts/LayoutApp.astro), [`src/components/seo/SeoHead.astro`](../../src/components/seo/SeoHead.astro), [`src/lib/seo/`](../../src/lib/seo), [`src/pages/robots.txt.ts`](../../src/pages/robots.txt.ts), [`src/pages/sitemap.xml.ts`](../../src/pages/sitemap.xml.ts)  
**Ámbito:** Todas las páginas Astro en `src/pages/`, layouts, componentes de presentación visual, imágenes y metadatos de enrutamiento.

---

## 1. Misión y Propósito Arquitectónico

FlotaX opera bajo una arquitectura híbrida de **Server-Side Rendering (SSR) perimetral en Cloudflare Workers** con hidratación de islas interactivas React 19 y navegación SPA con `<ClientRouter />`.

Para garantizar que los motores de búsqueda (Googlebot, Bingbot) e indexadores sociales (Open Graph, Twitter Cards) rastreen, comprendan y posicionen las unidades de flota y patios en los primeros lugares de búsqueda local y transaccional, **el SEO técnico debe ser impecable, determinista y auditado en cada despliegue (puntuación Lighthouse SEO = 100)**.

Esta regla define los mandamientos obligatorios que todo desarrollador o agente de inteligencia artificial debe cumplir al crear o modificar páginas en FlotaX.

---

## 2. Los 7 Mandamientos Inviolables de SEO (Zero-Tolerance Gates)

### 1. Título y Meta Descripción Obligatorios en Toda Vista Pública
- **PROHIBIDO** crear páginas públicas en `src/pages/` sin proporcionar explícitamente `title` y `description` a [`LayoutApp.astro`](../../src/layouts/LayoutApp.astro).
- **Límites de extensión recomendados**:
  - `title`: Entre 40 y 60 caracteres. Debe terminar con `| FlotaX` o `· FlotaX`.
  - `description`: Entre 120 y 160 caracteres. Redacción persuasiva, humana, sin tecnicismos internos y con llamado a la acción claro (ej. *"Entrega en 3 minutos sin trámites"*).

### 2. URL Canónica Absoluta (`rel="canonical"`)
- Toda página indexable debe contar con una etiqueta `<link rel="canonical" href="..." />` con URL absoluta normalizada (sin trailing slash redundante).
- Resuelta automáticamente por [`SeoHead.astro`](../../src/components/seo/SeoHead.astro) a partir de `Astro.site` (`https://flotax.innovaweb.pro`). Si la vista admite parámetros de consulta que no alteran el contenido canónico (como filtros cosméticos o paginación en cliente), la página debe pasar `canonicalUrl` apuntando a la ruta limpia base.

### 3. Datos Estructurados Schema.org (JSON-LD Tipado y Sin Spam)
- **PROHIBIDO** inyectar microformatos dispersos, ratings fabricados (`reviewCount` estático) o scripts JSON-LD construidos manualmente.
- Toda entidad de dominio debe utilizar los builders centralizados en [`src/lib/seo/schema.ts`](../../src/lib/seo/schema.ts) compuestos en `@graph`:
  - **Landing (`/`)**: `Organization`, `WebSite` (`SearchAction`), `AutoRental` y `FAQPage`.
  - **Catálogo y Landings Programáticas (`/catalogo`, `/alquiler/...`, `/sedes`)**: `CollectionPage` + `ItemList` + `BreadcrumbList` (con guardia anti-thin-content: solo indexables si tienen ≥ 1 unidad activa en D1).
  - **Escaparate de Patio (`/c/[slug]`)**: `AutoRental` local (dirección, geo, horarios y área de cobertura desde `politicas_local`) + `CollectionPage`/`ItemList` + `AggregateRating` **solo con reseñas reales en D1**.
  - **Detalle de Vehículo (`/vehiculos/[id]`)**: `Car` / `Motorcycle` / `Product` con `Offer` (tarifa diaria COP, disponibilidad real, vendedor `AutoRental` del patio) y `AggregateRating` **únicamente si existen evaluaciones reales en `evaluaciones_entrega_cliente`**.
  - **Migas de pan**: `BreadcrumbList` en toda página subordinada.

### 4. Aislamiento Estricto de Rutas Privadas y Entornos No Productivos (`noindex, nofollow`)
- El motor de búsqueda solo debe rastrear producción (`flotax.innovaweb.pro`) y áreas públicas con inventario real.
- Todo entorno distinto a producción (`preview.flotax.innovaweb.pro`, `localhost`, `*.workers.dev`) debe emitir `Disallow: /` en `/robots.txt` y cabecera `X-Robots-Tag: noindex, nofollow` + `<meta name="robots" content="noindex, nofollow" />`.
- **Deben forzar `noindex, nofollow` obligatoriamente**:
  - Portal administrativo (`/admin/**`), reservas (`/reservas/**`), perfil (`/perfil/**`), configuración (`/configuracion/**`), notificaciones (`/notificaciones/**`), checkout (`/alquilar/**`), auth (`/login`, `/registro`), utilidades (`/home`, `/animacion`, `/offline`, `/404`, `/500`, `/error`) y APIs privadas (preservando rastreables las fotos públicas `/api/multimedia/vehiculos/**`).

### 5. Jerarquía Semántica de Encabezados (Regla del `<h1>` Único y Único `<main>`)
- **Exactamente un solo `<h1>` visible y un solo `<main>` por documento HTML**.
- El `<h1>` debe sintetizar la promesa central de la página (en la landing: propuesta de valor; en catálogo/categoría/ciudad: el segmento o patio; en `/vehiculos/[id]`: marca, modelo y año).
- Prohibido saltar niveles de encabezados o generar Soft 404 (recursos inexistentes deben retornar HTTP `404`).

### 6. Integridad de Texto Alternativo (`alt`) e Imágenes Open Graph
- **Tolerancia cero a `<img>` sin atributo `alt`** o con textos genéricos vacíos.
- Toda página pública usa por defecto `/images/landing/og-flotax.jpg` (`1200×630` JPEG) o la imagen real de la unidad.

### 7. Gobernanza de Rastreo (`robots.txt.ts` & `sitemap.xml.ts`)
- Todo cambio estructural en rutas públicas debe reflejarse en:
  - [`src/pages/robots.txt.ts`](../../src/pages/robots.txt.ts): Habilita explícitamente `/api/multimedia/vehiculos/` y bloquea rutas privadas en producción.
  - [`src/pages/sitemap.xml.ts`](../../src/pages/sitemap.xml.ts): Endpoint dinámico perimetral con `lastmod` reales e Image Sitemap (`<image:image>`), sin URLs redirigidas ni páginas vacías.

---

## 3. Guía Rápida de Implementación en Páginas Astro

```astro
---
// src/pages/mi-seccion/ejemplo.astro
import LayoutApp from '@/layouts/LayoutApp.astro';
import { buildBreadcrumbSchema } from '@/lib/seo';

const breadcrumb = buildBreadcrumbSchema(
  [
    { name: 'Inicio', path: '/' },
    { name: 'Ejemplo', path: '/mi-seccion/ejemplo' },
  ],
  'https://flotax.innovaweb.pro'
);
---

<LayoutApp
  title="Título Específico (40-60 caracteres) | FlotaX"
  description="Descripción redactada para humanos con gancho comercial y palabras clave relevantes del vehículo o patio (120-160 caracteres)."
  canonicalUrl="https://flotax.innovaweb.pro/mi-seccion/ejemplo"
  ogImage="/images/landing/hero-vehicle.webp"
  ogType="website"
  structuredData={breadcrumb}
>
  <main class="w-full">
    <h1 class="font-display text-2xl font-black text-[#111827]">Encabezado Principal Único</h1>
    <!-- Contenido semántico -->
  </main>
</LayoutApp>
```

---

## 4. Verificación Obligatoria de Cumplimiento

Antes de dar por concluida cualquier tarea que afecte rutas, layouts o marcado visual:
1. `pnpm check`: Confirmar 0 errores, 0 warnings y 0 hints de TypeScript/Astro.
2. `pnpm test` y `pnpm audit:seo`: Confirmar todas las pruebas SEO y auditoría estática en verde.
3. `pnpm build`: Confirmar que los endpoints `robots.txt.ts`, `sitemap.xml.ts` y rutas programáticas compilan para Cloudflare Workers.
4. Auditoría Lighthouse SEO: La puntuación debe mantenerse estrictamente en **100/100**.
