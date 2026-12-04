import type { PoliticaLocalSelect } from '@/db/schema';

export type PoliticaOperativaLocal = Pick<
  PoliticaLocalSelect,
  'abonoMinimoPct' | 'horaApertura' | 'horaCierre'
>;

export const POLITICA_OPERATIVA_DEFECTO: PoliticaOperativaLocal = {
  abonoMinimoPct: 30,
  horaApertura: '09:00',
  horaCierre: '18:00',
};

export const PORCENTAJES_ABONO_SUGERIDOS = [20, 30, 50, 100] as const;

export const REGEX_HORA_OPERATIVA = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Valida que una cadena represente una hora válida en formato 24h (`HH:MM`).
 */
export function esHoraOperativaValida(hora: string): boolean {
  return REGEX_HORA_OPERATIVA.test(hora.trim());
}

/**
 * Valida que la hora de apertura sea estrictamente anterior a la hora de cierre.
 */
export function esRangoHorarioOperativoValido(
  horaApertura: string,
  horaCierre: string
): boolean {
  const inicio = horaApertura.trim();
  const fin = horaCierre.trim();
  if (!esHoraOperativaValida(inicio) || !esHoraOperativaValida(fin)) {
    return false;
  }
  return inicio < fin;
}

/**
 * Normaliza un porcentaje de abono entero dentro del rango operativo [0, 100].
 */
export function normalizarAbonoMinimoPct(
  valor: number | null | undefined,
  fallback: number = POLITICA_OPERATIVA_DEFECTO.abonoMinimoPct
): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    return fallback;
  }
  const entero = Math.round(valor);
  if (entero < 0) return 0;
  if (entero > 100) return 100;
  return entero;
}

export interface PoliticaOperativaLocalParcial {
  abonoMinimoPct?: number | null | undefined;
  horaApertura?: string | null | undefined;
  horaCierre?: string | null | undefined;
}

/**
 * Normaliza las políticas operativas visibles del local (abono y horario de salida/entrada)
 * desde una fila parcial de `politicas_local`, aplicando los defaults canónicos si falta algún campo.
 */
export function normalizarPoliticaOperativaLocal(
  row?: PoliticaOperativaLocalParcial | null
): PoliticaOperativaLocal {
  const abonoMinimoPct = normalizarAbonoMinimoPct(row?.abonoMinimoPct);
  const horaAperturaRaw = row?.horaApertura?.trim() ?? '';
  const horaCierreRaw = row?.horaCierre?.trim() ?? '';

  const horarioValido = esRangoHorarioOperativoValido(horaAperturaRaw, horaCierreRaw);

  return {
    abonoMinimoPct,
    horaApertura: horarioValido
      ? horaAperturaRaw
      : POLITICA_OPERATIVA_DEFECTO.horaApertura,
    horaCierre: horarioValido
      ? horaCierreRaw
      : POLITICA_OPERATIVA_DEFECTO.horaCierre,
  };
}

/**
 * Formatea el horario operativo del patio para exhibición compacta en calendario y resúmenes.
 */
export function formatearHorarioOperativo(
  horaApertura: string = POLITICA_OPERATIVA_DEFECTO.horaApertura,
  horaCierre: string = POLITICA_OPERATIVA_DEFECTO.horaCierre
): string {
  return `${horaApertura} → ${horaCierre}`;
}
