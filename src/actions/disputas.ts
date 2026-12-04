import { defineAction, ActionError } from 'astro:actions';
import { z } from 'zod';
import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { marcarRevisionNavegacion } from '@/lib/pwa/revision';
import { PERMISOS, requireLocalAuth } from '@/lib/auth';
import {
  gravedadesCasoDisputa,
  motivosCasoDisputa,
  politicasLocal,
} from '@/db/schema';
import {
  abrirCasoDisputaD1,
  cambiarGravedadCasoD1,
  cerrarCasoDisputaD1,
} from '@/lib/disputas';
import {
  ErrorCicloAlquiler,
  type ErrorCicloAlquilerCode,
} from '@/lib/flota/ciclo-alquiler';

function manejarErrorDisputa(error: unknown): never {
  if (error instanceof ActionError) {
    throw error;
  }
  if (error instanceof ErrorCicloAlquiler) {
    const codeMap: Record<ErrorCicloAlquilerCode, ActionError['code']> = {
      BAD_REQUEST: 'BAD_REQUEST',
      CONFLICT: 'CONFLICT',
      FORBIDDEN: 'FORBIDDEN',
      NOT_FOUND: 'NOT_FOUND',
      INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
    };
    throw new ActionError({
      code: codeMap[error.code] ?? 'BAD_REQUEST',
      message: error.message,
    });
  }
  if (error instanceof Error) {
    throw new ActionError({
      code: 'BAD_REQUEST',
      message: error.message,
    });
  }
  throw new ActionError({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Error inesperado al gestionar el caso del alquiler.',
  });
}

export const abrirCasoAction = defineAction({
  input: z.object({
    reservaId: z.string().min(1).optional(),
    codigo: z.string().min(1).optional(),
    gravedad: z.enum(gravedadesCasoDisputa),
    motivo: z.enum(motivosCasoDisputa),
    descripcion: z
      .string()
      .trim()
      .min(10, { error: 'Describe brevemente qué pasó (mínimo 10 caracteres).' })
      .max(1000, { error: 'La descripción no puede superar 1000 caracteres.' }),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireLocalAuth(context);
    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    try {
      const db = getDb(env.DB);
      const caso = await abrirCasoDisputaD1(db, {
        reservaId: input.reservaId,
        codigo: input.codigo,
        localId: usuario.localActivo.id,
        gravedad: input.gravedad,
        motivo: input.motivo,
        descripcion: input.descripcion,
        usuarioId: usuario.id,
        actor: {
          rol: usuario.localActivo.rol,
          usuarioId: usuario.id,
          localId: usuario.localActivo.id,
        },
      });

      return { ok: true, caso };
    } catch (error) {
      manejarErrorDisputa(error);
    }
  },
});

export const cambiarGravedadCasoAction = defineAction({
  input: z.object({
    casoId: z.string().min(1, { error: 'El identificador del caso es obligatorio.' }),
    gravedad: z.enum(gravedadesCasoDisputa),
    nota: z.string().trim().max(400).optional(),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireLocalAuth(context);
    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    try {
      const db = getDb(env.DB);
      const caso = await cambiarGravedadCasoD1(db, {
        casoId: input.casoId,
        localId: usuario.localActivo.id,
        gravedad: input.gravedad,
        nota: input.nota,
        usuarioId: usuario.id,
        actor: {
          rol: usuario.localActivo.rol,
          usuarioId: usuario.id,
          localId: usuario.localActivo.id,
        },
      });

      return { ok: true, caso };
    } catch (error) {
      manejarErrorDisputa(error);
    }
  },
});

export const cerrarCasoAction = defineAction({
  input: z.object({
    casoId: z.string().min(1, { error: 'El identificador del caso es obligatorio.' }),
    resolucion: z
      .string()
      .trim()
      .min(5, { error: 'Registra cómo se resolvió el caso (mínimo 5 caracteres).' })
      .max(1000, { error: 'La resolución no puede superar 1000 caracteres.' }),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireLocalAuth(context);
    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    try {
      const db = getDb(env.DB);
      const caso = await cerrarCasoDisputaD1(db, {
        casoId: input.casoId,
        localId: usuario.localActivo.id,
        resolucion: input.resolucion,
        usuarioId: usuario.id,
        actor: {
          rol: usuario.localActivo.rol,
          usuarioId: usuario.id,
          localId: usuario.localActivo.id,
        },
      });

      return { ok: true, caso };
    } catch (error) {
      manejarErrorDisputa(error);
    }
  },
});

export const actualizarRetencionAction = defineAction({
  input: z.object({
    diasRetencionEvidencia: z
      .number()
      .int({ error: 'Debe ser un número entero de días.' })
      .min(30, { error: 'La retención mínima es de 30 días.' })
      .max(1825, { error: 'La retención máxima es de 1825 días (5 años).' }),
  }),
  handler: async (input, context) => {
    marcarRevisionNavegacion(context.cookies);
    const usuario = requireLocalAuth(
      context,
      PERMISOS.CONFIG_TARIFAS_POLITICAS_GESTIONAR
    );
    if (!env.DB) {
      throw new ActionError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Base de datos no disponible.',
      });
    }

    const db = getDb(env.DB);
    await db
      .update(politicasLocal)
      .set({
        diasRetencionEvidencia: input.diasRetencionEvidencia,
        actualizadoEn: new Date(),
      })
      .where(eq(politicasLocal.localId, usuario.localActivo.id));

    return {
      ok: true,
      diasRetencionEvidencia: input.diasRetencionEvidencia,
    };
  },
});
