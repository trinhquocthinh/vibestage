import { lazy, Suspense, useEffect, useState } from 'react';
import { PublicStagePage } from '../features/stage-profile/presentation/pages/PublicStagePage/PublicStagePage.js';
import { captureSessionRef } from '../shared/analytics/measurementSession.js';
import { prefetchPublicStageResponse } from '../shared/http/publicStagePrefetch.js';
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
if (typeof window !== 'undefined') {
  const initialRoute = readCurrentAppRoute();
  if (initialRoute.kind === 'public_stage') {
    prefetchPublicStageResponse(initialRoute.handle);
  }
}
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
const AdminModerationPage = lazy(() =>
  import('../features/moderation/presentation/pages/AdminModerationPage/AdminModerationPage.js').then(
    (m) => ({
      default: m.AdminModerationPage,
    }),
  ),
);
const SettingsPage = lazy(() =>
  import('../features/account/presentation/pages/SettingsPage/SettingsPage.js').then((m) => ({
    default: m.SettingsPage,
  })),
);
const LegalPages = lazy(() =>
  import('../shared/pages/LegalPages/LegalPages.js').then((m) => ({
    default: m.LegalPages,
  })),
);

function renderActiveRoute(route: AppRoute, search: string) {
  switch (route.kind) {
    case 'status':
      return <SystemStatusPage />;
    case 'admin_moderation':
      return <AdminModerationPage search={search} />;
    case 'settings':
      return <SettingsPage search={search} />;
    case 'legal':
      return <LegalPages slug={route.slug} />;
    case 'login':
      return <LoginPage search={search} />;
    case 'onboarding_terms':
      return <TermsOnboardingPage search={search} />;
    case 'builder':
      return <StageBuilderPage />;
    case 'public_stage':
      return <PublicStagePage key={route.handle} handle={route.handle} search={search} />;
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
    captureSessionRef();
    const syncRoute = () => {
      captureSessionRef();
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
