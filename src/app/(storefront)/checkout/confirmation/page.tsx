import type { Metadata } from "next";
import { Suspense } from "react";
import { ConfirmationView } from "@/components/checkout/confirmation-view";
import { ProductGrid } from "@/components/product/product-grid";
import { SectionHeading } from "@/components/ui/section-heading";
import { ConfirmationSkeleton } from "@/components/ui/skeleton";
import { bestSellers, storeSettings } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Order confirmed",
  robots: { index: false, follow: false },
};

/**
 * "You may also like", fetched on its own.
 *
 * This used to be awaited alongside the settings before the page rendered anything, so
 * the shopper's confirmation sat behind a full product query it only needs at the very
 * bottom. Rendered inside its own Suspense boundary it streams in after the order.
 */
async function Recommendations() {
  const products = await bestSellers(4);
  if (products.length === 0) return null;

  return (
    <section className="mt-20">
      <SectionHeading
        eyebrow="Goes with what you bought"
        title="You may also like"
        align="center"
        className="mb-10"
      />
      <ProductGrid products={products} columns={4} />
    </section>
  );
}

export default async function ConfirmationPage() {
  // Already requested by the storefront layout, so this is a per-request cache hit.
  const settings = await storeSettings();

  return (
    // The order id comes from the query string, which makes this a client
    // boundary; Suspense keeps the shell streaming while it resolves. The
    // fallback matches ConfirmationView's own loading render exactly (both use
    // ConfirmationSkeleton), so this never shows two different loading treatments
    // back to back.
    <Suspense fallback={<ConfirmationSkeleton />}>
      <ConfirmationView
        recommendations={
          <Suspense fallback={null}>
            <Recommendations />
          </Suspense>
        }
        settings={{
          currency: settings.currency,
          locale: settings.locale,
          email: settings.email,
          // The same range checkout promised, rather than a fixed 3 to 5.
          deliveryDaysMin: settings.deliveryDaysMin,
          deliveryDaysMax: settings.deliveryDaysMax,
        }}
      />
    </Suspense>
  );
}
