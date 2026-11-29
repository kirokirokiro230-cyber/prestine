"use client";

import { useId, useState } from "react";
import { ArrowCounterClockwise, ListNumbers, Plus, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";
import {
  cmToInches,
  formatMeasurement,
  guideForSystem,
  type MeasurementUnit,
} from "@/lib/size-guide";
import { CHART_LIMITS, guideToChart, type SizeChart } from "@/lib/size-chart";
import type { SizeSystem } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Editor for a product's own size chart.
 *
 * ## What is submitted
 *
 * One hidden field, `sizeChart`: the chart as JSON when the merchant has switched on a chart
 * of their own, or an empty string when they have not. Empty means "use the built-in chart"
 * and clears any chart the product had. The cells are kept as text while typing (a half-typed
 * "16." is not a number yet) and the server does the real validation; nothing here is
 * trusted.
 *
 * ## Where it starts
 *
 * Switching it on copies the built-in chart for the product's size system, so the merchant
 * edits numbers rather than building a table from nothing. For one-size and shoe products
 * there is no built-in chart, so it starts as one blank column with a row per size.
 *
 * ## Matching the size buttons
 *
 * A row is marked for the shopper when its size equals the size they picked, so the labels
 * here have to be the product's size labels. "Match rows to this product's sizes" reads
 * them from the form at the moment of the click, because the size fields are uncontrolled
 * and a copy held in state would be stale as soon as the merchant edited one.
 *
 * Measurements are inches. The storefront offers a centimetre switch worked out from them.
 */

interface EditorRow {
  size: string;
  values: string[];
}

interface EditorChart {
  columns: string[];
  rows: EditorRow[];
}

function toEditor(chart: SizeChart): EditorChart {
  return {
    columns: [...chart.columns],
    rows: chart.rows.map((row) => ({ size: row.size, values: row.values.map(String) })),
  };
}

/** The chart a product starts from when the merchant first switches theirs on. */
function starterChart(system: SizeSystem, sizeLabels: string[]): EditorChart {
  const builtIn = guideForSystem(system);
  if (builtIn) return toEditor(guideToChart(builtIn));

  return {
    columns: ["Measurement"],
    rows: (sizeLabels.length > 0 ? sizeLabels : ["One size"]).map((size) => ({
      size,
      values: [""],
    })),
  };
}

function sizeLabelsIn(form: HTMLFormElement | null): string[] {
  if (!form) return [];
  return new FormData(form)
    .getAll("sizeLabel")
    .map((label) => String(label).trim())
    .filter(Boolean);
}

/**
 * Re-express every typed number in another unit, leaving blanks and half-typed text alone
 * so switching units never throws away what the merchant has not finished typing.
 */
function convertEditor(chart: EditorChart, from: MeasurementUnit, to: MeasurementUnit): EditorChart {
  if (from === to) return chart;

  const convert = (text: string): string => {
    const value = Number(text.trim());
    if (text.trim() === "" || !Number.isFinite(value)) return text;
    return from === "inch" ? formatMeasurement(value, "cm") : String(cmToInches(value));
  };

  return {
    ...chart,
    rows: chart.rows.map((row) => ({ ...row, values: row.values.map(convert) })),
  };
}

/** What a typed value is in the other unit, for the small note under the cell. */
function otherUnitNote(text: string, unit: MeasurementUnit): string | null {
  const value = Number(text.trim());
  if (text.trim() === "" || !Number.isFinite(value) || value <= 0) return null;

  return unit === "inch" ? `${formatMeasurement(value, "cm")} cm` : `${cmToInches(value)} in`;
}

const CELL =
  "w-full min-w-16 rounded-lg border border-line-strong bg-surface px-2 py-2 text-center text-sm text-content tabular-nums focus:border-accent focus:outline-none focus-visible:outline-none";

export function SizeChartEditor({
  defaultChart,
  sizeSystem,
  error,
}: {
  /** The product's saved chart, if it has one. */
  defaultChart?: SizeChart;
  /** The product's current size system, which decides the starting chart. */
  sizeSystem: SizeSystem;
  error?: string;
}) {
  const id = useId();
  const [enabled, setEnabled] = useState(Boolean(defaultChart));
  const [chart, setChart] = useState<EditorChart | null>(
    defaultChart ? toEditor(defaultChart) : null,
  );

  /**
   * The unit the cells are typed in. The merchant may think in centimetres; the stored chart
   * is always inches, so the payload converts back and the storefront's own cm view stays
   * worked out from one set of numbers.
   */
  const [unit, setUnit] = useState<MeasurementUnit>("inch");

  /** What goes in the hidden field: always inches. */
  const payload =
    enabled && chart ? JSON.stringify(convertEditor(chart, unit, "inch")) : "";

  const switchUnit = (next: MeasurementUnit) => {
    if (next === unit) return;
    setChart((current) => (current ? convertEditor(current, unit, next) : current));
    setUnit(next);
  };

  const update = (change: (current: EditorChart) => EditorChart) =>
    setChart((current) => (current ? change(current) : current));

  const canAddColumn = (chart?.columns.length ?? 0) < CHART_LIMITS.maxColumns;
  const canAddRow = (chart?.rows.length ?? 0) < CHART_LIMITS.maxRows;

  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="sizeChart" value={payload} />

      <Checkbox
        label="Use a size chart of my own for this product"
        hint="Off: shoppers see the built-in chart for this size system. On: the table below replaces it, for this product only."
        checked={enabled}
        onChange={(event) => {
          const on = event.target.checked;
          setEnabled(on);

          // Build the starting chart the first time only; switching off and on again keeps
          // whatever was typed.
          if (on && !chart) {
            setChart(
              convertEditor(starterChart(sizeSystem, sizeLabelsIn(event.target.form)), "inch", unit),
            );
          }
        }}
      />

      {enabled && chart ? (
        <div className="flex flex-col gap-4">
          <div
            className="flex items-center gap-3 text-xs"
            role="group"
            aria-label="Unit to type measurements in"
          >
            <span className="text-content-muted">Type measurements in</span>
            {(["inch", "cm"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => switchUnit(option)}
                aria-pressed={unit === option}
                className={cn(
                  "px-1 py-1 transition-colors",
                  unit === option
                    ? "font-medium text-content underline underline-offset-4"
                    : "text-content-subtle hover:text-content",
                )}
              >
                {option === "inch" ? "inches" : "cm"}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                Size chart, measurements in {unit === "inch" ? "inches" : "centimetres"}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="p-1 text-left text-2xs font-medium uppercase tracking-[0.12em] text-content-muted">
                    Size
                  </th>
                  {chart.columns.map((column, columnIndex) => (
                    <th key={columnIndex} scope="col" className="p-1 align-bottom">
                      <input
                        value={column}
                        maxLength={CHART_LIMITS.maxLabelLength}
                        aria-label={`Column ${columnIndex + 1} name`}
                        placeholder="Chest"
                        onChange={(event) =>
                          update((current) => ({
                            ...current,
                            columns: current.columns.map((name, i) =>
                              i === columnIndex ? event.target.value : name,
                            ),
                          }))
                        }
                        className={cn(CELL, "font-semibold")}
                      />
                    </th>
                  ))}
                  <td className="p-1" />
                </tr>

                <tr>
                  <td />
                  {chart.columns.map((_, columnIndex) => (
                    <td key={columnIndex} className="p-0 text-center">
                      <button
                        type="button"
                        disabled={chart.columns.length === 1}
                        onClick={() =>
                          update((current) => ({
                            columns: current.columns.filter((__, i) => i !== columnIndex),
                            rows: current.rows.map((row) => ({
                              ...row,
                              values: row.values.filter((__, i) => i !== columnIndex),
                            })),
                          }))
                        }
                        aria-label={`Remove column ${columnIndex + 1}`}
                        title="Remove column"
                        className="inline-grid size-7 place-items-center text-content-subtle transition-colors hover:text-danger-500 disabled:pointer-events-none disabled:opacity-30"
                      >
                        <Trash size={12} aria-hidden />
                      </button>
                    </td>
                  ))}
                  <td />
                </tr>
              </thead>

              <tbody>
                {chart.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    <th scope="row" className="p-1">
                      <input
                        value={row.size}
                        maxLength={CHART_LIMITS.maxSizeLength}
                        aria-label={`Row ${rowIndex + 1} size`}
                        placeholder="M"
                        onChange={(event) =>
                          update((current) => ({
                            ...current,
                            rows: current.rows.map((r, i) =>
                              i === rowIndex ? { ...r, size: event.target.value } : r,
                            ),
                          }))
                        }
                        className={cn(CELL, "min-w-14 font-semibold")}
                      />
                    </th>

                    {row.values.map((value, columnIndex) => (
                      <td key={columnIndex} className="p-1">
                        <input
                          value={value}
                          inputMode="decimal"
                          aria-label={`${chart.columns[columnIndex] || `Column ${columnIndex + 1}`} for size ${row.size || rowIndex + 1}, in ${unit === "inch" ? "inches" : "centimetres"}`}
                          onChange={(event) =>
                            update((current) => ({
                              ...current,
                              rows: current.rows.map((r, i) =>
                                i === rowIndex
                                  ? {
                                      ...r,
                                      values: r.values.map((v, c) =>
                                        c === columnIndex ? event.target.value : v,
                                      ),
                                    }
                                  : r,
                              ),
                            }))
                          }
                          className={CELL}
                        />
                        <span
                          aria-hidden
                          className="mt-0.5 block h-3.5 text-center text-2xs tabular-nums text-content-subtle"
                        >
                          {otherUnitNote(value, unit)}
                        </span>
                      </td>
                    ))}

                    <td className="p-1 text-center">
                      <button
                        type="button"
                        disabled={chart.rows.length === 1}
                        onClick={() =>
                          update((current) => ({
                            ...current,
                            rows: current.rows.filter((_, i) => i !== rowIndex),
                          }))
                        }
                        aria-label={`Remove size ${row.size || rowIndex + 1}`}
                        title="Remove size"
                        className="inline-grid size-8 place-items-center text-content-subtle transition-colors hover:text-danger-500 disabled:pointer-events-none disabled:opacity-30"
                      >
                        <Trash size={14} aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p id={`${id}-note`} className="text-xs text-content-subtle">
            Measurements of the garment. Type in inches or centimetres; the other unit is shown under each
            number, and shoppers can switch between the two on the product page.
          </p>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canAddRow}
              onClick={() =>
                update((current) => ({
                  ...current,
                  rows: [
                    ...current.rows,
                    { size: "", values: current.columns.map(() => "") },
                  ],
                }))
              }
            >
              <Plus size={13} aria-hidden />
              Add size
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canAddColumn}
              onClick={() =>
                update((current) => ({
                  columns: [...current.columns, ""],
                  rows: current.rows.map((row) => ({ ...row, values: [...row.values, ""] })),
                }))
              }
            >
              <Plus size={13} aria-hidden />
              Add measurement
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(event) => {
                const labels = sizeLabelsIn(event.currentTarget.form);
                if (labels.length === 0) return;

                // Keep numbers already typed for a size that still exists; new sizes start
                // blank so a missing measurement is flagged rather than guessed.
                update((current) => ({
                  ...current,
                  rows: labels.map(
                    (size) =>
                      current.rows.find((row) => row.size === size) ?? {
                        size,
                        values: current.columns.map(() => ""),
                      },
                  ),
                }));
              }}
            >
              <ListNumbers size={13} aria-hidden />
              Match rows to this product&rsquo;s sizes
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (window.confirm("Replace this table with the built-in chart?")) {
                  setChart(
                    convertEditor(
                      starterChart(sizeSystem, chart.rows.map((row) => row.size)),
                      "inch",
                      unit,
                    ),
                  );
                }
              }}
            >
              <ArrowCounterClockwise size={13} aria-hidden />
              Reset to built-in chart
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-danger-500 dark:text-danger-100">
          {error}
        </p>
      ) : null}
    </div>
  );
}
