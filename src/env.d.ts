/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** Usuario autenticado de Better Auth con campos personalizados */
    user: import('./lib/auth').BetterAuthUser | null;
    /** Sesión activa estándar de Better Auth */
    session: import('./lib/auth').BetterAuthSessionData | null;
    /** Usuario autenticado con local activo y permisos RBAC */
    usuario: import('./lib/auth/session').UsuarioSesion | null;
    /** Modo de portal activo: CLIENTE (experiencia arrendatario) o ADMIN (operación de patio) */
    modoPortal: import('./lib/auth/portal-modo').ModoPortal;
    /** Contexto del local cautivo cuando el cliente ingresa por un link exclusivo (/c/[slug]) */
    localCaptacion: import('./lib/flota/locales-captacion').LocalPublicoContexto | null;
    /** Instancia tipada del Logger contextual de la petición */
    logger: import('./lib/logger').ILogger;
  }
}

declare module 'cloudflare:workers' {
  interface Env {
    DB: import('@cloudflare/workers-types').D1Database;
    SESSION?: import('@cloudflare/workers-types').KVNamespace;
    BUCKET_MULTIMEDIA: import('@cloudflare/workers-types').R2Bucket;
    EMAIL?: import('@cloudflare/workers-types').SendEmail;
    EMAIL_DEFAULT_FROM?: string;
    EMAIL_AUTH_FROM?: string;
    EMAIL_ALERTS_FROM?: string;
    ALERT_DEVELOPER_EMAILS?: string;
    APP_ENV?: string;
    /** Modo de la purga diaria de evidencia: 'simulacion' (solo log) o 'real' (borra en R2/D1) */
    RETENCION_MODO?: string;
    RETENCION_MODO?: string;
    BETTER_AUTH_URL?: string;
    BETTER_AUTH_SECRET?: string;
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    /** Token público Mapbox (pk.*) restringido por dominio para renderizado GL JS en cliente */
    MAPBOX_PUBLIC_TOKEN?: string;
    /** Token privado Mapbox (sk.* o restringido servidor) solo para Cloudflare Workers */
    MAPBOX_SECRET_TOKEN?: string;
    /** Tope diario de solicitudes de geocodificación/autocompletado (default: 2500) */
    MAPBOX_DAILY_GEOCODE_LIMIT?: string;
    /** Modo de ejecución del cron de retención ('simulacion' | 'real') */
    RETENCION_MODO?: string;
    /** Token opcional de verificación de propiedad en Google Search Console */
    GSC_SITE_VERIFICATION?: string;
    [key: string]: unknown;
  }

  export const env: Env;
}