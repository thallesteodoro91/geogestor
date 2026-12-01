import { useCallback, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Merge synchronous changes too (e.g. clearing several filters in one action). */
export function useListUrlState() {
  const [params, setParams] = useSearchParams();
  const latest = useRef(params);
  useLayoutEffect(() => { latest.current = params; }, [params]);
  const update = useCallback((changes: Record<string, string | null>, replace = true) => {
    const next = new URLSearchParams(latest.current);
    Object.entries(changes).forEach(([key, value]) => { if (value == null || value === '') next.delete(key); else next.set(key, value); });
    latest.current = next;
    setParams(next, { replace });
  }, [setParams]);
  return { params, update };
}

/** Only explicit page actions move focus, and only after their results arrive. */
export function useListPageNavigation({ page, resolvedPage, ready, failed, scope }: {
  page: number; resolvedPage: number | undefined; ready: boolean; failed: boolean; scope: string;
}) {
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const pending = useRef<{ page: number; scope: string } | null>(null);
  useLayoutEffect(() => {
    const request = pending.current;
    if (!request) return;
    if (failed || request.scope !== scope) { pending.current = null; return; }
    if (!ready || page !== resolvedPage || request.page !== page) return;

    const frame = window.requestAnimationFrame(() => {
      const results = resultsRef.current;
      if (pending.current !== request || request.page !== page || !results) return;
      pending.current = null;
      results.focus({ preventScroll: true });
      results.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [page, resolvedPage, ready, failed, scope]);
  const resultsAnchor = useCallback((node: HTMLParagraphElement | null) => { resultsRef.current = node; }, []);
  const preparePage = useCallback((next: number) => { pending.current = { page: next, scope }; }, [scope]);
  const adjustPage = useCallback((next: number) => { if (pending.current) pending.current.page = next; }, []);
  return { resultsAnchor, preparePage, adjustPage };
}
