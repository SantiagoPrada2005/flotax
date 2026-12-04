import type { RolSistema } from './rbac';
import type { Permiso } from './permisos';
import type { AppDb } from '@/lib/db';
import type { KVNamespace } from '@cloudflare/workers-types';
import { miembrosLocal, localesAlquiler } from '@/db/schema';
import { eq, and } from 'drizzle-orm';

const TTL_CACHE_LOCAL_ACTIVO_SEG = 60;
const PREFIJO_CACHE_LOCAL_ACTIVO = 'flotax:session:local:';

export interface LocalActivoSesion {
  id: string;
  nombre: string;
  slug: string;
  ciudad?: string | null | undefined;
  direccion?: string | null | undefined;
  latitud?: number | null | undefined;
  longitud?: number | null | undefined;
  telefono?: string | null | undefined;
  rol: RolSistema;
  esDueno: boolean;
  onboardingCompletado: boolean;
  permisosConcedidos?: readonly Permiso[] | undefined;
  permisosRevocados?: readonly Permiso[] | undefined;
}

export interface UsuarioSesion {
  id: string;
  nombre: string;
  correo: string;
  telefono: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  esSuperAdmin: boolean;
  activo: boolean;
  localOrigenId: string | null;
  imagen: string | null;

  // Local en el que está interactuando en la sesión actual
  localActivo: LocalActivoSesion | null;
}

// Tipo de retrocompatibilidad
export type UsuarioAutenticado = {
  id: string;
  nombre: string;
  correo: string;
  rol: RolSistema;
  activo: boolean;
  localActivo?: LocalActivoSesion | null;
};

/**
 * Aserción para asegurar que existe un usuario autenticado.
 */
export function assertUsuarioAutenticado(
  usuario: UsuarioSesion | null
): asserts usuario is UsuarioSesion {
  if (!usuario) {
    throw new Error('Usuario no autenticado');
  }
  if (!usuario.activo) {
    throw new Error('Cuenta de usuario inactiva o suspendida');
  }
}

/**
 * Aserción para asegurar que el usuario tiene un local activo seleccionado
 * (Obligatorio para empleados y dueños).
 */
export function assertLocalActivo(
  usuario: UsuarioSesion
): asserts usuario is UsuarioSesion & { localActivo: LocalActivoSesion } {
  if (!usuario.localActivo) {
    throw new Error('Debe seleccionar un local de alquiler activo para operar');
  }
}

function claveCacheLocalUsuario(usuarioId: string): string {
  return `${PREFIJO_CACHE_LOCAL_ACTIVO}${usuarioId}`;
}

function claveVarianteLocal(
  localIdSolicitado?: string | null,
  localOrigenId?: string | null
): string {
  return `${localIdSolicitado?.trim() || '_'}|${localOrigenId?.trim() || '_'}`;
}

function esRegistroLocalActivoCacheado(
  valor: unknown
): valor is Record<string, LocalActivoSesion | null> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function esEntradaLocalValida(
  entrada: unknown
): entrada is LocalActivoSesion | null {
  if (entrada === null) return true;
  if (typeof entrada !== 'object' || entrada === undefined) return false;
  return (
    'id' in entrada &&
    typeof entrada.id === 'string' &&
    'nombre' in entrada &&
    typeof entrada.nombre === 'string' &&
    'slug' in entrada &&
    typeof entrada.slug === 'string' &&
    'rol' in entrada &&
    typeof entrada.rol === 'string'
  );
}

/**
 * Invalida todas las variantes cacheadas de local activo para un usuario en KV.
 */
export async function invalidarCacheLocalActivo(
  kv: KVNamespace | undefined,
  usuarioId: string
): Promise<void> {
  if (!kv || !usuarioId) return;
  try {
    await kv.delete(claveCacheLocalUsuario(usuarioId));
  } catch {
    // Best-effort: nunca interrumpir la mutación por un fallo transitorio de KV
  }
}

