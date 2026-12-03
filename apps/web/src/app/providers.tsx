'use client';

import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getTenantCacheKey, subscribeTenantCache, SessionChangedError } from '@/lib/api';

function SessionQueries({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, error) => !(error instanceof SessionChangedError) && count < 1,
          },
        },
      })
  );

  React.useEffect(() => () => queryClient.clear(), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

export default function Providers({ children }: { children: React.ReactNode }) {
  const cacheKey = React.useSyncExternalStore(
    subscribeTenantCache,
    getTenantCacheKey,
    () => 'server:no-organization',
  );

  // Remount the cache and its consumers together, including local component
  // state. The key covers BOTH the authenticated principal/session and the
  // selected organization, so a user switch (even with a null organization),
  // a logout, or an organization switch discards the previous cache.
  // The API and data hooks separately check the originating context because
  // outstanding requests and callbacks can outlive this provider.
  return <SessionQueries key={cacheKey}>{children}</SessionQueries>;
}
