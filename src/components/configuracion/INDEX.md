# Index: `src/components/configuracion`

**Responsibility**: Componentes visuales e interactivos para la configuración de usuario, gestión de apariencia (modo claro, modo oscuro, sistema) e internacionalización (lenguaje y formatos regionales).
**Architectural Layer**: Presentation / Settings Components

## File Manifest

| File | Role / Pattern | Public Exports / API | Key Dependencies |
| :--- | :--- | :--- | :--- |
| [`ConfiguracionIsland.tsx`](./ConfiguracionIsland.tsx) | Isla React 19: Panel de Configuración de Temas y Región | Componente `<ConfiguracionIsland />` | `@/lib/i18n`, `@/lib/theme`, tokens de color FlotaX |
| [`RetencionPoliticaCard.tsx`](./RetencionPoliticaCard.tsx) | Module / Utility | - | - |

## Invariants & Directory Rules

- All additions, deletions, or public API modifications must be reflected in this index.
- Maintain strict boundary encapsulation and domain layer separation.

<!-- Reconciled by codebase-index -->
