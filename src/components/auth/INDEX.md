# Index: `src/components/auth`

**Responsibility**: Componentes de autenticación, flujos de acceso OTP, fondos vectoriales automotrices y wizards de inducción de personal operativo.
**Architectural Layer**: Presentation / Auth Domain Components

## Subdirectories & Child Modules

| Subdirectory | Responsibility | Index |
| :--- | :--- | :--- |
| [`assets/`](./assets/) | Biblioteca de primitivas vectoriales SVG nativas para fondos automotrices del flujo de autenticación FlotaX. | [INDEX.md](./assets/INDEX.md) |

## File Manifest

| File | Role / Pattern | Public Exports / API | Key Dependencies |
| :--- | :--- | :--- | :--- |
| [`AuthBlueprintBackground.astro`](./AuthBlueprintBackground.astro) | Componente SSR: Fondo Arquitectónico Fusionado | Componente `<AuthBlueprintBackground />` | [`AuthVectorBackground.tsx`](./AuthVectorBackground.tsx) |
| [`AuthVectorBackground.tsx`](./AuthVectorBackground.tsx) | Orquestador de Fondos Vectoriales SVG Nativos | `default function AuthVectorBackground`, `type AuthBackgroundVariant` | [`assets/`](./assets/) |
| [`CameraPermissionStep.tsx`](./CameraPermissionStep.tsx) | Isla React 19: Permiso de Cámara y Demostración | `CameraPermissionStep`, `default`, `CameraPermissionStepProps`, `CameraPermissionState` | `lucide-react` |
| [`LocationSelectionFlow.tsx`](./LocationSelectionFlow.tsx) | Isla React 19: Selección Progresiva de Ubicación | `LocationSelectionFlow`, `default`, `LocationSelectionFlowProps`, `LocationStep` | `lucide-react`, `@/components/ui/LocationOptionSelectorModal`, `@/lib/geo/colombia` |
| [`LoginFlow.tsx`](./LoginFlow.tsx) | Isla React 19: Flujo OTP y Acceso | Componente `<LoginFlow />` | [`AuthVectorBackground.tsx`](./AuthVectorBackground.tsx), Better Auth client |
| [`LoginForm.astro`](./LoginForm.astro) | Orquestador SSR Formulario de Acceso | Componente `<LoginForm />` | [`LoginFlow.tsx`](./LoginFlow.tsx) |
| [`OperatorOnboardingWizard.tsx`](./OperatorOnboardingWizard.tsx) | Isla React 19: Inducción de Patio y Alta de Flota con Políticas (Abono y Horario) | Componente `<OperatorOnboardingWizard ... />` | `astro:actions`, `astro:transitions/client`, [`LocationSelectionFlow.tsx`](./LocationSelectionFlow.tsx), [`TwoEnvironmentsTutorial.tsx`](./TwoEnvironmentsTutorial.tsx), [`CameraPermissionStep.tsx`](./CameraPermissionStep.tsx), `@/components/flota/FleetPolicyFields` |
| [`TwoEnvironmentsTutorial.tsx`](./TwoEnvironmentsTutorial.tsx) | Isla React 19: Tutorial Interactivo 4 Slides | `TwoEnvironmentsTutorial`, `default`, `TwoEnvironmentsTutorialProps` | `lucide-react` |

## Invariants & Directory Rules

- All additions, deletions, or public API modifications must be reflected in this index.
- Maintain strict boundary encapsulation and domain layer separation.

<!-- Reconciled by codebase-index -->
