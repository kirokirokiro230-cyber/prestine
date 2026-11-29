import type { Metadata } from "next";
import { SizeGuideManager } from "@/components/admin/size-guide-manager";
import type { SizeGuideImage } from "@/lib/size-guide-images";
import {
  countProductsByGuide,
  isMissingSizeGuideTable,
  listSizeGuides,
} from "@/server/repositories/size-guides";
import { requirePermission } from "@/server/session";

export const metadata: Metadata = {
  title: "Size guides",
  robots: { index: false, follow: false },
};

export default async function SizeGuidesPage() {
  await requirePermission("products:write");

  /*
   * The table comes from migration 22. If it has not been run, say so plainly instead of
   * showing a generic error page, which would leave the merchant guessing at the cause.
   */
  let guides: SizeGuideImage[] = [];
  let usage: Record<string, number> = {};
  let missingTable = false;

  try {
    [guides, usage] = await Promise.all([listSizeGuides(), countProductsByGuide()]);
  } catch (error) {
    if (isMissingSizeGuideTable(error)) {
      missingTable = true;
    } else {
      throw error;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl leading-tight">Size guides</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
          One picture per kind of garment, such as T-shirt, Shirt or Jacket. Choose the right one
          when you create a product, and shoppers see it from the size guide link on that
          product&rsquo;s page.
        </p>
      </header>

      {missingTable ? (
        <p
          role="alert"
          className="rounded-xl border border-warning-500/40 bg-warning-100/60 px-4 py-3 text-sm text-warning-700"
        >
          Size guides need one more database step. Run{" "}
          <code className="font-mono text-xs">
            supabase/migrations/00000000000022_size_guides.sql
          </code>{" "}
          in the Supabase SQL editor, then reload this page.
        </p>
      ) : (
        <SizeGuideManager guides={guides} usage={usage} />
      )}
    </div>
  );
}
