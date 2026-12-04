import { defineMiddleware } from 'astro:middleware';
import { createAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { resolveLocalActivo } from '@/lib/auth/session';
import {
  COOKIE_PORTAL_MODO,
  COOKIE_PORTAL_OPTIONS,
  esUsuarioPersonal,
  resolverModoPortalInicial,
  evaluarRedireccionModoPortal,
} from '@/lib/auth/portal-modo';
import {
  COOKIE_LOCAL_CAPTACION,
  LOCAL_CANONICO_DEFECTO,
  obtenerLocalPorSlugOId,
  registrarCaptacionClienteEnLocal,
} from '@/lib/flota/locales-captacion';
import { getLogger } from '@/lib/logger';
import { aplicarPoliticaCacheHtml } from '@/lib/pwa/cache-policy';
import { esEntornoIndexable, esRutaPrivadaNoIndex } from '@/lib/seo/config';
import { env } from 'cloudflare:workers';
import { esRutaDetalleConTokenPublico } from '@/lib/auth';

const ADMIN_PREFIX = '/admin';

const CLIENT_PROTECTED_PREFIXES = [
  '/reservas',
  '/perfil',
  '/notificaciones',
];

function isAdminRoute(pathname: string): boolean {
  return pathname === ADMIN_PREFIX || pathname.startsWith(`${ADMIN_PREFIX}/`);
}

function isProtectedRoute(pathname: string): boolean {
  return isAdminRoute(pathname) || CLIENT_PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

const AUTH_PAGES = ['/login', '/registro'];

interface CacheStorageConDefault extends CacheStorage {
  readonly default?: Cache;
}

const RUTAS_EDGE_CACHE_EXACTAS: ReadonlySet<string> = new Set([
  '/',
  '/para-patios',
  '/requisitos',
  '/preguntas-frecuentes',
  '/privacidad',
  '/terminos',
  '/sedes',
]);

function esRutaCacheableEdgeSeo(pathname: string): boolean {
  const normalizada = pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';
  return RUTAS_EDGE_CACHE_EXACTAS.has(normalizada) || normalizada.startsWith('/alquiler/');
}

function obtenerEdgeCacheSeo(): Cache | null {
  if (typeof caches === 'undefined') return null;
  const storage: CacheStorageConDefault = caches;
  return storage.default ?? null;
}

function esPeticionAnonimaCacheableSeo(context: Parameters<Parameters<typeof defineMiddleware>[0]>[0]): boolean {
  if (!import.meta.env.PROD) return false;
  if (context.request.method !== 'GET') return false;
  if (context.url.search !== '') return false;
  if (!esEntornoIndexable(context.url, env.APP_ENV)) return false;
  if (!esRutaCacheableEdgeSeo(context.url.pathname)) return false;
  if (context.request.headers.get('sec-ch-prefers-color-scheme') === 'dark') return false;

  const cookieHeader = context.request.headers.get('cookie') ?? '';
  if (
    cookieHeader.includes('better-auth.session_token') ||
    cookieHeader.includes('movix_local_captacion') ||
    cookieHeader.includes('movix_local_activo') ||
    cookieHeader.includes('flotax_theme') ||
    cookieHeader.includes('flotax_lang')
  ) {
    return false;
  }

  return true;
}

function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.some(
    (page) => pathname === page || pathname.startsWith(`${page}/`)
  );
}

export const onRequest = defineMiddleware(async (context, next) => {
  // 1. Inicializar logger contextual y estados de sesión en locals como seguros y tipados
  const requestId = context.request.headers.get('cf-ray') || crypto.randomUUID();
  const cfData = (context.request as unknown as { cf?: { colo?: string } }).cf;

  const baseLogger = getLogger(env, {
    requestId,
    path: context.url.pathname,
    method: context.request.method,
    colocation: cfData?.colo,
  });

  context.locals.logger = baseLogger;
  context.locals.user = null;
  context.locals.session = null;
  context.locals.usuario = null;
  context.locals.localCaptacion = null;
  context.locals.modoPortal = 'CLIENTE';

  const aplicarCabecerasRobots = (response: Response): void => {
    if (
      !esEntornoIndexable(context.url, env.APP_ENV) ||
      esRutaPrivadaNoIndex(context.url.pathname)
    ) {
      response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
  };

  const redirigir = (destino: string): Response => {
    const response = context.redirect(destino);
    response.headers.set('Cache-Control', 'no-store');
    aplicarCabecerasRobots(response);
    return response;
  };

  const servir = async (): Promise<Response> => {
    const response = await next();
    aplicarPoliticaCacheHtml(
      response,
      context.url.pathname,
      import.meta.env.PROD ? 'produccion' : 'desarrollo'
    );
    aplicarCabecerasRobots(response);

    if (
      edgeCacheSeo &&
      edgeCacheKey &&
      response.status === 200 &&
      (response.headers.get('content-type') ?? '').toLowerCase().includes('text/html') &&
      !response.headers.has('Set-Cookie')
    ) {
      response.headers.set(
        'Cache-Control',
        'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
      );
      try {
        await edgeCacheSeo.put(edgeCacheKey, response.clone());
      } catch {
        // Mejor esfuerzo: no fallar si Cache API rechaza escritura
      }
    }

    return response;
  };

  // 2. Omitir peticiones de assets internos de Astro, favicons o artefactos estáticos de PWA
  if (
    context.url.pathname.startsWith('/_astro') ||
    context.url.pathname.startsWith('/favicon') ||
    context.url.pathname.startsWith('/icons/') ||
    context.url.pathname.startsWith('/instructions/') ||
    context.url.pathname.startsWith('/fonts/') ||
    context.url.pathname.startsWith('/images/') ||
    context.url.pathname.startsWith('/api/multimedia/vehiculos/') ||
    context.url.pathname === '/manifest.webmanifest' ||
    context.url.pathname === '/sw.js' ||
    context.url.pathname === '/apple-touch-icon.png' ||
    context.url.pathname === '/robots.txt' ||
    context.url.pathname === '/sitemap.xml' ||
    context.url.pathname === '/llms.txt'
  ) {
    return await next();
  }

  // 3. Si la petición está dirigida a las rutas internas de Better Auth (/api/auth/*),
  // delegar directamente a su handler para procesar sign-in, OTP, callbacks, etc.
  if (context.url.pathname.startsWith('/api/auth')) {
    return await next();
  }

  // 3.1 Caché perimetral Cloudflare para visitantes anónimos y rastreadores en páginas públicas SEO
  const usarEdgeCacheSeo = esPeticionAnonimaCacheableSeo(context);
  const edgeCacheSeo = usarEdgeCacheSeo ? obtenerEdgeCacheSeo() : null;
  const edgeCacheKey =
    edgeCacheSeo !== null
      ? new Request(new URL(context.url.pathname, context.url.origin).toString(), {
          method: 'GET',
        })
      : null;

  if (edgeCacheSeo && edgeCacheKey) {
    try {
      const cachedHtml = await edgeCacheSeo.match(edgeCacheKey);
      if (cachedHtml) {
        return cachedHtml;
      }
    } catch {
      // Continuar con renderizado SSR si Cache API no está disponible
    }
  }

  // Resolver cookie de captación perimetral incluso si D1 no está presente (entorno memoria)
  const cookieCaptacion = context.cookies.get(COOKIE_LOCAL_CAPTACION)?.value;
  const d1 = env.DB;
  const dbInstance = d1 ? getDb(d1) : undefined;

  if (cookieCaptacion) {
    context.locals.localCaptacion = await obtenerLocalPorSlugOId(
      cookieCaptacion,
      dbInstance
    );
  }

  // 4. Si no hay binding de base de datos D1 en runtime, evaluar protección y continuar
  if (!d1) {
    if (isProtectedRoute(context.url.pathname)) {
      return redirigir('/login');
    }
    return await servir();
  }

  const cookieHeader = context.request.headers.get('cookie') ?? '';
  const tieneCookieSesion = cookieHeader.includes('better-auth.session_token');

  if (tieneCookieSesion) {
    try {
      const originHeader = context.request.headers.get('origin');
      const requestOrigin =
        (originHeader && !originHeader.includes('google.com') ? originHeader : undefined) ||
        context.url.origin;

      const auth = createAuth(d1, env, {
        baseURL: requestOrigin,
        trustedOrigins: requestOrigin ? [requestOrigin] : [],
      });
      const sessionData = await auth.api.getSession({
        headers: context.request.headers,
      });

      if (sessionData?.user && sessionData?.session) {
        const rawUser = sessionData.user;

        // Solo hidratar sesión activa si el usuario no se encuentra suspendido
        if (rawUser.activo !== false) {
          context.locals.user = rawUser;
          context.locals.session = sessionData.session;

          // 5. Resolver contexto de negocio perimetral (local activo y roles RBAC)
          const db = getDb(d1);
          const localIdSolicitado =
            context.cookies.get('movix_local_activo')?.value ||
            context.request.headers.get('x-local-id');

          const localActivo = await resolveLocalActivo(
            db,
            rawUser.id,
            rawUser.localOrigenId,
            localIdSolicitado,
            env.SESSION
          );

          // Vincular captación en D1 solo cuando aún no está vinculada al mismo local
          if (
            context.locals.localCaptacion &&
            rawUser.localOrigenId !== context.locals.localCaptacion.id
          ) {
            await registrarCaptacionClienteEnLocal(
              db,
              rawUser.id,
              context.locals.localCaptacion.id
            );
          } else if (!context.locals.localCaptacion && rawUser.localOrigenId) {
            if (localActivo && localActivo.id === rawUser.localOrigenId) {
              context.locals.localCaptacion = {
                id: localActivo.id,
                nombre: localActivo.nombre,
                slug: localActivo.slug,
                ciudad: localActivo.ciudad ?? LOCAL_CANONICO_DEFECTO.ciudad,
                direccion: localActivo.direccion ?? null,
                latitud: localActivo.latitud ?? LOCAL_CANONICO_DEFECTO.latitud,
                longitud: localActivo.longitud ?? LOCAL_CANONICO_DEFECTO.longitud,
                telefono: localActivo.telefono ?? null,
              };
            } else {
              // Si no tenía la cookie pero ya fue captado antes en D1, restaurar su perímetro
              const localOrigen = await obtenerLocalPorSlugOId(
                rawUser.localOrigenId,
                db
              );
              if (localOrigen) {
                context.locals.localCaptacion = localOrigen;
              }
            }
          }

          // 6. Hidratar modelo de dominio FlotaX en locals
          context.locals.usuario = {
            id: rawUser.id,
            nombre: rawUser.name,
            correo: rawUser.email,
            telefono: rawUser.telefono ?? null,
            tipoDocumento: rawUser.tipoDocumento ?? null,
            numeroDocumento: rawUser.numeroDocumento ?? null,
            esSuperAdmin: Boolean(rawUser.esSuperAdmin),
            activo: rawUser.activo !== undefined ? Boolean(rawUser.activo) : true,
            localOrigenId:
              rawUser.localOrigenId ?? context.locals.localCaptacion?.id ?? null,
            imagen: rawUser.image ?? null,
            localActivo,
          };

          const tieneRolPatio = Boolean(localActivo && localActivo.rol !== 'USUARIO');
          const esSuperAdmin = Boolean(rawUser.esSuperAdmin);
          const esPersonal = esUsuarioPersonal(context.locals.usuario);
          const cookieModo = context.cookies.get(COOKIE_PORTAL_MODO)?.value;

          context.locals.modoPortal = resolverModoPortalInicial(
            { esSuperAdmin, tieneRolPatio },
            cookieModo
          );

          if (esPersonal && !cookieModo) {
            context.cookies.set(
              COOKIE_PORTAL_MODO,
              context.locals.modoPortal,
              COOKIE_PORTAL_OPTIONS
            );
          }

          // 7. Enriquecer el logger de locals con el contexto del usuario autenticado
          context.locals.logger = baseLogger.withContext({
            userId: rawUser.id,
            localId: localActivo?.id ?? context.locals.localCaptacion?.id,
          });
        }
      }
    } catch (error) {
      await baseLogger.error('Error al resolver sesión o roles en middleware', error, {
        module: 'middleware-auth',
      });
      context.locals.user = null;
      context.locals.session = null;
      context.locals.usuario = null;
      context.locals.modoPortal = 'CLIENTE';
    }
  }

  // 8. Control de acceso perimetral y redirección de rutas
  const pathname = context.url.pathname;
  const user = context.locals.user;
  const usuario = context.locals.usuario;

  // Acceso sin autenticación a cualquier ruta protegida
  const esInvitadoConToken = esRutaDetalleConTokenPublico(
    pathname,
    context.url.searchParams
  );
  if (isProtectedRoute(pathname) && !user && !esInvitadoConToken) {
    const returnTo = encodeURIComponent(pathname + context.url.search);
    return redirigir(`/login?redirect=${returnTo}`);
  }

  // Protección RBAC estricta para el entorno operativo (/admin/**)
  if (isAdminRoute(pathname)) {
    if (!usuario) {
      const returnTo = encodeURIComponent(pathname + context.url.search);
      return redirigir(`/login?redirect=${returnTo}`);
    }

    const esPersonal = esUsuarioPersonal(usuario);

    if (!esPersonal) {
      // Permitir acceso si se encuentra en onboarding para crear su propio patio o unirse con código
      if (pathname.startsWith('/admin/onboarding')) {
        return await servir();
      }

      context.locals.logger.warn(
        'Intento de acceso a ruta administrativa por usuario sin rol de patio',
        { userId: usuario.id, path: pathname }
      );
      return redirigir('/catalogo');
    }

    context.locals.modoPortal = 'ADMIN';
    if (context.cookies.get(COOKIE_PORTAL_MODO)?.value !== 'ADMIN') {
      context.cookies.set(COOKIE_PORTAL_MODO, 'ADMIN', COOKIE_PORTAL_OPTIONS);
    }

    // Si tiene inducción pendiente en este local, forzar paso por /admin/onboarding
    const requiereOnboarding =
      !usuario.esSuperAdmin &&
      usuario.localActivo &&
      !usuario.localActivo.onboardingCompletado;

    if (requiereOnboarding && !pathname.startsWith('/admin/onboarding')) {
      return redirigir('/admin/onboarding');
    }

    if (
      !requiereOnboarding &&
      pathname.startsWith('/admin/onboarding') &&
      context.url.searchParams.get('modo') !== 'crear'
    ) {
      return redirigir('/admin');
    }
  }

  // Blindaje perimetral de rutas de cliente (/reservas, /reservas/[codigo]) cuando el operador está en modo ADMIN
  // Excepción: si viene con ?token=... desde el flujo de reserva de cliente (esInvitadoConToken),
  // mantener la vista de cliente (/reservas/[codigo]) para que no salte al panel de administrador.
  if (esInvitadoConToken) {
    context.locals.modoPortal = 'CLIENTE';
  } else if (usuario) {
    const esPersonal = esUsuarioPersonal(usuario);
    const destinoRedireccion = evaluarRedireccionModoPortal(
      pathname,
      context.locals.modoPortal,
      esPersonal
    );
    if (destinoRedireccion) {
      return redirigir(destinoRedireccion);
    }
  }

  // Redirección inteligente si ya tiene sesión activa e intenta visitar /login o /registro
  if (isAuthPage(pathname) && user) {
    return redirigir(
      context.locals.modoPortal === 'ADMIN' ? '/admin' : '/catalogo'
    );
  }

  try {
    return await servir();
  } catch (pipelineError) {
    await context.locals.logger.fatal(
      'Falla no controlada en el pipeline de ejecución de la petición',
      pipelineError,
      { module: 'pipeline-unhandled' }
    );
    throw pipelineError;
  }
});