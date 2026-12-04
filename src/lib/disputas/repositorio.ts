import { and, desc, eq } from 'drizzle-orm';
import type { AppDb } from '@/lib/db';
import {
  casosDisputaAlquiler,
  contratosAlquiler,
  eventosAlquiler,
  reservas,
  user,
  type CasoDisputaSelect,
  type GravedadCasoDisputa,
  type MotivoCasoDisputa,
} from '@/db/schema';
import {
  ErrorCicloAlquiler,
  ejecutarBatchOSecuencial,
  type ContextoActorCiclo,
} from '@/lib/flota/ciclo-alquiler';
import { PERMISOS, type Permiso } from '@/lib/auth/permisos';
import { tienePermiso } from '@/lib/auth/rbac';
import { resolverEstadoActualVehiculo } from '@/lib/mantenimientos/repositorio';

export interface CasoDisputaConActores extends CasoDisputaSelect {
  abiertoPorNombre: string | null;
  cerradoPorNombre: string | null;
}

export interface AbrirCasoDisputaParams {
  reservaId?: string | undefined;
  codigo?: string | undefined;
  localId?: string | undefined;
  gravedad: GravedadCasoDisputa;
  motivo: MotivoCasoDisputa;
  descripcion: string;
  usuarioId?: string | undefined;
  actor?: ContextoActorCiclo | undefined;
}

export interface CambiarGravedadCasoParams {
  casoId: string;
  localId?: string | undefined;
  gravedad: GravedadCasoDisputa;
  nota?: string | undefined;
  usuarioId?: string | undefined;
  actor?: ContextoActorCiclo | undefined;
}

export interface CerrarCasoDisputaParams {
  casoId: string;
  localId?: string | undefined;
  resolucion: string;
  usuarioId?: string | undefined;
  actor?: ContextoActorCiclo | undefined;
}

function validarPermisoActor(
  actor: ContextoActorCiclo | undefined,
  permiso: Permiso,
  mensajeError: string
): void {
  if (!actor?.rol || !tienePermiso(actor.rol, permiso)) {
    throw new ErrorCicloAlquiler('FORBIDDEN', mensajeError);
  }
}

async function resolverReservaPorIdOCodigo(
  db: AppDb,
  reservaId?: string,
  codigo?: string
) {
  if (reservaId) {
    const rows = await db
      .select()
      .from(reservas)
      .where(eq(reservas.id, reservaId))
      .limit(1);
    return rows[0];
  }
  if (codigo) {
    const norm = codigo.trim().toUpperCase();
    const rows = await db
      .select()
      .from(reservas)
      .where(eq(reservas.codigo, norm))
      .limit(1);
    return rows[0];
  }
  throw new ErrorCicloAlquiler('BAD_REQUEST', 'Debe indicar reservaId o codigo');
}

async function resolverContratoId(db: AppDb, reservaId: string): Promise<string | null> {
  const rows = await db
    .select({ id: contratosAlquiler.id })
    .from(contratosAlquiler)
    .where(eq(contratosAlquiler.reservaId, reservaId))
    .limit(1);
  return rows[0]?.id ?? null;
}

/**
 * Indica si un vehículo tiene al menos un caso de disputa ABIERTO con gravedad GRAVE.
 */
export async function existeCasoGraveActivo(
  db: AppDb,
  vehiculoId: string
): Promise<boolean> {
  const rows = await db
    .select({ id: casosDisputaAlquiler.id })
    .from(casosDisputaAlquiler)
    .where(
      and(
        eq(casosDisputaAlquiler.vehiculoId, vehiculoId),
        eq(casosDisputaAlquiler.estado, 'ABIERTO'),
        eq(casosDisputaAlquiler.gravedad, 'GRAVE')
      )
    )
    .limit(1);
  return Boolean(rows[0]);
}

/**
 * Obtiene el caso de disputa ABIERTO para una reserva (o null si no hay ninguno).
 */
