import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { localesAlquiler } from './locales';

/**
 * Políticas Operativas, Tarifarias y Datos Contractuales del Local (Relación 1:1 con locales_alquiler).
 * Responsabilidad única: Parametrizar porcentajes de abono, horario estándar de salida/entrada,
 * sanciones de mora, cobertura y recargos de entrega a domicilio, cargos operativos y datos legales del Arrendador.
 */
export const politicasLocal = sqliteTable('politicas_local', {
  id: text('id').primaryKey(),
  localId: text('local_id')
    .notNull()
    .unique()
    .references(() => localesAlquiler.id, { onDelete: 'cascade' }),

  // Reglas de reserva, abono y horario estándar del patio
  abonoMinimoPct: integer('abono_minimo_pct').notNull().default(30),
  coberturaPericialPct: integer('cobertura_pericial_pct').notNull().default(0),
  horaApertura: text('hora_apertura').notNull().default('09:00'), // HH:MM (24h) salida/entrega
  horaCierre: text('hora_cierre').notNull().default('18:00'), // HH:MM (24h) entrada/devolución
  recargoMoraDiariaPct: integer('recargo_mora_diaria_pct').notNull().default(200), // Cláusula 3: 200% diario
  recargoAdminFotomultaPct: integer('recargo_admin_fotomulta_pct').notNull().default(30), // Cláusula 6: 30%

  // Cobertura y recargo por distancia para entregas a domicilio
  domicilioHabilitado: integer('domicilio_habilitado', { mode: 'boolean' })
    .notNull()
    .default(true),
  radioCoberturaKm: real('radio_cobertura_km').notNull().default(15),
  kmIncluidosDomicilio: real('km_incluidos_domicilio').notNull().default(5),
  tarifaDomicilioBase: integer('tarifa_domicilio_base').notNull().default(0), // en COP
  tarifaDomicilioPorKm: integer('tarifa_domicilio_por_km').notNull().default(0), // en COP por km adicional
  zonaCoberturaEtiqueta: text('zona_cobertura_etiqueta')
    .notNull()
    .default('Medellín y Área Metropolitana'),

  // Cargos por estado de retorno (Cláusula 8)
  cargoLavadoEstandar: integer('cargo_lavado_estandar').notNull().default(45000), // en COP
  limiteKmDiario: integer('limite_km_diario'), // NULL = kilometraje libre
  cargoKmAdicional: integer('cargo_km_adicional').notNull().default(0), // en COP

  // Datos legales del Arrendador para el Contrato de Arrendamiento Automotor
  nitArrendador: text('nit_arrendador'),
  representanteLegal: text('representante_legal'),
  municipioContractual: text('municipio_contractual').notNull().default('Medellín, Antioquia'),

  // Retención de evidencia multimedia (fotos/videos de entrega y devolución)
  diasRetencionEvidencia: integer('dias_retencion_evidencia').notNull().default(90),

  creadoEn: integer('creado_en', { mode: 'timestamp' }).notNull(),
  actualizadoEn: integer('actualizado_en', { mode: 'timestamp' }).notNull(),
});

export type PoliticaLocalSelect = typeof politicasLocal.$inferSelect;
export type PoliticaLocalInsert = typeof politicasLocal.$inferInsert;
