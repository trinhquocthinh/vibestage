import { lazy, Suspense, useEffect, useState } from 'react';
import { captureInitialReferral } from '../shared/analytics/trackEvent.js';
import {
  parseAppRoute,
  readCurrentAppRoute,
  readCurrentLocationSearch,
  type AppRoute,
} from '../shared/routing/appRoute.js';

const LoginPage = lazy(() =>
  import('../features/account/presentation/pages/LoginPage/LoginPage.js').then((m) => ({
    default: m.LoginPage,
  })),
);
const TermsOnboardingPage = lazy(() =>
  import('../features/account/presentation/pages/TermsOnboardingPage/TermsOnboardingPage.js').then((m) => ({
    default: m.TermsOnboardingPage,
  })),
);
const StageBuilderPage = lazy(() =>
  import('../features/stage-profile/presentation/pages/StageBuilderPage/StageBuilderPage.js').then((m) => ({
    default: m.StageBuilderPage,
  })),
);
const PublicStagePage = lazy(() =>
  import('../features/stage-profile/presentation/pages/PublicStagePage/PublicStagePage.js').then((m) => ({
    default: m.PublicStagePage,
  })),
);
const PresetCatalogPage = lazy(() =>
  import('../features/studio/presentation/pages/PresetCatalogPage/PresetCatalogPage.js').then((m) => ({
    default: m.PresetCatalogPage,
  })),
);
const StudioPage = lazy(() =>
  import('../features/studio/presentation/pages/StudioPage/StudioPage.js').then((m) => ({
    default: m.StudioPage,
  })),
);
const SystemStatusPage = lazy(() =>
  import('../features/system-status/presentation/pages/SystemStatusPage/SystemStatusPage.js').then((m) => ({
    default: m.SystemStatusPage,
  })),
);

function renderActiveRoute(route: AppRoute, search: string) {
  switch (route.kind) {
    case 'status':
      return <SystemStatusPage />;
    case 'login':
      return <LoginPage search={search} />;
    case 'onboarding_terms':
      return <TermsOnboardingPage search={search} />;
    case 'builder':
      return <StageBuilderPage />;
    case 'public_stage':
      return <PublicStagePage key={route.handle} handle={route.handle} />;
    case 'studio':
      return <StudioPage presetRef={route.presetRef} sceneId={route.sceneId} />;
    case 'catalog':
      return <PresetCatalogPage />;
  }
}

export function App() {
  const [locationState, setLocationState] = useState<{ readonly route: AppRoute; readonly search: string }>(
    () => ({
      route: readCurrentAppRoute(),
      search: readCurrentLocationSearch(),
    }),
  );

  useEffect(() => {
    captureInitialReferral();
    const syncRoute = () => {
      captureInitialReferral();
      setLocationState({
        route: parseAppRoute(window.location.pathname),
        search: readCurrentLocationSearch(),
      });
    };
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const suspenseFallback = (
    <div
      style={{
        minHeight: '100dvh',
        background: locationState.route.kind === 'public_stage' ? '#fafafa' : 'var(--color-bg)',
      }}
      aria-hidden="true"
    />
  );

  return (
    <Suspense fallback={suspenseFallback}>
      {renderActiveRoute(locationState.route, locationState.search)}
    </Suspense>
  );
}
