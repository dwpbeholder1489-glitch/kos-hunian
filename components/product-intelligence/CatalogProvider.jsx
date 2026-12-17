'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import { useThumbs } from '@/components/media/ListThumb';
import { mediaUrl } from '@/lib/media';
import { catalog } from './data';
import { createRequestCache } from './request-cache.mjs';

const Context = createContext(null);

export function CatalogProvider({ children }) {
  const { kosId, kos, user, ver } = useKos();
  const scope = user?.id && kosId && kos?.business_type === 'retail' ? JSON.stringify([user.id, kosId, ver]) : null;
  // Keep requests in the mounted workspace only; changing account, store, or
  // data version creates a new cache and remounts private child state.
  return <Scope key={scope} kosId={scope ? kosId : null} ver={ver}>{children}</Scope>;
}

function Scope({ kosId, ver, children }) {
  const [state, setState] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [cache] = useState(() => createRequestCache({ max: 16, ttl: 30_000 }));
  const thumbs = useThumbs(kosId, 'product', ver);

  useEffect(() => {
    if (!kosId) return;
    let active = true;
    const controller = new AbortController();
    catalog(kosId, controller.signal).then(
      (rows) => { if (active) setState({ rows }); },
      (error) => { if (active) setState({ error }); },
    );
    return () => { active = false; controller.abort(); };
  }, [kosId, attempt]);

  const products = useMemo(() => state?.rows?.map((row) => ({
    ...row, photo: mediaUrl(thumbs[row.id]),
  })) ?? [], [state, thumbs]);
  const value = { state, products, cache, retry: () => { setState(null); setAttempt((n) => n + 1); } };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useProductCatalog = () => useContext(Context);
