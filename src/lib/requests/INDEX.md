# Index: `src/lib/requests`

**Responsibility**: Capa ligera nativa de cliente para deduplicación singleflight, caché LRU con SWR y sondeo inteligente consciente de visibilidad/conectividad y backoff exponencial.
**Architectural Layer**: Application / Client Request Orchestration

## File Manifest

| File | Role / Pattern | Public Exports / API | Key Dependencies |
| :--- | :--- | :--- | :--- |
| [`index.ts`](./index.ts) | Barrel Export | `QueryCache`, `clienteQueryCache`, `OpcionesQueryFetch`, `createSmartPoller`, `PollerEnv`, `SmartPoller`, `SmartPollerOptions`, `TimerHandle` | `./query-cache`, `./smart-poller` |
| [`query-cache.ts`](./query-cache.ts) | LRU & Singleflight Cache | `QueryCache`, `clienteQueryCache`, `OpcionesQueryFetch` | None (pure TypeScript) |
| [`smart-poller.ts`](./smart-poller.ts) | Visibility & Backoff Poller | `createSmartPoller`, `PollerEnv`, `SmartPoller`, `SmartPollerOptions`, `TimerHandle` | Browser `visibilitychange`/`online` or injected env |

## Invariants & Directory Rules

- All additions, deletions, or public API modifications must be reflected in this index.
- Maintain strict boundary encapsulation and domain layer separation.

<!-- Reconciled by codebase-index -->
