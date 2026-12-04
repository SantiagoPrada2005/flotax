import { ShieldAlert, Lock, CheckCircle2, ArrowUpDown } from 'lucide-react';
import type { CasoDisputaConActores } from '@/lib/disputas';
import type { GravedadCasoDisputa, MotivoCasoDisputa } from '@/db/schema';

export interface CasoDisputaBannerProps {
  caso: CasoDisputaConActores;
  puedeGestionar: boolean;
  onCambiarGravedad?: ((nueva: GravedadCasoDisputa) => void) | undefined;
  onAbrirCierre?: (() => void) | undefined;
  cambiandoGravedad?: boolean | undefined;
}

const ETIQUETAS_MOTIVO: Record<MotivoCasoDisputa, string> = {
  DANOS_VEHICULO: 'Daños al vehículo',
  FOTOMULTAS: 'Fotomultas / Comparendos',
  SALDO_PENDIENTE: 'Saldo pendiente',
  ACCIDENTE: 'Accidente o siniestro',
  RETENCION_O_ROBO: 'Retención o robo',
  OTRO: 'Otro problema',
};

export function CasoDisputaBanner({
  caso,
  puedeGestionar,
  onCambiarGravedad,
  onAbrirCierre,
  cambiandoGravedad = false,
}: CasoDisputaBannerProps) {
  const esGrave = caso.gravedad === 'GRAVE';
  const fechaApertura = new Date(caso.abiertoEn).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="rounded-xl border border-[#4B5563] bg-[#1F2937] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#4B5563] bg-[#111827] text-[#EDEDED]">
            {esGrave ? <Lock className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-[#4B5563] bg-[#111827] px-2.5 py-0.5 text-xs font-semibold text-[#EDEDED]">
                Caso abierto · {esGrave ? 'Grave' : 'Leve'}
              </span>
              {esGrave && (
                <span className="inline-flex items-center rounded-full border border-[#4B5563]/60 bg-[#111827] px-2.5 py-0.5 text-xs font-medium text-[#9CA3AF]">
                  Vehículo fuera de servicio
                </span>
              )}
              <span className="text-xs font-medium text-[#9CA3AF]">
                {ETIQUETAS_MOTIVO[caso.motivo]}
              </span>
            </div>
            <p className="text-sm text-[#EDEDED]">{caso.descripcion}</p>
            <p className="text-xs text-[#9CA3AF]">
              Reportado por {caso.abiertoPorNombre ?? 'Operador'} el {fechaApertura} · La
              evidencia (fotos, videos y datos) se conserva hasta que se resuelva.
            </p>
          </div>
        </div>

        {puedeGestionar && (
          <div className="flex flex-wrap items-center gap-2">
            {onCambiarGravedad && (
              <button
                type="button"
                disabled={cambiandoGravedad}
                onClick={() => onCambiarGravedad(esGrave ? 'LEVE' : 'GRAVE')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#4B5563] bg-[#111827] px-3 text-xs font-medium text-[#EDEDED] hover:bg-[#4B5563]/30 disabled:opacity-50"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{esGrave ? 'Pasar a Leve' : 'Escalar a Grave'}</span>
              </button>
            )}
            {onAbrirCierre && (
              <button
                type="button"
                onClick={onAbrirCierre}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#EDEDED] px-4 text-xs font-semibold text-[#111827] hover:bg-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Marcar como resuelto</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
