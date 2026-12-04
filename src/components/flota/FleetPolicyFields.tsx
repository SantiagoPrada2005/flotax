import { Clock, Percent } from 'lucide-react';
import {
  PORCENTAJES_ABONO_SUGERIDOS,
  formatearHorarioOperativo,
} from '@/lib/flota/politicas-local';

export interface FleetPolicyFieldsProps {
  abonoMinimoPct: number;
  horaApertura: string;
  horaCierre: string;
  onChangeAbonoPct: (valor: number) => void;
  onChangeHoraApertura: (hora: string) => void;
  onChangeHoraCierre: (hora: string) => void;
  idPrefix?: string | undefined;
  compact?: boolean | undefined;
}

export default function FleetPolicyFields({
  abonoMinimoPct,
  horaApertura,
  horaCierre,
  onChangeAbonoPct,
  onChangeHoraApertura,
  onChangeHoraCierre,
  idPrefix = 'politica',
  compact = false,
}: FleetPolicyFieldsProps) {
  const manejarInputAbono = (raw: string) => {
    const soloDigitos = raw.replace(/\D/g, '');
    if (soloDigitos === '') {
      onChangeAbonoPct(0);
      return;
    }
    const numero = Number.parseInt(soloDigitos, 10);
    if (Number.isNaN(numero)) return;
    onChangeAbonoPct(Math.min(100, Math.max(0, numero)));
  };

  const descripcionAbono =
    abonoMinimoPct === 0
      ? 'El cliente puede reservar sin abono inicial y pagar al retirar.'
      : abonoMinimoPct === 100
        ? 'El cliente deberá cancelar el 100% del alquiler para confirmar.'
        : `El cliente podrá separar el vehículo abonando el ${abonoMinimoPct}% o pagar el 100%.`;

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* 1. Porcentaje de abono inicial */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-abono-pct`}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fx-text-secondary)]"
          >
            <Percent className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Porcentaje de abono para reservar *</span>
          </label>
          <span className="font-mono text-xs font-bold text-[var(--fx-text-primary)] tabular-nums">
            {abonoMinimoPct}%
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {PORCENTAJES_ABONO_SUGERIDOS.map((pct) => {
            const activo = abonoMinimoPct === pct;
            return (
              <button
                key={pct}
                type="button"
                aria-pressed={activo}
                onClick={() => onChangeAbonoPct(pct)}
                className={`fx-press min-h-[44px] rounded-2xl border px-2 py-2 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  activo
                    ? 'border-[#111827] bg-[#111827] text-[#EDEDED] dark:border-[#EDEDED] dark:bg-[#EDEDED] dark:text-[#111827]'
                    : 'border-[var(--fx-border-subtle)] bg-[var(--fx-bg-surface-input)] text-[var(--fx-text-primary)] hover:border-[var(--fx-border-focus)] dark:bg-[#111827] dark:border-white/15'
                }`}
              >
                {pct}%
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 rounded-2xl border border-[var(--fx-border-subtle)] bg-[var(--fx-bg-surface-input)] px-3.5 min-h-[48px] focus-within:border-[var(--fx-border-focus)] dark:bg-[#111827] dark:border-white/15">
          <span className="text-xs font-semibold text-[var(--fx-text-secondary)] shrink-0">
            Personalizado:
          </span>
          <input
            id={`${idPrefix}-abono-pct`}
            type="text"
            inputMode="numeric"
            value={String(abonoMinimoPct)}
            onChange={(e) => manejarInputAbono(e.target.value)}
            aria-label="Porcentaje de abono personalizado (0 a 100)"
            className="w-full bg-transparent text-right font-mono text-base font-bold text-[var(--fx-text-primary)] tabular-nums"
          />
          <span className="font-mono text-sm font-bold text-[var(--fx-text-secondary)] select-none">
            %
          </span>
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--fx-text-secondary)]">
          {descripcionAbono}
        </p>
      </div>

      {/* 2. Horario de salida y entrada de vehículos */}
      <div className="space-y-2.5 border-t border-[var(--fx-border-subtle)] pt-4 dark:border-white/10">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fx-text-secondary)]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Horario de salida y entrada *</span>
          </span>
          <span className="rounded-full bg-[#EDEDED] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#111827] tabular-nums dark:bg-white/10 dark:text-[#EDEDED]">
            {formatearHorarioOperativo(horaApertura, horaCierre)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${idPrefix}-hora-apertura`}
              className="mb-1.5 block text-xs font-bold text-[var(--fx-text-primary)]"
            >
              Salida / Entrega
            </label>
            <input
              id={`${idPrefix}-hora-apertura`}
              type="time"
              required
              value={horaApertura}
              onChange={(e) => onChangeHoraApertura(e.target.value)}
              className="w-full min-h-[48px] rounded-2xl border border-[var(--fx-border-subtle)] bg-[var(--fx-bg-surface-input)] px-3.5 py-2.5 font-mono text-base font-bold text-[var(--fx-text-primary)] transition-colors duration-120 focus:border-[var(--fx-border-focus)] dark:bg-[#111827] dark:border-white/15"
            />
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-hora-cierre`}
              className="mb-1.5 block text-xs font-bold text-[var(--fx-text-primary)]"
            >
              Entrada / Devolución
            </label>
            <input
              id={`${idPrefix}-hora-cierre`}
              type="time"
              required
              value={horaCierre}
              onChange={(e) => onChangeHoraCierre(e.target.value)}
              className="w-full min-h-[48px] rounded-2xl border border-[var(--fx-border-subtle)] bg-[var(--fx-bg-surface-input)] px-3.5 py-2.5 font-mono text-base font-bold text-[var(--fx-text-primary)] transition-colors duration-120 focus:border-[var(--fx-border-focus)] dark:bg-[#111827] dark:border-white/15"
            />
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--fx-text-secondary)]">
          Este horario se mostrará a tus clientes en el calendario de disponibilidad al elegir fechas.
        </p>
      </div>
    </div>
  );
}
