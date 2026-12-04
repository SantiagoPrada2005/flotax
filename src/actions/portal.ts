import { defineAction, ActionError } from 'astro:actions';
import { marcarRevisionNavegacion } from '@/lib/pwa/revision';
import { z } from 'zod';
import { env } from 'cloudflare:workers';
import { getDb } from '@/lib/db';
import {
  requireAuth,
  requireLocalAuth,
  PERMISOS,
} from '@/lib/auth';
import {
  obtenerLocalesMembresia,
  completarOnboardingOperativo,
  invalidarCacheLocalActivo,
} from '@/lib/auth/session';
import {
  COOKIE_PORTAL_MODO,
  COOKIE_PORTAL_OPTIONS,
} from '@/lib/auth/portal-modo';

/**
 * Conmuta explícitamente entre el Portal de Cliente y el Portal Operativo de Patio.
 * Persiste la preferencia en cookie segura y valida membresías en D1.
 */
export const cambiarModoPortal = defineAction({
  input: z.object({
    modo: z.enum(['CLIENTE', 'ADMIN']),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireAuth(context);

    if (input.modo === 'CLIENTE') {
      context.cookies.set(COOKIE_PORTAL_MODO, 'CLIENTE', COOKIE_PORTAL_OPTIONS);
      await invalidarCacheLocalActivo(env.SESSION, usuario.id);
      return {
        ok: true,
        modo: 'CLIENTE',
        rutaDestino: '/catalogo',
        onboardingPendiente: false,
      };
    }

    // Modo ADMIN / OPERATIVO
    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    const db = getDb(env.DB);

    if (usuario.esSuperAdmin) {
      context.cookies.set(COOKIE_PORTAL_MODO, 'ADMIN', COOKIE_PORTAL_OPTIONS);
      await invalidarCacheLocalActivo(env.SESSION, usuario.id);
      return {
        ok: true,
        modo: 'ADMIN',
        rutaDestino: '/admin',
        onboardingPendiente: false,
      };
    }

    const membresias = await obtenerLocalesMembresia(db, usuario.id);

    const primerSede = membresias[0];
    if (!primerSede) {
      throw new ActionError({
        code: 'FORBIDDEN',
        message: 'No posees membresías operativas activas en ningún patio de alquiler.',
      });
    }

    // Resolver sede activa: si la actual es válida, mantenerla; si no, seleccionar la primera
    const sedeActualValida = membresias.find(
      (m) => m.localId === usuario.localActivo?.id
    );
    const sedeSeleccionada = sedeActualValida ?? primerSede;

    context.cookies.set(COOKIE_PORTAL_MODO, 'ADMIN', COOKIE_PORTAL_OPTIONS);
    context.cookies.set(
      'movix_local_activo',
      sedeSeleccionada.localId,
      COOKIE_PORTAL_OPTIONS
    );

    const onboardingPendiente = !sedeSeleccionada.onboardingCompletado;
    const rutaDestino = onboardingPendiente ? '/admin/onboarding' : '/admin';
    await invalidarCacheLocalActivo(env.SESSION, usuario.id);

    return {
      ok: true,
      modo: 'ADMIN',
      rutaDestino,
      onboardingPendiente,
      localActivoId: sedeSeleccionada.localId,
    };
  },
});

/**
 * Conmuta la sede de trabajo activa en una experiencia multi-patio.
 */
export const conmutarLocalActivo = defineAction({
  input: z.object({
    localId: z.string().min(1, { error: 'El identificador del local es obligatorio' }),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireAuth(context);

    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    const db = getDb(env.DB);
    const membresias = await obtenerLocalesMembresia(db, usuario.id);

    const membresiaDestino = membresias.find(
      (m) => m.localId === input.localId
    );

    if (!usuario.esSuperAdmin && !membresiaDestino) {
      throw new ActionError({
        code: 'FORBIDDEN',
        message: 'No tienes autorización para operar en la sede seleccionada.',
      });
    }

    context.cookies.set('movix_local_activo', input.localId, COOKIE_PORTAL_OPTIONS);

    const onboardingPendiente = Boolean(
      membresiaDestino && !membresiaDestino.onboardingCompletado
    );
    const rutaDestino = onboardingPendiente ? '/admin/onboarding' : '/admin';
    await invalidarCacheLocalActivo(env.SESSION, usuario.id);

    return {
      ok: true,
      localId: input.localId,
      onboardingPendiente,
      rutaDestino,
    };
  },
});

import { eq } from 'drizzle-orm';
import { localesAlquiler, miembrosLocal, politicasLocal } from '@/db/schema';
import {
  registrarLocalEnMemoria,
  actualizarConfigCatalogoLocal,
  asegurarConfiguracionBaseLocal,
} from '@/lib/flota/locales-captacion';
import {
  POLITICA_OPERATIVA_DEFECTO,
  REGEX_HORA_OPERATIVA,
  esRangoHorarioOperativoValido,
  normalizarPoliticaOperativaLocal,
} from '@/lib/flota/politicas-local';

function generarSlug(nombre: string): string {
  const base = nombre
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const sufijo = crypto.randomUUID().substring(0, 5);
  return `${base || 'patio'}-${sufijo}`;
}

/**
 * Registra la finalización de la inducción inicial del operador en patio.
 */
export const finalizarOnboardingOperativo = defineAction({
  handler: async (_input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireLocalAuth(context);

    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    const db = getDb(env.DB);
    await completarOnboardingOperativo(db, usuario.id, usuario.localActivo.id);
    await invalidarCacheLocalActivo(env.SESSION, usuario.id);

    return {
      ok: true,
      rutaDestino: '/admin',
    };
  },
});

/**
 * Crea un nuevo patio/sede de alquiler donde el usuario se convierte en DUENO.
 * Permite a cualquier cliente ofrecer sus vehículos de manera libre a otros usuarios.
 */
export const crearPatioOperativo = defineAction({
  input: z.object({
    nombre: z.string().min(3, { error: 'El nombre del negocio debe tener al menos 3 caracteres' }),
    ciudad: z.string().min(2, { error: 'La ciudad es obligatoria' }),
    direccion: z.string().optional(),
    telefono: z.string().optional(),
    abonoMinimoPct: z
      .number()
      .int({ error: 'El porcentaje de abono debe ser un número entero' })
      .min(0, { error: 'El porcentaje mínimo de abono es 0%' })
      .max(100, { error: 'El porcentaje máximo de abono es 100%' })
      .optional(),
    horaApertura: z
      .string()
      .regex(REGEX_HORA_OPERATIVA, { error: 'La hora de salida debe tener formato HH:MM' })
      .optional(),
    horaCierre: z
      .string()
      .regex(REGEX_HORA_OPERATIVA, { error: 'La hora de entrada debe tener formato HH:MM' })
      .optional(),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireAuth(context);

    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    const abonoMinimoPct = input.abonoMinimoPct ?? POLITICA_OPERATIVA_DEFECTO.abonoMinimoPct;
    const horaApertura = input.horaApertura ?? POLITICA_OPERATIVA_DEFECTO.horaApertura;
    const horaCierre = input.horaCierre ?? POLITICA_OPERATIVA_DEFECTO.horaCierre;

    if (!esRangoHorarioOperativoValido(horaApertura, horaCierre)) {
      throw new ActionError({
        code: 'BAD_REQUEST',
        message: 'La hora de entrada/devolución debe ser posterior a la hora de salida/entrega.',
      });
    }

    const db = getDb(env.DB);
    const localId = crypto.randomUUID();
    const slug = generarSlug(input.nombre);
    const ahora = new Date();

    // 1. Crear local en D1 con el usuario como DUENO
    await db.insert(localesAlquiler).values({
      id: localId,
      nombre: input.nombre.trim(),
      slug,
      ciudad: input.ciudad.trim(),
      direccion: input.direccion?.trim() || null,
      telefono: input.telefono?.trim() || null,
      duenoId: usuario.id,
      activo: true,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });

    // 2. Asociar membresía automática con rol DUENO
    await db.insert(miembrosLocal).values({
      id: crypto.randomUUID(),
      localId,
      usuarioId: usuario.id,
      rol: 'DUENO',
      activo: true,
      onboardingCompletado: true,
      creadoEn: ahora,
    });

    // 3. Crear políticas operativas personalizadas del local (abono y horario)
    await db.insert(politicasLocal).values({
      id: `pol-${localId.slice(0, 24)}`,
      localId,
      abonoMinimoPct,
      coberturaPericialPct: 0,
      horaApertura,
      horaCierre,
      recargoMoraDiariaPct: 200,
      recargoAdminFotomultaPct: 30,
      cargoLavadoEstandar: 45000,
      limiteKmDiario: null,
      cargoKmAdicional: 0,
      municipioContractual: input.ciudad.trim() || 'Medellín, Antioquia',
      creadoEn: ahora,
      actualizadoEn: ahora,
    });

    // Garantizar cuentas financieras operativas sin sobrescribir políticas recién creadas
    await asegurarConfiguracionBaseLocal(db, localId);

    registrarLocalEnMemoria({
      id: localId,
      nombre: input.nombre.trim(),
      slug,
      ciudad: input.ciudad.trim(),
      direccion: input.direccion?.trim() || null,
      latitud: null,
      longitud: null,
      telefono: input.telefono?.trim() || null,
    });

    // 4. Establecer cookies de sesión activas
    context.cookies.set(COOKIE_PORTAL_MODO, 'ADMIN', COOKIE_PORTAL_OPTIONS);
    context.cookies.set('movix_local_activo', localId, COOKIE_PORTAL_OPTIONS);
    await invalidarCacheLocalActivo(env.SESSION, usuario.id);

    return {
      ok: true,
      localId,
      slug,
      nombre: input.nombre.trim(),
      politicaOperativa: {
        abonoMinimoPct,
        horaApertura,
        horaCierre,
      },
      rutaDestino: '/admin',
    };
  },
});

/**
 * Permite al dueño o administrador personalizar el enlace compartible (/c/[slug]),
 * los datos de contacto directo y las políticas operativas (porcentaje de abono y horario).
 */
export const actualizarPerfilCatalogoLocal = defineAction({
  input: z.object({
    slug: z
      .string()
      .min(3, { error: 'El identificador del enlace debe tener al menos 3 caracteres' })
      .max(48, { error: 'El identificador no puede superar 48 caracteres' }),
    nombre: z.string().optional(),
    ciudad: z.string().optional(),
    direccion: z.string().optional(),
    telefono: z.string().optional(),
    abonoMinimoPct: z
      .number()
      .int({ error: 'El porcentaje de abono debe ser un número entero' })
      .min(0, { error: 'El porcentaje mínimo de abono es 0%' })
      .max(100, { error: 'El porcentaje máximo de abono es 100%' })
      .optional(),
    horaApertura: z
      .string()
      .regex(REGEX_HORA_OPERATIVA, { error: 'La hora de salida debe tener formato HH:MM' })
      .optional(),
    horaCierre: z
      .string()
      .regex(REGEX_HORA_OPERATIVA, { error: 'La hora de entrada debe tener formato HH:MM' })
      .optional(),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireLocalAuth(context, PERMISOS.LOCAL_GESTIONAR);
    const localId = usuario.localActivo.id;
    const db = env.DB ? getDb(env.DB) : undefined;

    const actualizaPolitica =
      input.abonoMinimoPct !== undefined ||
      input.horaApertura !== undefined ||
      input.horaCierre !== undefined;

    if (
      actualizaPolitica &&
      input.horaApertura !== undefined &&
      input.horaCierre !== undefined &&
      !esRangoHorarioOperativoValido(input.horaApertura, input.horaCierre)
    ) {
      throw new ActionError({
        code: 'BAD_REQUEST',
        message: 'La hora de entrada/devolución debe ser posterior a la hora de salida/entrega.',
      });
    }

    const resultado = await actualizarConfigCatalogoLocal(
      localId,
      {
        slug: input.slug,
        nombre: input.nombre,
        ciudad: input.ciudad,
        direccion: input.direccion,
        telefono: input.telefono,
      },
      db
    );

    if (!resultado.ok || !resultado.local) {
      throw new ActionError({
        code: 'BAD_REQUEST',
        message: resultado.error || 'No se pudo actualizar el enlace del catálogo.',
      });
    }

    let politicaActualizada = normalizarPoliticaOperativaLocal({
      abonoMinimoPct: input.abonoMinimoPct,
      horaApertura: input.horaApertura,
      horaCierre: input.horaCierre,
    });

    if (db && actualizaPolitica) {
      const ahora = new Date();
      const existentes = await db
        .select({
          id: politicasLocal.id,
          abonoMinimoPct: politicasLocal.abonoMinimoPct,
          horaApertura: politicasLocal.horaApertura,
          horaCierre: politicasLocal.horaCierre,
        })
        .from(politicasLocal)
        .where(eq(politicasLocal.localId, localId))
        .limit(1);

      const existente = existentes[0];
      const nextAbono =
        input.abonoMinimoPct ??
        existente?.abonoMinimoPct ??
        POLITICA_OPERATIVA_DEFECTO.abonoMinimoPct;
      const nextApertura =
        input.horaApertura ??
        existente?.horaApertura ??
        POLITICA_OPERATIVA_DEFECTO.horaApertura;
      const nextCierre =
        input.horaCierre ??
        existente?.horaCierre ??
        POLITICA_OPERATIVA_DEFECTO.horaCierre;

      if (!esRangoHorarioOperativoValido(nextApertura, nextCierre)) {
        throw new ActionError({
          code: 'BAD_REQUEST',
          message: 'La hora de entrada/devolución debe ser posterior a la hora de salida/entrega.',
        });
      }

      if (existente) {
        await db
          .update(politicasLocal)
          .set({
            abonoMinimoPct: nextAbono,
            horaApertura: nextApertura,
            horaCierre: nextCierre,
            actualizadoEn: ahora,
          })
          .where(eq(politicasLocal.id, existente.id));
      } else {
        await db.insert(politicasLocal).values({
          id: `pol-${localId.slice(0, 24)}`,
          localId,
          abonoMinimoPct: nextAbono,
          coberturaPericialPct: 0,
          horaApertura: nextApertura,
          horaCierre: nextCierre,
          recargoMoraDiariaPct: 200,
          recargoAdminFotomultaPct: 30,
          cargoLavadoEstandar: 45000,
          limiteKmDiario: null,
          cargoKmAdicional: 0,
          municipioContractual: resultado.local.ciudad || 'Medellín, Antioquia',
          creadoEn: ahora,
          actualizadoEn: ahora,
        });
      }

      politicaActualizada = normalizarPoliticaOperativaLocal({
        abonoMinimoPct: nextAbono,
        horaApertura: nextApertura,
        horaCierre: nextCierre,
      });
    }

    await invalidarCacheLocalActivo(env.SESSION, usuario.id);

    return {
      ok: true,
      local: resultado.local,
      politicaOperativa: politicaActualizada,
      mensaje: `Configuración del patio actualizada (/c/${resultado.local.slug})`,
    };
  },
});

