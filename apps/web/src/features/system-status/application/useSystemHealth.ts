import { useCallback, useEffect, useState } from 'react';
import type { SystemHealthPort } from './ports/systemHealthPort.js';
import {
  bindSystemHealthEffect,
  INITIAL_SYSTEM_HEALTH_SNAPSHOT,
  type SystemHealthSnapshot,
} from './resolveSystemHealthState.js';

export interface SystemHealthViewState extends SystemHealthSnapshot {
  readonly refresh: () => void;
}

export function useSystemHealth(port: SystemHealthPort): SystemHealthViewState {
  const [snapshot, setSnapshot] = useState<SystemHealthSnapshot>(INITIAL_SYSTEM_HEALTH_SNAPSHOT);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => bindSystemHealthEffect(port, setSnapshot), [port, reloadTick]);

  const refresh = useCallback(() => {
    setSnapshot(INITIAL_SYSTEM_HEALTH_SNAPSHOT);
    setReloadTick((n) => n + 1);
  }, []);

  return {
    ...snapshot,
    refresh,
  };
}
