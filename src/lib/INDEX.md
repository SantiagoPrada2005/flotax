# Index: `src/lib`

**Responsibility**: Módulos de soporte técnico transversal, factories de infraestructura (Base de Datos D1, Autenticación Better Auth) y utilidades.
**Architectural Layer**: Infrastructure / Shared Layer

## Subdirectories & Child Modules

| Subdirectory | Responsibility | Index |
| :--- | :--- | :--- |
| [`auth/`](./auth/) | Sistema central de autenticación y autorización (Better Auth, RBAC multi-tenant con soporte de permisos individuales por miembro, sesiones y guards). | [INDEX.md](./auth/INDEX.md) |
| [`caja/`](./caja/) | Dominio financiero y de caja operativa: cálculos de balance, liquidación de depósitos de garantía, repositorio transaccional D1 y exportación de reportes. | [INDEX.md](./caja/INDEX.md) |
| [`dashboard/`](./dashboard/) | Directory `dashboard` | *(No index)* |
| [`db/`](./db/) | Bootstrap defensivo de esquemas D1, diagnósticos de persistencia y seed idempotente de demostración para entornos local, preview y producción. | [INDEX.md](./db/INDEX.md) |
| [`disputas/`](./disputas/) | TODO: Define core domain responsibility of this directory. | [INDEX.md](./disputas/INDEX.md) |
| [`documentos-vehiculo/`](./documentos-vehiculo/) | Directory `documentos-vehiculo` | *(No index)* |
| [`email/`](./email/) | Módulo de envío de correos electrónicos transaccionales para FlotaX sobre Cloudflare Workers (API `send_email`) y dominio `flotax.innovaweb.pro`. | [INDEX.md](./email/INDEX.md) |
| [`flota/`](./flota/) | Dominio de catálogo, especificaciones técnicas, buscador evaluativo de unidades, motor de franjas de disponibilidad, calendario suizo de reservas e inspección R2/waybill de cliente y administración. | [INDEX.md](./flota/INDEX.md) |
| [`geo/`](./geo/) | Catálogo geográfico oficial de Colombia (DANE DIVIPOLA: 32 departamentos + Bogotá D.C. y sus 1,122 municipios) y utilidades de búsqueda normalizada. | [INDEX.md](./geo/INDEX.md) |
| [`i18n/`](./i18n/) | Motor de internacionalización y formatos regionales para FlotaX (Español / English, Colombia / US). | [INDEX.md](./i18n/INDEX.md) |
| [`logger/`](./logger/) | Módulo de logging centralizado, sanitización de datos sensibles (PII/Secretos), gobernanza de errores y alertas tempranas con prevención de tormentas por correo para desarrolladores en Cloudflare Workers y D1. | [INDEX.md](./logger/INDEX.md) |
| [`mantenimientos/`](./mantenimientos/) | Dominio de gestión de mantenimiento, órdenes técnicas de taller, alistamiento de patio, bloqueos operativos y resolución del estado de disponibilidad de la flota en Cloudflare D1. | [INDEX.md](./mantenimientos/INDEX.md) |
| [`media/`](./media/) | Utilidades perimetrales de procesamiento multimedia, compresión de imágenes en el cliente, construcción determinista de claves jerárquicas y streaming con soporte HTTP Range para fotos y videos en Cloudflare R2 (`BUCKET_MULTIMEDIA`). | [INDEX.md](./media/INDEX.md) |
| [`metricas/`](./metricas/) | Dominio de métricas y telemetría operativa de flota: ganancia diaria con vehículos, ocupación mensual (reservas y ganancias por mes), automóviles alquilados y movimientos diarios en COP. | [INDEX.md](./metricas/INDEX.md) |
| [`notificaciones/`](./notificaciones/) | Dominio y motor de notificaciones multi-canal (In-App Fan-Out en D1, Web Push RFC 8292/8291 con WebCrypto y Email transaccional Cloudflare). | [INDEX.md](./notificaciones/INDEX.md) |
| [`pwa/`](./pwa/) | Utilidades de dominio para ejecución como Progressive Web App (PWA) en modo standalone, instalación adaptativa (Android `beforeinstallprompt` e iOS Safari/Chrome), validación de rutas SPA, registro del Service Worker perimetral, caché HTTP privada de navegación y calentamiento de rutas. | [INDEX.md](./pwa/INDEX.md) |
| [`requests/`](./requests/) | Capa ligera nativa de cliente para deduplicación singleflight, caché LRU con SWR y sondeo inteligente consciente de visibilidad/conectividad y backoff exponencial. | [INDEX.md](./requests/INDEX.md) |
| [`retencion/`](./retencion/) | Política de retención y purga diaria de evidencia multimedia (fotos/videos de entrega, devolución y reportes en ruta) en Cloudflare R2 + D1, respetando casos de disputa abiertos (retención legal). | [INDEX.md](./retencion/INDEX.md) |
| [`seo/`](./seo/) | Biblioteca de generación de esquemas Schema.org JSON-LD para entidades de negocio, vehículos y migas de pan. | [INDEX.md](./seo/INDEX.md) |
| [`theme/`](./theme/) | Motor de temas visuales (Claro, Oscuro, Preferencia del Sistema) y persistencia cross-page sin FOUC. | [INDEX.md](./theme/INDEX.md) |
| [`time/`](./time/) | Funciones y utilidades de cliente para manipulación y visualización de fechas y zonas horarias. | [INDEX.md](./time/INDEX.md) |
| [`ubicacion/`](./ubicacion/) | Dominio geoespacial, evaluación de cobertura y recargos por distancia de entregas a domicilio, generación de enlaces externos de navegación (Google Maps / Waze) y cliente perimetral de Mapbox Geocoding v6 con control de cuota diaria en Cloudflare KV. | [INDEX.md](./ubicacion/INDEX.md) |

## File Manifest

| File | Role / Pattern | Public Exports / API | Key Dependencies |
| :--- | :--- | :--- | :--- |
| [`db.ts`](./db.ts) | Factory / Client DB | `getDb(d1Binding)` | `drizzle-orm/d1`, `@cloudflare/workers-types` |
| [`utils.ts`](./utils.ts) | Pure Utilities | - | - |

## Invariants & Directory Rules

- All additions, deletions, or public API modifications must be reflected in this index.
- Maintain strict boundary encapsulation and domain layer separation.

<!-- Reconciled by codebase-index -->