export async function obtenerCasoActivoPorReserva(
  db: AppDb,
  reservaId: string
): Promise<CasoDisputaConActores | null> {
  const rows = await db
    .select({
      caso: casosDisputaAlquiler,
      abiertoPorNombre: user.name,
    })
    .from(casosDisputaAlquiler)
    .leftJoin(user, eq(casosDisputaAlquiler.abiertoPorId, user.id))
    .where(
      and(
        eq(casosDisputaAlquiler.reservaId, reservaId),
        eq(casosDisputaAlquiler.estado, 'ABIERTO')
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    ...row.caso,
    abiertoPorNombre: row.abiertoPorNombre ?? null,
    cerradoPorNombre: null,
  };
}

/**
 * Obtiene el historial completo de casos de disputa de una reserva (abiertos y cerrados).
 */
export async function obtenerHistorialCasosPorReserva(
  db: AppDb,
  reservaId: string
): Promise<CasoDisputaConActores[]> {
  const rows = await db
    .select()
    .from(casosDisputaAlquiler)
    .where(eq(casosDisputaAlquiler.reservaId, reservaId))
    .orderBy(desc(casosDisputaAlquiler.abiertoEn));

  if (rows.length === 0) return [];

  const actorIds = new Set<string>();
  for (const r of rows) {
    actorIds.add(r.abiertoPorId);
    if (r.cerradoPorId) actorIds.add(r.cerradoPorId);
  }

  const nombresMap = new Map<string, string>();
  for (const id of actorIds) {
    const u = await db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(eq(user.id, id))
      .limit(1);
    if (u[0]) {
      nombresMap.set(u[0].id, u[0].name);
    }
  }

  return rows.map((r) => ({
    ...r,
    abiertoPorNombre: nombresMap.get(r.abiertoPorId) ?? null,
    cerradoPorNombre: r.cerradoPorId ? (nombresMap.get(r.cerradoPorId) ?? null) : null,
  }));
}

/**
 * Abre un caso de disputa ("Problema con el cliente") sobre un alquiler.
 * - Congela la purga de evidencia multimedia mientras permanezca ABIERTO.
 * - Si la gravedad es GRAVE, recalcula el estado del vehículo a FUERA_SERVICIO.
 */
export async function abrirCasoDisputaD1(
  db: AppDb,
  params: AbrirCasoDisputaParams
): Promise<CasoDisputaSelect> {
  validarPermisoActor(
    params.actor,
    PERMISOS.CONTRATOS_FINALIZAR,
    'No cuenta con permisos para reportar problemas de alquiler (requiere CONTRATOS_FINALIZAR).'
  );

  const descripcionLimpia = params.descripcion.trim();
  if (descripcionLimpia.length < 10) {
    throw new ErrorCicloAlquiler(
      'BAD_REQUEST',
      'La descripción del problema debe tener al menos 10 caracteres.'
    );
  }

  const reserva = await resolverReservaPorIdOCodigo(db, params.reservaId, params.codigo);
  if (!reserva) {
    throw new ErrorCicloAlquiler('NOT_FOUND', 'Reserva o alquiler no encontrado.');
  }

  if (params.localId && reserva.localId !== params.localId) {
    throw new ErrorCicloAlquiler('FORBIDDEN', 'No tiene permisos sobre este local.');
  }

  if (
    reserva.estado !== 'EN_CURSO' &&
    reserva.estado !== 'PAUSADA' &&
    reserva.estado !== 'COMPLETADA'
  ) {
    throw new ErrorCicloAlquiler(
      'BAD_REQUEST',
      `Solo se puede abrir un caso en alquileres EN_CURSO, PAUSADA o COMPLETADA (estado actual: ${reserva.estado}).`
    );
  }

  if (reserva.evidenciaPurgadaEn) {
    throw new ErrorCicloAlquiler(
      'CONFLICT',
      'La evidencia de este alquiler ya fue purgada según la política de retención.'
    );
  }

  const existente = await obtenerCasoActivoPorReserva(db, reserva.id);
  if (existente) {
    throw new ErrorCicloAlquiler(
      'CONFLICT',
      'Ya hay un caso abierto para este alquiler.'
    );
  }

  const abiertoPorId = params.usuarioId ?? params.actor?.usuarioId;
  if (!abiertoPorId) {
    throw new ErrorCicloAlquiler('BAD_REQUEST', 'No se pudo identificar al operador.');
  }

  const contratoId = await resolverContratoId(db, reserva.id);
  const ahora = new Date();
  const casoId = `disp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const ops: unknown[] = [
    db.insert(casosDisputaAlquiler).values({
      id: casoId,
      localId: reserva.localId,
      reservaId: reserva.id,
      vehiculoId: reserva.vehiculoId,
      gravedad: params.gravedad,
      motivo: params.motivo,
      descripcion: descripcionLimpia,
      estado: 'ABIERTO',
      resolucion: null,
      abiertoPorId,
      cerradoPorId: null,
      abiertoEn: ahora,
      cerradoEn: null,
      actualizadoEn: ahora,
    }),
    db.insert(eventosAlquiler).values({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      localId: reserva.localId,
      reservaId: reserva.id,
      contratoId,
      vehiculoId: reserva.vehiculoId,
      tipoEvento: 'DISPUTA_APERTURA',
      diasDelta: 0,
      montoDelta: 0,
      clausulaOTexto: `[${params.gravedad} · ${params.motivo}] ${descripcionLimpia}`,
      actorId: abiertoPorId,
      activo: true,
      creadoEn: ahora,
    }),
  ];

  try {
    await ejecutarBatchOSecuencial(db, ops);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('UNIQUE') || msg.includes('casos_disputa_reserva_abierto_uq')) {
      throw new ErrorCicloAlquiler('CONFLICT', 'Ya hay un caso abierto para este alquiler.');
    }
    throw error;
  }

  await resolverEstadoActualVehiculo(db, reserva.vehiculoId);

  const [creado] = await db
    .select()
    .from(casosDisputaAlquiler)
    .where(eq(casosDisputaAlquiler.id, casoId))
    .limit(1);

  if (!creado) {
    throw new ErrorCicloAlquiler('INTERNAL_SERVER_ERROR', 'No se pudo recuperar el caso creado.');
  }

  return creado;
}

/**
 * Cambia la gravedad de un caso de disputa ABIERTO (LEVE <-> GRAVE).
 * Solo usuarios con permiso `DISPUTAS_GESTIONAR` (Administrador de Flota / Dueño).
 */
export async function cambiarGravedadCasoD1(
  db: AppDb,
  params: CambiarGravedadCasoParams
): Promise<CasoDisputaSelect> {
  validarPermisoActor(
    params.actor,
    PERMISOS.DISPUTAS_GESTIONAR,
    'Solo el administrador de flota puede cambiar la gravedad de un caso.'
  );

  const [caso] = await db
    .select()
    .from(casosDisputaAlquiler)
    .where(eq(casosDisputaAlquiler.id, params.casoId))
    .limit(1);

  if (!caso) {
    throw new ErrorCicloAlquiler('NOT_FOUND', 'Caso de disputa no encontrado.');
  }

  if (params.localId && caso.localId !== params.localId) {
    throw new ErrorCicloAlquiler('FORBIDDEN', 'No tiene permisos sobre este local.');
  }

  if (caso.estado !== 'ABIERTO') {
    throw new ErrorCicloAlquiler(
      'BAD_REQUEST',
      'No se puede modificar la gravedad de un caso ya cerrado.'
    );
  }

  if (caso.gravedad === params.gravedad) {
    return caso;
  }

  const actorId = params.usuarioId ?? params.actor?.usuarioId ?? null;
  const contratoId = await resolverContratoId(db, caso.reservaId);
  const ahora = new Date();

  const ops: unknown[] = [
    db
      .update(casosDisputaAlquiler)
      .set({
        gravedad: params.gravedad,
        actualizadoEn: ahora,
      })
      .where(eq(casosDisputaAlquiler.id, caso.id)),
    db.insert(eventosAlquiler).values({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      localId: caso.localId,
      reservaId: caso.reservaId,
      contratoId,
      vehiculoId: caso.vehiculoId,
      tipoEvento: 'DISPUTA_CAMBIO_GRAVEDAD',
      diasDelta: 0,
      montoDelta: 0,
      clausulaOTexto: `Gravedad cambiada de ${caso.gravedad} a ${params.gravedad}${
        params.nota?.trim() ? `: ${params.nota.trim()}` : ''
      }`,
      actorId,
      activo: true,
      creadoEn: ahora,
    }),
  ];

  await ejecutarBatchOSecuencial(db, ops);
  await resolverEstadoActualVehiculo(db, caso.vehiculoId);

  const [actualizado] = await db
    .select()
    .from(casosDisputaAlquiler)
    .where(eq(casosDisputaAlquiler.id, caso.id))
    .limit(1);

  return actualizado ?? caso;
}

/**
 * Cierra un caso de disputa ("Marcar como resuelto").
 * Solo usuarios con permiso `DISPUTAS_GESTIONAR`.
 * Libera el bloqueo del vehículo (si era GRAVE y no hay otro bloqueo) y reinicia el reloj de retención.
 */
export async function cerrarCasoDisputaD1(
  db: AppDb,
  params: CerrarCasoDisputaParams
): Promise<CasoDisputaSelect> {
  validarPermisoActor(
    params.actor,
    PERMISOS.DISPUTAS_GESTIONAR,
    'Solo el administrador de flota puede cerrar casos de disputa.'
  );

  const resolucionLimpia = params.resolucion.trim();
  if (resolucionLimpia.length < 5) {
    throw new ErrorCicloAlquiler(
      'BAD_REQUEST',
      'Debe registrar una nota de resolución para cerrar el caso.'
    );
  }

  const [caso] = await db
    .select()
    .from(casosDisputaAlquiler)
    .where(eq(casosDisputaAlquiler.id, params.casoId))
    .limit(1);

  if (!caso) {
    throw new ErrorCicloAlquiler('NOT_FOUND', 'Caso de disputa no encontrado.');
  }

  if (params.localId && caso.localId !== params.localId) {
    throw new ErrorCicloAlquiler('FORBIDDEN', 'No tiene permisos sobre este local.');
  }

  if (caso.estado === 'CERRADO') {
    throw new ErrorCicloAlquiler('BAD_REQUEST', 'Este caso ya fue cerrado.');
  }

  const cerradoPorId = params.usuarioId ?? params.actor?.usuarioId;
  if (!cerradoPorId) {
    throw new ErrorCicloAlquiler('BAD_REQUEST', 'No se pudo identificar al administrador.');
  }

  const contratoId = await resolverContratoId(db, caso.reservaId);
  const ahora = new Date();

  const ops: unknown[] = [
    db
      .update(casosDisputaAlquiler)
      .set({
        estado: 'CERRADO',
        resolucion: resolucionLimpia,
        cerradoPorId,
        cerradoEn: ahora,
        actualizadoEn: ahora,
      })
      .where(eq(casosDisputaAlquiler.id, caso.id)),
    db.insert(eventosAlquiler).values({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      localId: caso.localId,
      reservaId: caso.reservaId,
      contratoId,
      vehiculoId: caso.vehiculoId,
      tipoEvento: 'DISPUTA_CIERRE',
      diasDelta: 0,
      montoDelta: 0,
      clausulaOTexto: `Caso cerrado: ${resolucionLimpia}`,
      actorId: cerradoPorId,
      activo: true,
      creadoEn: ahora,
    }),
  ];

  await ejecutarBatchOSecuencial(db, ops);
  await resolverEstadoActualVehiculo(db, caso.vehiculoId);

  const [cerrado] = await db
    .select()
    .from(casosDisputaAlquiler)
    .where(eq(casosDisputaAlquiler.id, caso.id))
    .limit(1);

  return cerrado ?? caso;
}