async function resolveLocalActivoSinCache(
  db: AppDb,
  usuarioId: string,
  localOrigenId?: string | null,
  localIdSolicitado?: string | null
): Promise<LocalActivoSesion | null> {
  // 1. Verificar si el usuario es miembro del local solicitado
  if (localIdSolicitado) {
    const miembroSolicitado = await db
      .select({
        localId: localesAlquiler.id,
        nombreLocal: localesAlquiler.nombre,
        slugLocal: localesAlquiler.slug,
        ciudadLocal: localesAlquiler.ciudad,
        direccionLocal: localesAlquiler.direccion,
        latitudLocal: localesAlquiler.latitud,
        longitudLocal: localesAlquiler.longitud,
        telefonoLocal: localesAlquiler.telefono,
        rol: miembrosLocal.rol,
        duenoId: localesAlquiler.duenoId,
        localActivo: localesAlquiler.activo,
        onboardingCompletado: miembrosLocal.onboardingCompletado,
      })
      .from(miembrosLocal)
      .innerJoin(localesAlquiler, eq(miembrosLocal.localId, localesAlquiler.id))
      .where(
        and(
          eq(miembrosLocal.usuarioId, usuarioId),
          eq(miembrosLocal.localId, localIdSolicitado),
          eq(miembrosLocal.activo, true)
        )
      )
      .limit(1);

    const match = miembroSolicitado[0];
    if (match && match.localActivo) {
      return {
        id: match.localId,
        nombre: match.nombreLocal,
        slug: match.slugLocal,
        ciudad: match.ciudadLocal,
        direccion: match.direccionLocal,
        latitud: match.latitudLocal,
        longitud: match.longitudLocal,
        telefono: match.telefonoLocal,
        rol: match.rol,
        esDueno: match.duenoId === usuarioId,
        onboardingCompletado: Boolean(match.onboardingCompletado),
      };
    }
  }

  // 2. Asignar el primer local activo del que sea miembro
  const primerLocal = await db
    .select({
      localId: localesAlquiler.id,
      nombreLocal: localesAlquiler.nombre,
      slugLocal: localesAlquiler.slug,
      ciudadLocal: localesAlquiler.ciudad,
      direccionLocal: localesAlquiler.direccion,
      latitudLocal: localesAlquiler.latitud,
      longitudLocal: localesAlquiler.longitud,
      telefonoLocal: localesAlquiler.telefono,
      rol: miembrosLocal.rol,
      duenoId: localesAlquiler.duenoId,
      localActivo: localesAlquiler.activo,
      onboardingCompletado: miembrosLocal.onboardingCompletado,
    })
    .from(miembrosLocal)
    .innerJoin(localesAlquiler, eq(miembrosLocal.localId, localesAlquiler.id))
    .where(
      and(
        eq(miembrosLocal.usuarioId, usuarioId),
        eq(miembrosLocal.activo, true)
      )
    )
    .limit(1);

  const primerMatch = primerLocal[0];
  if (primerMatch && primerMatch.localActivo) {
    return {
      id: primerMatch.localId,
      nombre: primerMatch.nombreLocal,
      slug: primerMatch.slugLocal,
      ciudad: primerMatch.ciudadLocal,
      direccion: primerMatch.direccionLocal,
      latitud: primerMatch.latitudLocal,
      longitud: primerMatch.longitudLocal,
      telefono: primerMatch.telefonoLocal,
      rol: primerMatch.rol,
      esDueno: primerMatch.duenoId === usuarioId,
      onboardingCompletado: Boolean(primerMatch.onboardingCompletado),
    };
  }

  // 3. Si no es trabajador ni dueño, verificar local de origen como cliente
  if (localOrigenId) {
    const localOrigen = await db
      .select({
        id: localesAlquiler.id,
        nombre: localesAlquiler.nombre,
        slug: localesAlquiler.slug,
        ciudad: localesAlquiler.ciudad,
        direccion: localesAlquiler.direccion,
        latitud: localesAlquiler.latitud,
        longitud: localesAlquiler.longitud,
        telefono: localesAlquiler.telefono,
        duenoId: localesAlquiler.duenoId,
        activo: localesAlquiler.activo,
      })
      .from(localesAlquiler)
      .where(eq(localesAlquiler.id, localOrigenId))
      .limit(1);

    const matchOrigen = localOrigen[0];
    if (matchOrigen && matchOrigen.activo) {
      return {
        id: matchOrigen.id,
        nombre: matchOrigen.nombre,
        slug: matchOrigen.slug,
        ciudad: matchOrigen.ciudad,
        direccion: matchOrigen.direccion,
        latitud: matchOrigen.latitud,
        longitud: matchOrigen.longitud,
        telefono: matchOrigen.telefono,
        rol: 'USUARIO',
        esDueno: false,
        onboardingCompletado: true, // Clientes no requieren inducción operativa de patio
      };
    }
  }

  return null;
}

