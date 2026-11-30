import { useEffect, useState } from 'react';
import { PresetCatalogPage } from '../features/studio/presentation/pages/PresetCatalogPage/PresetCatalogPage.js';
import { StudioPage } from '../features/studio/presentation/pages/StudioPage/StudioPage.js';
import { SystemStatusPage } from '../features/system-status/presentation/pages/SystemStatusPage/SystemStatusPage.js';
import { captureInitialReferral } from '../shared/analytics/trackEvent.js';
import { parseAppRoute, readCurrentAppRoute, type AppRoute } from '../shared/routing/appRoute.js';

export function App() {
  const [route, setRoute] = useState<AppRoute>(readCurrentAppRoute);

  useEffect(() => {
    captureInitialReferral();
    const syncRoute = () => {
      captureInitialReferral();
      setRoute(parseAppRoute(window.location.pathname));
    };
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  if (route.kind === 'status') {
    return <SystemStatusPage />;
  }
  if (route.kind === 'studio') {
    return <StudioPage presetRef={route.presetRef} />;
  }
  return <PresetCatalogPage />;
}
