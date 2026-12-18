'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { getSessionCacheKey, isAuthenticated, isSessionStarting, subscribeSession } from '@/lib';

/**
 * Client-side route guard.
 *
 * Renders `children` only when an access token is present, otherwise redirects
 * to the sign-in page. This is a UX guard only — the API remains the source of
 * truth for authorization.
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const session = React.useSyncExternalStore(subscribeSession, getSessionCacheKey, () => null);
  const authenticated = session !== null && isAuthenticated();
  const redirect = session !== null && !authenticated && !isSessionStarting();

  React.useEffect(() => {
    if (redirect) router.replace('/login');
  }, [redirect, router]);

  if (!authenticated) {
    return (
      <div className="page page-center">
        <div className="text-secondary">Loading…</div>
      </div>
    );
  }

  return <>{children}</>;
}
