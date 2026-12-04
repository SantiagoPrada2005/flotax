# Index: `src/lib/seo`

**Responsibility**: Biblioteca de generación de esquemas Schema.org JSON-LD para entidades de negocio, vehículos y migas de pan.
**Architectural Layer**: Domain & Infrastructure Utilities

## File Manifest

| File | Role / Pattern | Public Exports / API | Key Dependencies |
| :--- | :--- | :--- | :--- |
| [`config.ts`](./config.ts) | TypeScript / JavaScript Module | - | - |
| [`faqs.ts`](./faqs.ts) | TypeScript / JavaScript Module | - | - |
| [`index.ts`](./index.ts) | Barril de Re-exportación | `buildAutoRentalSchema`, `buildVehicleProductSchema`, `buildBreadcrumbSchema` | [`./schema.ts`](./schema.ts) |
| [`legal-content.ts`](./legal-content.ts) | TypeScript / JavaScript Module | - | - |
| [`llms.ts`](./llms.ts) | TypeScript / JavaScript Module | - | - |
| [`ratings.ts`](./ratings.ts) | TypeScript / JavaScript Module | - | - |
| [`schema.ts`](./schema.ts) | Constructores de Esquema | `buildAutoRentalSchema`, `buildVehicleProductSchema`, `buildBreadcrumbSchema` | [`@/lib/flota/types`](../flota/types.ts) |
| [`sitemap.ts`](./sitemap.ts) | TypeScript / JavaScript Module | - | - |
| [`taxonomia.ts`](./taxonomia.ts) | TypeScript / JavaScript Module | - | - |

## Invariants & Directory Rules

- All additions, deletions, or public API modifications must be reflected in this index.
- Maintain strict boundary encapsulation and domain layer separation.

<!-- Reconciled by codebase-index -->
