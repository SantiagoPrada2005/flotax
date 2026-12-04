import { handle } from '@astrojs/cloudflare/handler';
import type { ExecutionContext, ScheduledController } from '@cloudflare/workers-types';
import {
  ejecutarAlertasDiariasDocumentos,
  type EnvAlertasDocumentos,
} from '@/lib/documentos-vehiculo';
import {
  ejecutarPurgaEvidencia,
  type EnvRetencionEvidencia,
} from '@/lib/retencion';

type EnvScheduled = EnvAlertasDocumentos & EnvRetencionEvidencia;

export default {
  fetch: handle,
  async scheduled(
    _controller: ScheduledController,
    env: EnvScheduled,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(
      Promise.allSettled([
        ejecutarAlertasDiariasDocumentos(env),
        ejecutarPurgaEvidencia(env, { lote: 25 }),
      ])
    );
  },
};
