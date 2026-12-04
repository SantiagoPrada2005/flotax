import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { user } from './auth';
import { localesAlquiler } from './locales';
import { reservas } from './reservas';
import { vehiculos } from './vehiculos';

export const gravedadesCasoDisputa = ['LEVE', 'GRAVE'] as const;
export type GravedadCasoDisputa = (typeof gravedadesCasoDisputa)[number];

export const motivosCasoDisputa = [
  'DANOS_VEHICULO',
  'FOTOMULTAS',
  'SALDO_PENDIENTE',
  'ACCIDENTE',
  'RETENCION_O_ROBO',
  'OTRO',
] as const;
export type MotivoCasoDisputa = (typeof motivosCasoDisputa)[number];

export const estadosCasoDisputa = ['ABIERTO', 'CERRADO'] as const;
export type EstadoCasoDisputa = (typeof estadosCasoDisputa)[number];

/**
 * Casos de Disputa o Problema con el Cliente ("Problema con cliente") en Cloudflare D1.
 * Responsabilidad única: Congelar la purga automática de evidencia multimedia (retención legal)
 * mientras el caso permanezca ABIERTO y, si la gravedad es GRAVE, bloquear automáticamente
 * el vehículo como FUERA_SERVICIO hasta que el administrador de flota lo cierre.
 */
export const casosDisputaAlquiler = sqliteTable(
  'casos_disputa_alquiler',
  {
    id: text('id').primaryKey(),
    localId: text('local_id')
      .notNull()
      .references(() => localesAlquiler.id, { onDelete: 'cascade' }),
    reservaId: text('reserva_id')
      .notNull()
      .references(() => reservas.id, { onDelete: 'cascade' }),
    vehiculoId: text('vehiculo_id')
      .notNull()
      .references(() => vehiculos.id),
    gravedad: text('gravedad', { enum: gravedadesCasoDisputa }).notNull(),
    motivo: text('motivo', { enum: motivosCasoDisputa }).notNull(),
    descripcion: text('descripcion').notNull(),
    estado: text('estado', { enum: estadosCasoDisputa })
      .notNull()
      .default('ABIERTO'),
    resolucion: text('resolucion'),
    abiertoPorId: text('abierto_por_id')
      .notNull()
      .references(() => user.id),
    cerradoPorId: text('cerrado_por_id').references(() => user.id),
    abiertoEn: integer('abierto_en', { mode: 'timestamp' }).notNull(),
    cerradoEn: integer('cerrado_en', { mode: 'timestamp' }),
    actualizadoEn: integer('actualizado_en', { mode: 'timestamp' }).notNull(),
  },
  (t) => [
    uniqueIndex('casos_disputa_reserva_abierto_uq')
      .on(t.reservaId)
      .where(sql`estado = 'ABIERTO'`),
    index('casos_disputa_vehiculo_idx').on(t.vehiculoId, t.estado, t.gravedad),
    index('casos_disputa_local_idx').on(t.localId, t.estado, t.abiertoEn),
  ]
);

export type CasoDisputaSelect = typeof casosDisputaAlquiler.$inferSelect;
export type CasoDisputaInsert = typeof casosDisputaAlquiler.$inferInsert;
