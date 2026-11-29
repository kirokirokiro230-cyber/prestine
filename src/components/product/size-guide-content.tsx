"use client";

import { useState } from "react";
import { Minus, Plus } from "@phosphor-icons/react";
import {
  formatMeasurement,
  guideForSystem,
  unitLabel,
  type MeasurementUnit,
} from "@/lib/size-guide";
import { chartToGuide, type SizeChart } from "@/lib/size-chart";
import type { SizeGuidePicture } from "@/lib/size-guide-images";
import type { SizeSystem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { MeasureDiagram } from "./measure-diagram";

/**
 * The size guide itself: a chart, an inch/centimetre switch, and how to measure.
 *
 * Shared by the drawer on a product page and by the full `/size-guide` page, so a shopper
 * sees the same thing in both and a correction is made once.
 *
 * ## Two collapsible sections
 *
 * Native `<details>` rather than a script: it works before the page has hydrated, is
 * keyboard and screen-reader operable as it stands, and both sections start open so
 * nothing is hidden from someone who just wants the numbers.
 *
 * ## The chart
 *
 * A real table with header scopes. When the shopper has already chosen a size, its row is
 * marked, so the answer to "what are the measurements of the one I picked?" is the first
 * thing they see.
 */
export function SizeGuideContent({
  system,
  selectedSize,
  chart = null,
  picture = null,
  defaultUnit = "inch",
  showAdvice = true,
  className,
}: {
  system: SizeSystem;
  /** The size currently chosen on the product, if any. Its row is highlighted. */
  selectedSize?: string | null;
  /** The product's own size chart. Replaces the built-in table. */
  chart?: SizeChart | null;
  /** The product's own how-to-measure picture. Replaces the built-in diagrams. */
  picture?: SizeGuidePicture | null;
  defaultUnit?: MeasurementUnit;
  /** The closing "between two sizes?" paragraph. The full page says it once, not twice. */
  showAdvice?: boolean;
  className?: string;
}) {
  const [unit, setUnit] = useState<MeasurementUnit>(defaultUnit);

  /*
   * What the merchant has set decides what is shown, and the built-in material is only
   * ever the fallback for a product they have not touched:
   *
   * - A chart of their own replaces the built-in table.
   * - A picture of their own replaces the built-in "how to measure" diagrams.
   * - Setting either one switches the built-in diagrams off, because they are drawn for a
   *   T-shirt and would contradict a chart or picture made for a jacket.
   * - A picture with no chart shows the picture alone: the built-in table holds T-shirt
   *   numbers, which would sit beside a jacket's own diagram as a second, wrong answer.
   */
  const customised = Boolean(chart || picture);
  const guide = chart ? chartToGuide(chart) : picture ? null : guideForSystem(system);

  if (!guide && !picture) return null;

  const isTops = system === "alpha";

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {guide ? (
      <GuideSection title="Size chart">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <caption className="sr-only">
              {isTops || customised ? "Garment measurements by size" : "Measurements by waist size"}, in{" "}
              {unitLabel(unit).toLowerCase()}
            </caption>
            <thead>
              <tr>
                <td className="border border-line p-2" aria-hidden />
                {guide.columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className="border border-line px-2 py-2 text-2xs font-semibold uppercase tracking-[0.04em] text-content"
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {guide.rows.map((row) => {
                const selected = selectedSize === row.size;

                return (
                  <tr key={row.size} className={cn(selected && "bg-accent-soft/60")}>
                    <th
                      scope="row"
                      aria-current={selected ? "true" : undefined}
                      className="border border-line px-2 py-2 text-sm font-medium text-content"
                    >
                      {row.size}
                    </th>
                    {row.inches.map((value, index) => (
                      <td
                        key={guide.columns[index].key}
                        data-numeric
                        className="border border-line px-2 py-2 text-sm tabular-nums text-content"
                      >
                        {formatMeasurement(value, unit)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <p className="text-content-muted" aria-live="polite">
          Measurements are in {unitLabel(unit)}
        </p>

        <div className="flex items-center gap-3" role="group" aria-label="Unit">
          {(["inch", "cm"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setUnit(option)}
              aria-pressed={unit === option}
              className={cn(
                "px-1 py-1 transition-colors",
                unit === option
                  ? "text-content underline underline-offset-4"
                  : "text-content-subtle hover:text-content",
              )}
            >
              {option}
            </button>
          ))}
        </div>
        </div>
      </GuideSection>
      ) : null}

      {picture ? (
        <GuideSection title="How to measure">
          {/*
            A plain <img>: the picture is the merchant's, of any shape, and a diagram is
            unreadable if it is cropped. It is held to a modest height (`object-contain`,
            so nothing is cut) because a tall portrait diagram otherwise fills the whole
            drawer; the link opens it full size for anyone who needs the detail.
            White behind it because size charts are usually drawn for a white page and a
            transparent PNG would otherwise vanish into the dark theme.
          */}
          <a
            href={picture.imageUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open the ${picture.name} size guide picture full size`}
            className="block bg-white p-2"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={picture.imageUrl}
              alt={`${picture.name}: how to measure`}
              className="mx-auto h-auto max-h-[min(20rem,45vh)] w-auto max-w-full object-contain"
            />
          </a>
          <p className="mt-2 text-2xs text-content-subtle">Tap the picture to open it full size.</p>
        </GuideSection>
      ) : null}

      {customised ? null : (
      <GuideSection title="How to measure">
        {isTops ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-surface-sunken p-2">
                <MeasureDiagram side="front" />
              </div>
              <div className="bg-surface-sunken p-2">
                <MeasureDiagram side="back" />
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs leading-relaxed">
              <Definition term="Chest">
                Around the fullest part of the garment, just under the sleeves.
              </Definition>
              <Definition term="Length">
                From the top of the shoulder at the collar, straight down to the hem.
              </Definition>
              <Definition term="Shoulder">
                Across the back, from one shoulder seam to the other.
              </Definition>
              <Definition term="Sleeve">From the shoulder seam to the hem of the sleeve.</Definition>
            </dl>

            <p className="mt-4 text-xs leading-relaxed text-content-muted">
              The easiest check: lay a tee you already own and like on a flat surface, measure it
              the same way, and pick the size closest to it.
            </p>
          </>
        ) : (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs leading-relaxed">
            <Definition term="Waist">
              At the natural waist, the narrowest point, usually just above the navel.
            </Definition>
            <Definition term="Hip">
              Around the fullest part, roughly 8&quot; below the natural waist.
            </Definition>
            <Definition term="Inseam">
              From the crotch seam to the hem of a pair that already fits you well.
            </Definition>
            <Definition term="Leg opening">Across the hem, laid flat, doubled.</Definition>
          </dl>
        )}
      </GuideSection>
      )}

      {showAdvice ? (
        <p className="mt-4 text-xs leading-relaxed text-content-muted">
          Between two sizes? Take the larger for a relaxed fit and the smaller for a closer one.
          If you are still unsure, send us your measurements and we will tell you which size we
          would send.
        </p>
      ) : null}
    </div>
  );
}

/** A heading that opens and closes its content. Starts open. */
function GuideSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details open className="group border-b border-line pb-4 last-of-type:border-b-0">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 border-b border-line py-3 [&::-webkit-details-marker]:hidden">
        <h3 className="font-sans text-sm font-semibold uppercase leading-tight tracking-[0.04em] text-content">
          {title}
        </h3>
        <Minus size={16} aria-hidden className="hidden shrink-0 group-open:block" />
        <Plus size={16} aria-hidden className="shrink-0 group-open:hidden" />
      </summary>
      <div className="pt-4">{children}</div>
    </details>
  );
}

function Definition({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-content">{term}</dt>
      <dd className="mt-0.5 text-content-muted">{children}</dd>
    </div>
  );
}
