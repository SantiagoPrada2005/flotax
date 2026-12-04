export {
  isStandalonePwa,
  isSpaInterceptableUrl,
  registerPwaServiceWorker,
} from './standalone';

export {
  type BeforeInstallPromptEvent,
  type BeforeInstallPromptUserChoice,
  type PwaInstallPlatform,
  detectInstallPlatform,
  isInstallPromptDismissed,
  dismissInstallPromptForDays,
  markAppInstalled,
  isAppMarkedInstalled,
  openInstallPromptModal,
} from './install';

export {
  type EstadoPermisoPush,
  type SuscripcionPushSerializada,
  soportaPush,
  estadoPermisoPush,
  obtenerSuscripcionPush,
  suscribirDispositivoPush,
} from './push';

export {
  prefetchHtml,
  prefetchRutasCalientes,
  rutasCalientes,
  initInstantNavigationCache,
  initIntentPrefetch,
  invalidarCacheNavegacionMemoria,
  tieneSnapshotFresco,
  tienePrefetchEnVuelo,
} from './navigation-cache';

export {
  type FlotaxLoadingVariant,
  type FlotaxLoadingOptions,
  activarFlotaxLoading,
  desactivarFlotaxLoading,
  resolverVarianteTransicionPortal,
} from './loading';

export {
  type PageSlideDirection,
  type NavOrderMatch,
  resolveNavTabOrder,
  resolveNavSlideDirection,
  initHorizontalPageTransitions,
} from './page-transitions';
