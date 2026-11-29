"use client";

import { useState } from "react";
import { Ruler } from "@phosphor-icons/react";
import { Drawer } from "@/components/ui/drawer";
import { guideForSystem } from "@/lib/size-guide";
import type { SizeChart } from "@/lib/size-chart";
import type { SizeGuidePicture } from "@/lib/size-guide-images";
import type { SizeSystem } from "@/lib/types";
import { SizeGuideContent } from "./size-guide-content";

/** The merchant's own picture for a product, from Admin → Size guides. */
export type CustomSizeGuide = SizeGuidePicture;

/**
 * Size guide trigger and the drawer it opens.
 *
 * Placed next to the size picker rather than buried in a tab, because "which size am I?" is
 * the question that stops a purchase. A side drawer rather than a centred dialog so the
 * product, and the size buttons it is about, stay in view beside the chart on a wide screen.
 *
 * ## What it shows
 *
 * The merchant can give a product a table of its own (`chart`), a picture (`customGuide`),
 * both or neither. See `SizeGuideContent` for how they combine. With neither, the built-in
 * chart for the size system is shown, and nothing at all when there is none (one size,
 * shoes) instead of a chart for something else.
 */
export function SizeGuideModal({
  system,
  selectedSize,
  chart = null,
  customGuide = null,
}: {
  system: SizeSystem;
  /** The size chosen on the product so far; its row is marked in the chart. */
  selectedSize?: string | null;
  /** The product's own size chart. */
  chart?: SizeChart | null;
  /** The product's own size-guide picture. */
  customGuide?: CustomSizeGuide | null;
}) {
  const [open, setOpen] = useState(false);

  if (!customGuide && !chart && !guideForSystem(system)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-2xs uppercase tracking-[0.1em] text-content-muted transition-colors hover:text-content"
      >
        <Ruler size={13} aria-hidden />
        <span className="link-underline">Size guide</span>
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Size guide"
        widthClass="w-full sm:max-w-[26rem]"
      >
        <SizeGuideContent
          system={system}
          selectedSize={selectedSize}
          chart={chart}
          picture={customGuide}
          className="px-5 pb-6 pt-1"
        />
      </Drawer>
    </>
  );
}
