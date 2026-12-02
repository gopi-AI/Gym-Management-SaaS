'use client';

import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getTenantCacheKey, subscribeTenantCache } from '@/lib/api';

function SessionQueries({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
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
  // a logout, or an organization switch discards the previous cache. Late
  // responses and mutation callbacks retain their old client and cannot reach
  // the new session's tree.
  return <SessionQueries key={cacheKey}>{children}</SessionQueries>;
}
