import { useMemo } from 'react';
import { useSystemHealth } from '../../../application/useSystemHealth.js';
import { createHttpSystemHealthAdapter } from '../../../infrastructure/httpSystemHealthAdapter.js';
import './SystemStatusPage.css';

export function SystemStatusPage() {
  const healthPort = useMemo(() => createHttpSystemHealthAdapter(), []);
  const health = useSystemHealth(healthPort);

  return (
    <main className="vs-shell">
      <section className="vs-card" aria-labelledby="vs-heading">
        <h1 id="vs-heading" className="vs-title">
          VibeStage Studio Foundation
        </h1>
        <p className="vs-meta">
          STATUS: {health.status.toUpperCase()} · ENV: {health.environment} · D1: {health.latencyLabel}
        </p>
        {health.errorMessage ? (
          <p role="alert" style={{ color: 'var(--color-danger-text)' }}>
            {health.errorMessage}
          </p>
        ) : null}
        <button className="vs-btn" type="button" onClick={health.refresh}>
          Check Health
        </button>
      </section>
    </main>
  );
}
