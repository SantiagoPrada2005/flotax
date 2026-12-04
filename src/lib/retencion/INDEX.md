# Index: `src/lib/retencion`

**Responsibility**: Política de retención y purga diaria de evidencia multimedia (fotos/videos de entrega, devolución y reportes en ruta) en Cloudflare R2 + D1, respetando casos de disputa abiertos (retención legal).
**Architectural Layer**: Domain / Scheduled Job (Cron Trigger)

| Archivo | Símbolos | Descripción |
| :--- | :--- | :--- |
| `purga-evidencia.ts` | `evaluarCandidataPurga`, `resolverFechaCierreMs`, `ejecutarPurgaEvidenciaD1`, `ejecutarPurgaEvidencia` | Selección pura de candidatos y ejecución por lotes en modo `simulacion` o `real` (variable `RETENCION_MODO`). |
| `index.ts` | Barrel | Exportaciones públicas del módulo. |