/**
 * Resuelve el local activo de la sesión actual de un usuario con caché corta en KV (60 s).
 * Prioridad:
 * 1. Local explícitamente solicitado (cookie o header) si el usuario es miembro activo.
 * 2. Primer local activo donde el usuario sea miembro activo (empleado/dueño).
 * 3. Local de origen asignado al usuario si opera como cliente (rol USUARIO).
 */
export async function resolveLocalActivo(
  db: AppDb,
  usuarioId: string,
  localOrigenId?: string | null,
  localIdSolicitado?: string | null,
  kv?: KVNamespace
): Promise<LocalActivoSesion | null> {
  const variante = claveVarianteLocal(localIdSolicitado, localOrigenId);
  const claveKv = claveCacheLocalUsuario(usuarioId);
  let mapaPrevio: Record<string, LocalActivoSesion | null> = {};

  if (kv) {
    try {
      const crudo = await kv.get(claveKv);
      if (crudo) {
        const parsed: unknown = JSON.parse(crudo);
        if (esRegistroLocalActivoCacheado(parsed)) {
          mapaPrevio = parsed;
          if (Object.prototype.hasOwnProperty.call(parsed, variante)) {
            const cached = parsed[variante];
            if (esEntradaLocalValida(cached)) {
              return cached;
            }
          }
        }
      }
    } catch {
      // Continuar hacia D1 ante fallo de lectura/parseo KV
    }
  }

  const resuelto = await resolveLocalActivoSinCache(
    db,
    usuarioId,
    localOrigenId,
    localIdSolicitado
  );

  if (kv) {
    try {
      const siguienteMapa: Record<string, LocalActivoSesion | null> = {
        ...mapaPrevio,
        [variante]: resuelto,
      };
      await kv.put(claveKv, JSON.stringify(siguienteMapa), {
        expirationTtl: TTL_CACHE_LOCAL_ACTIVO_SEG,
      });
    } catch {
      // Best-effort: no bloquear si KV falla en escritura
    }
  }

  return resuelto;
}

/**
 * Resumen de una membresía activa de un colaborador para el selector multi-sede.
 */
export interface MembresiaLocalResumen {
  localId: string;
  nombreLocal: string;
  slugLocal: string;
  rol: RolSistema;
  esDueno: boolean;
  onboardingCompletado: boolean;
}

/**
 * Retorna todos los locales activos donde el usuario es miembro activo.
 * Usado por el selector rápido de sedes en la barra superior operativa.
 */
export async function obtenerLocalesMembresia(
  db: AppDb,
  usuarioId: string
): Promise<MembresiaLocalResumen[]> {
  const miembros = await db
    .select({
      localId: localesAlquiler.id,
      nombreLocal: localesAlquiler.nombre,
      slugLocal: localesAlquiler.slug,
      rol: miembrosLocal.rol,
      duenoId: localesAlquiler.duenoId,
      onboardingCompletado: miembrosLocal.onboardingCompletado,
      localActivo: localesAlquiler.activo,
    })
    .from(miembrosLocal)
    .innerJoin(localesAlquiler, eq(miembrosLocal.localId, localesAlquiler.id))
    .where(
      and(
        eq(miembrosLocal.usuarioId, usuarioId),
        eq(miembrosLocal.activo, true),
        eq(localesAlquiler.activo, true)
      )
    );

  return miembros.map((m) => ({
    localId: m.localId,
    nombreLocal: m.nombreLocal,
    slugLocal: m.slugLocal,
    rol: m.rol,
    esDueno: m.duenoId === usuarioId,
    onboardingCompletado: Boolean(m.onboardingCompletado),
  }));
}

/**
 * Marca como completada la inducción operativa inicial de un miembro de patio.
 */
export async function completarOnboardingOperativo(
  db: AppDb,
  usuarioId: string,
  localId: string
): Promise<void> {
  await db
    .update(miembrosLocal)
    .set({ onboardingCompletado: true })
    .where(
      and(
        eq(miembrosLocal.usuarioId, usuarioId),
        eq(miembrosLocal.localId, localId)
      )
    );
}

