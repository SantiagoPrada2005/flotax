# Index: `src/lib/retencion`

**Responsibility**: Política de retención y purga diaria de evidencia multimedia (fotos/videos de entrega, devolución y reportes en ruta) en Cloudflare R2 + D1, respetando casos de disputa abiertos (retención legal).
**Architectural Layer**: Domain / Scheduled Job (Cron Trigger)

## File Manifest

| File | Role / Pattern | Public Exports / API | Key Dependencies |
| :--- | :--- | :--- | :--- |
| [`index.ts`](./index.ts) | TypeScript / JavaScript Module | - | - |
| [`purga-evidencia.ts`](./purga-evidencia.ts) | TypeScript / JavaScript Module | - | - |

## Invariants & Directory Rules

- All additions, deletions, or public API modifications must be reflected in this index.
- Maintain strict boundary encapsulation and domain layer separation.

<!-- Reconciled by codebase-index -->
