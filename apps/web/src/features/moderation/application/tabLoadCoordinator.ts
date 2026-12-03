import type { AsyncPanelState } from './orchestrateAdminOps.js';

export type TabLoaderFn<T> = () => Promise<{
  readonly state: AsyncPanelState<T>;
  readonly forbiddenCode?: string;
}>;

// Bộ điều phối vòng đời tải dữ liệu cho từng tab: chống treo skeleton khi đổi tab nhanh & tránh fetch thừa sau Refresh.
export function createTabLoadCoordinator<T>() {
  let loadedNonce = -1;
  return {
    hasLoaded: () => loadedNonce >= 0,
    sync(
      active: boolean,
      nonce: number,
      loader: TabLoaderFn<T>,
      setState: (next: AsyncPanelState<T>) => void,
      onForbidden: (code: string) => void,
    ): () => void {
      if (!active || loadedNonce === nonce) return () => {};
      let alive = true;
      setState({ status: 'loading' });
      void loader().then((result) => {
        if (!alive) return;
        if (result.forbiddenCode) {
          onForbidden(result.forbiddenCode);
          return;
        }
        loadedNonce = nonce;
        setState(result.state);
      });
      return () => {
        alive = false;
      };
    },
  };
}
