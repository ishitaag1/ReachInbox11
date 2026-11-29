import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export interface AsyncState<T> {
  data: T | undefined;
  error: Error | undefined;
  /** True only for the first load (or after deps change) — background refreshes keep showing data. */
  loading: boolean;
  refreshing: boolean;
  reload: () => Promise<void>;
}

/**
 * Runs `fn` on mount / when deps change, optionally re-polls every `pollMs`.
 * Ignores responses from stale calls so fast tab switches never flash old data.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, opts: { pollMs?: number; enabled?: boolean } = {}): AsyncState<T> {
  const { pollMs, enabled = true } = opts;
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const callId = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const run = useCallback(async (background: boolean) => {
    const id = ++callId.current;
    if (background) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await fnRef.current();
      if (id === callId.current) {
        setData(result);
        setError(undefined);
      }
    } catch (e) {
      if (id === callId.current) setError(e as Error);
    } finally {
      if (id === callId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setData(undefined);
    void run(false);
    if (!pollMs) return;
    const t = setInterval(() => void run(true), pollMs);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, pollMs]);

  const reload = useCallback(() => run(true), [run]);
  return { data, error, loading, refreshing, reload };
}
