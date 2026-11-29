import { StudioPage } from '../features/studio/presentation/pages/StudioPage/StudioPage.js';
import { SystemStatusPage } from '../features/system-status/presentation/pages/SystemStatusPage/SystemStatusPage.js';

function isStatusRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname;
  return pathname === '/status' || pathname.startsWith('/status/');
}

export function App() {
  if (isStatusRoute()) {
    return <SystemStatusPage />;
  }
  return <StudioPage />;
}
