import { useEffect, useState } from 'react';
import { LoginPage } from '../features/account/presentation/pages/LoginPage/LoginPage.js';
import { TermsOnboardingPage } from '../features/account/presentation/pages/TermsOnboardingPage/TermsOnboardingPage.js';
import { StageBuilderPage } from '../features/stage-profile/presentation/pages/StageBuilderPage/StageBuilderPage.js';
import { PresetCatalogPage } from '../features/studio/presentation/pages/PresetCatalogPage/PresetCatalogPage.js';
import { StudioPage } from '../features/studio/presentation/pages/StudioPage/StudioPage.js';
import { SystemStatusPage } from '../features/system-status/presentation/pages/SystemStatusPage/SystemStatusPage.js';
import { captureInitialReferral } from '../shared/analytics/trackEvent.js';
import {
  parseAppRoute,
  readCurrentAppRoute,
  readCurrentLocationSearch,
  type AppRoute,
} from '../shared/routing/appRoute.js';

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

  if (locationState.route.kind === 'status') {
    return <SystemStatusPage />;
  }
  if (locationState.route.kind === 'login') {
    return <LoginPage search={locationState.search} />;
  }
  if (locationState.route.kind === 'onboarding_terms') {
    return <TermsOnboardingPage search={locationState.search} />;
  }
  if (locationState.route.kind === 'builder') {
    return <StageBuilderPage />;
  }
  if (locationState.route.kind === 'studio') {
    return <StudioPage presetRef={locationState.route.presetRef} sceneId={locationState.route.sceneId} />;
  }
  return <PresetCatalogPage />;
}
