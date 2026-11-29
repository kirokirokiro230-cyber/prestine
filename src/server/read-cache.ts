import { revalidateTag, unstable_cache } from "next/cache";

/**
 * A cross-request cache for the storefront's shared reads.
 *
 * ## Why this exists
 *
 * Every page renders on request, and the storefront layout alone reads settings,
 * categories, collections, products and promo codes before anything page-specific
 * starts. Each is a round trip to Postgres, so a page that does no work of its own
 * (`/about`) still took about half a second. `React.cache` only collapses repeats inside
 * one request; it does nothing for the next shopper.
 *
 * ## How it stays correct
 *
 * - **Writes empty it.** Every repository function that changes cached data calls
 *   `bustStorefrontCache()` once the write has succeeded, so an edit in the admin panel
 *   shows on the very next storefront request, which is the contract the root layout
 *   documents. The cache lives in Next's shared data cache, so this reaches every server
 *   instance rather than only the one that took the write.
 * - **Time backs it up.** An edit made outside the app (the Supabase dashboard, a
 *   migration) cannot call `bustStorefrontCache`, so entries also expire after
 *   `DEFAULT_TTL_SECONDS`.
 * - **Money does not read from it.** Checkout recomputes prices from the repositories
 *   directly. A cached price is acceptable for display and never for charging.
 *
 * Results are stored as JSON, so cached loaders must return plain data.
 */

/** Longest an out-of-band edit can stay invisible. */
const DEFAULT_TTL_SECONDS = 60;

/** One tag for everything cached here: any storefront-affecting write empties all of it. */
const STOREFRONT_TAG = "storefront";

/**
 * Wrap a loader so its result is shared across requests.
 *
 * Outside a Next request (a script, a test run with the database) there is no data cache
 * to use and `unstable_cache` throws; the loader simply runs uncached there.
 */
export function cachedRead<T>(key: string, load: () => Promise<T>): () => Promise<T> {
  const cached = unstable_cache(load, ["storefront-read", key], {
    tags: [STOREFRONT_TAG],
    revalidate: DEFAULT_TTL_SECONDS,
  });

  return async () => {
    try {
      return await cached();
    } catch (error) {
      if (error instanceof Error && /incrementalCache missing/i.test(error.message)) {
        return load();
      }
      throw error;
    }
  };
}

/**
 * Drop everything `cachedRead` holds. Call after a write to storefront data has succeeded.
 *
 * Never throws: it follows a write that has already happened, and failing here would
 * report a successful save as an error. Outside a Next request there is nothing to drop.
 * `expire: 0` makes the next read fetch fresh data instead of serving a stale entry while
 * it refreshes in the background.
 */
export function bustStorefrontCache(): void {
  try {
    revalidateTag(STOREFRONT_TAG, { expire: 0 });
  } catch {
    // No request scope (script or test), so no shared cache to empty.
  }
}
