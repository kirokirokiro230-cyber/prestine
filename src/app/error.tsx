"use client";

import { useEffect } from "react";

/**
 * The last route-level safety net, one level above the storefront's own `error.tsx`.
 *
 * That one cannot catch a failure in the storefront LAYOUT, which is where the shop's
 * settings, categories and promo codes are read before any page renders. A database that is
 * unreachable for a moment would otherwise show the framework's bare error page on every
 * route. This catches it inside the root layout, so the fonts and theme still load, and
 * offers a way to retry.
 *
 * Deliberately plain: it must not depend on the data that just failed to load.
 */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled error above the storefront layout:", error);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="text-3xl">We hit a snag</h1>
      <p className="max-w-md text-sm leading-relaxed text-content-muted">
        The page could not be loaded just now. Nothing you have done has been lost. Please try
        again in a moment.
      </p>
      <button
        type="button"
        onClick={reset}
        className="min-h-11 border border-line px-6 text-2xs uppercase tracking-[0.14em] transition-colors hover:bg-surface-sunken"
      >
        Try again
      </button>
      {error.digest ? (
        <p data-numeric className="text-xs text-content-subtle">
          Reference: {error.digest}
        </p>
      ) : null}
    </main>
  );
}
