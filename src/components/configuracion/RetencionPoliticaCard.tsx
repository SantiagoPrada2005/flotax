import { useActionState, useState } from 'react';
import { actions } from 'astro:actions';
import { CheckCircle2, AlertCircle, Shield } from 'lucide-react';

export interface RetencionPoliticaCardProps {
  diasInicial: number;
}

export function RetencionPoliticaCard({ diasInicial }: RetencionPoliticaCardProps) {
  const [dias, setDias] = useState<string>(String(diasInicial));
  const [guardadoOk, setGuardadoOk] = useState<boolean>(false);

  const [state, formAction, isPending] = useActionState(
    async (_prev: { error?: string }, formData: FormData) => {
      setGuardadoOk(false);
      const raw = Number.parseInt(String(formData.get('diasRetencion') ?? ''), 10);
      if (!Number.isFinite(raw)) {
        return { error: 'Ingresa una cantidad de días válida.' };
      }

      const res = await actions.disputas.actualizarRetencion({
        diasRetencionEvidencia: raw,
      });

      if (res.error) {
        return { error: res.error.message };
      }

      setGuardadoOk(true);
      return {};
    },
    {}
  );

  return (
    <section className="mx-auto mt-6 max-w-5xl px-4 sm:px-6">
      <div className="rounded-3xl border border-gray-200/70 dark:border-white/10 bg-white dark:bg-[#1F2937] p-5 sm:p-7 space-y-4">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#4B5563]/40 bg-[#111827] text-[#EDEDED]">
            <Shield className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#111827] dark:text-[#EDEDED]">
              Conservación de fotos y videos del patio
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-[#4B5563] dark:text-[#9CA3AF]">
              Tiempo que se conservan las fotos y videos de entrega/devolución tras cerrar un
              alquiler. Los alquileres con un caso de problema abierto no se borran hasta que el
              administrador lo cierre.
            </p>
          </div>
        </div>

        <form action={formAction} className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 max-w-xs space-y-1.5">
            <label
              htmlFor="dias-retencion-evidencia"
              className="block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]"
            >
              Días de conservación (30 a 1825 días)
            </label>
            <input
              id="dias-retencion-evidencia"
              name="diasRetencion"
              type="number"
              min={30}
              max={1825}
              required
              value={dias}
              onChange={(e) => setDias(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#4B5563]/50 bg-[#EDEDED]/50 dark:bg-[#111827] px-3.5 py-2 text-base text-[#111827] dark:text-[#EDEDED]"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#111827] dark:bg-[#EDEDED] px-5 text-sm font-semibold text-white dark:text-[#111827] hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? 'Guardando...' : 'Guardar política'}
          </button>
        </form>

        {state.error && (
          <div className="flex items-center gap-2 text-xs text-[#111827] dark:text-[#EDEDED]">
            <AlertCircle className="h-4 w-4 text-[#9CA3AF]" />
            <span>{state.error}</span>
          </div>
        )}

        {guardadoOk && (
          <div className="flex items-center gap-2 text-xs font-medium text-[#111827] dark:text-[#EDEDED]">
            <CheckCircle2 className="h-4 w-4" />
            <span>Política de retención actualizada.</span>
          </div>
        )}
      </div>
    </section>
  );
}
