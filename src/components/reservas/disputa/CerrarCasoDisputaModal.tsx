import { useActionState } from 'react';
import { actions } from 'astro:actions';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import type { CasoDisputaConActores } from '@/lib/disputas';

export interface CerrarCasoDisputaModalProps {
  caso: CasoDisputaConActores;
  diasRetencionEvidencia: number;
  abierto: boolean;
  onCerrar: () => void;
  onCasoCerrado: () => void;
}

export function CerrarCasoDisputaModal({
  caso,
  diasRetencionEvidencia,
  abierto,
  onCerrar,
  onCasoCerrado,
}: CerrarCasoDisputaModalProps) {
  const fechaPurgaEstimada = new Date(
    Date.now() + diasRetencionEvidencia * 86_400_000
  ).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const [state, formAction, isPending] = useActionState(
    async (_prev: { error?: string }, formData: FormData) => {
      const resolucion = String(formData.get('resolucion') ?? '').trim();
      const res = await actions.disputas.cerrarCaso({
        casoId: caso.id,
        resolucion,
      });

      if (res.error) {
        return { error: res.error.message };
      }

      onCasoCerrado();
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
      aria-labelledby="titulo-cerrar-caso"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#4B5563] bg-[#1F2937] p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="titulo-cerrar-caso" className="text-base font-semibold text-[#EDEDED]">
            Marcar caso como resuelto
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

        <div className="rounded-xl border border-[#4B5563]/60 bg-[#111827] p-3 text-xs text-[#9CA3AF] space-y-1">
          {caso.gravedad === 'GRAVE' && (
            <p className="text-[#EDEDED] font-medium">
              Al cerrar este caso grave, el vehículo volverá a su estado operativo real
              (Disponible o Taller).
            </p>
          )}
          <p>
            A partir de hoy se reanuda el reloj de retención ({diasRetencionEvidencia} días):
            fotos y videos se borrarán el <strong className="text-[#EDEDED]">{fechaPurgaEstimada}</strong>.
          </p>
        </div>

        <form action={formAction} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="caso-resolucion"
              className="block text-xs font-medium text-[#9CA3AF]"
            >
              Nota de resolución (obligatoria)
            </label>
            <textarea
              id="caso-resolucion"
              name="resolucion"
              required
              minLength={5}
              maxLength={1000}
              rows={3}
              placeholder="Ej. Cliente canceló el arreglo mediante transferencia y se firmó paz y salvo."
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#EDEDED] px-4 text-sm font-semibold text-[#111827] hover:bg-white disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isPending ? 'Cerrando...' : 'Confirmar y cerrar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
