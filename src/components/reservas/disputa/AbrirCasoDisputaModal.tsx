import { useActionState, useState } from 'react';
import { actions } from 'astro:actions';
import { X, ShieldAlert, Lock, AlertCircle } from 'lucide-react';
import type { GravedadCasoDisputa, MotivoCasoDisputa } from '@/db/schema';

export interface AbrirCasoDisputaModalProps {
  codigoReserva: string;
  abierto: boolean;
  onCerrar: () => void;
  onCasoAbierto: () => void;
}

const MOTIVOS_OPCIONES: { valor: MotivoCasoDisputa; etiqueta: string }[] = [
  { valor: 'DANOS_VEHICULO', etiqueta: 'Daños al vehículo' },
  { valor: 'FOTOMULTAS', etiqueta: 'Fotomultas / Comparendos' },
  { valor: 'SALDO_PENDIENTE', etiqueta: 'Saldo pendiente / Mora' },
  { valor: 'ACCIDENTE', etiqueta: 'Accidente o siniestro' },
  { valor: 'RETENCION_O_ROBO', etiqueta: 'Retención indebida o robo' },
  { valor: 'OTRO', etiqueta: 'Otro problema con el cliente' },
];

export function AbrirCasoDisputaModal({
  codigoReserva,
  abierto,
  onCerrar,
  onCasoAbierto,
}: AbrirCasoDisputaModalProps) {
  const [gravedad, setGravedad] = useState<GravedadCasoDisputa>('LEVE');
  const [motivo, setMotivo] = useState<MotivoCasoDisputa>('DANOS_VEHICULO');

  const [state, formAction, isPending] = useActionState(
    async (_prev: { error?: string }, formData: FormData) => {
      const descripcion = String(formData.get('descripcion') ?? '').trim();
      const res = await actions.disputas.abrirCaso({
        codigo: codigoReserva,
        gravedad,
        motivo,
        descripcion,
      });

      if (res.error) {
        return { error: res.error.message };
      }

      onCasoAbierto();
      onCerrar();
      return {};
    },
    {}
  );

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-abrir-caso"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#4B5563] bg-[#1F2937] p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="titulo-abrir-caso" className="text-base font-semibold text-[#EDEDED]">
            Reportar problema con el cliente
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#4B5563]/60 bg-[#111827] text-[#9CA3AF] hover:text-[#EDEDED]"
            aria-label="Cerrar modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#9CA3AF]">
              Impacto en el vehículo
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setGravedad('LEVE')}
                className={`flex min-h-[44px] flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                  gravedad === 'LEVE'
                    ? 'border-[#EDEDED] bg-[#111827] text-[#EDEDED]'
                    : 'border-[#4B5563]/50 bg-[#111827]/50 text-[#9CA3AF] hover:border-[#9CA3AF]'
                }`}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#EDEDED]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>Leve</span>
                </span>
                <span className="text-xs text-[#9CA3AF]">
                  El vehículo sigue operando. Solo congela la purga de fotos y videos.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setGravedad('GRAVE')}
                className={`flex min-h-[44px] flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                  gravedad === 'GRAVE'
                    ? 'border-[#EDEDED] bg-[#111827] text-[#EDEDED]'
                    : 'border-[#4B5563]/50 bg-[#111827]/50 text-[#9CA3AF] hover:border-[#9CA3AF]'
                }`}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#EDEDED]">
                  <Lock className="h-4 w-4" />
                  <span>Grave</span>
                </span>
                <span className="text-xs text-[#9CA3AF]">
                  Pasa el vehículo a Fuera de servicio hasta que el admin cierre el caso.
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="caso-motivo" className="block text-xs font-medium text-[#9CA3AF]">
              Motivo principal
            </label>
            <select
              id="caso-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value as MotivoCasoDisputa)}
              className="w-full min-h-[44px] rounded-lg border border-[#4B5563] bg-[#111827] px-3 py-2 text-base text-[#EDEDED]"
            >
              {MOTIVOS_OPCIONES.map((op) => (
                <option key={op.valor} value={op.valor}>
                  {op.etiqueta}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="caso-descripcion"
              className="block text-xs font-medium text-[#9CA3AF]"
            >
              Descripción del problema
            </label>
            <textarea
              id="caso-descripcion"
              name="descripcion"
              required
              minLength={10}
              maxLength={1000}
              rows={3}
              placeholder="Ej. Cliente devolvió el vehículo con golpe en guardabarros izquierdo y no responde..."
              className="w-full rounded-lg border border-[#4B5563] bg-[#111827] p-3 text-base text-[#EDEDED] placeholder:text-[#9CA3AF]/60"
            />
          </div>

          {state.error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#4B5563] bg-[#111827] p-3 text-xs text-[#EDEDED]">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#9CA3AF] mt-0.5" />
              <span>{state.error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCerrar}
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#4B5563] bg-[#111827] px-4 text-sm font-medium text-[#EDEDED] hover:bg-[#4B5563]/30"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#EDEDED] px-4 text-sm font-semibold text-[#111827] hover:bg-white disabled:opacity-50"
            >
              {isPending ? 'Guardando...' : 'Abrir caso'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
