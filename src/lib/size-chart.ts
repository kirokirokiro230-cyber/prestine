import type { SizeGuide } from "./size-guide";

/**
 * A product's own size chart, edited in the product form.
 *
 * The built-in charts in `./size-guide` are shared by every product of a size system. This
 * is the per-product override: when a product has one, it replaces the built-in chart in
 * the size guide drawer.
 *
 * Figures are inches, one per column, in column order. Centimetres are worked out when
 * shown, as for the built-in charts, so the two units cannot disagree.
 */

export interface SizeChartRow {
  /** The size as labelled on the product, e.g. "M". Matches a size button to mark its row. */
  size: string;
  /** Inches, one per column. */
  values: number[];
}

export interface SizeChart {
  /** Column headings, e.g. "Chest". */
  columns: string[];
  rows: SizeChartRow[];
}

export const CHART_LIMITS = {
  maxColumns: 8,
  maxRows: 20,
  maxLabelLength: 20,
  maxSizeLength: 12,
  /** Inches. Well beyond any garment, so a stray extra digit is caught rather than shown. */
  maxValue: 200,
} as const;

/**
 * Turn what a form submitted into a chart, or say why it cannot be one.
 *
 * Takes `unknown` because it is the trust boundary: the input is a hand-editable JSON
 * string from a browser. Values may arrive as numbers or numeric strings (the editor keeps
 * them as text while typing), and a blank one is an error, not a zero: a size chart that
 * says a medium has a 0 inch chest is worse than no chart.
 */
export function parseSizeChart(raw: unknown): { chart: SizeChart } | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "The size chart could not be read." };

  const { columns: rawColumns, rows: rawRows } = raw as { columns?: unknown; rows?: unknown };

  if (!Array.isArray(rawColumns) || !Array.isArray(rawRows)) {
    return { error: "The size chart could not be read." };
  }

  if (rawColumns.length === 0) return { error: "Add at least one measurement column." };
  if (rawColumns.length > CHART_LIMITS.maxColumns) {
    return { error: `Use at most ${CHART_LIMITS.maxColumns} measurement columns.` };
  }
  if (rawRows.length === 0) return { error: "Add at least one size row." };
  if (rawRows.length > CHART_LIMITS.maxRows) {
    return { error: `Use at most ${CHART_LIMITS.maxRows} size rows.` };
  }

  const columns = rawColumns.map((column) => String(column ?? "").trim());
  if (columns.some((column) => !column)) return { error: "Name every measurement column." };
  if (columns.some((column) => column.length > CHART_LIMITS.maxLabelLength)) {
    return { error: `Keep column names under ${CHART_LIMITS.maxLabelLength} characters.` };
  }

  const rows: SizeChartRow[] = [];
  const seen = new Set<string>();

  for (const rawRow of rawRows) {
    const { size: rawSize, values: rawValues } = (rawRow ?? {}) as {
      size?: unknown;
      values?: unknown;
    };

    const size = String(rawSize ?? "").trim();
    if (!size) return { error: "Give every row a size." };
    if (size.length > CHART_LIMITS.maxSizeLength) {
      return { error: `Keep sizes under ${CHART_LIMITS.maxSizeLength} characters.` };
    }
    if (seen.has(size)) return { error: `Size “${size}” appears more than once.` };
    seen.add(size);

    if (!Array.isArray(rawValues) || rawValues.length !== columns.length) {
      return { error: `Fill in every measurement for size “${size}”.` };
    }

    const values: number[] = [];
    for (const rawValue of rawValues) {
      const text = String(rawValue ?? "").trim();
      const value = text === "" ? NaN : Number(text);

      if (!Number.isFinite(value) || value <= 0 || value > CHART_LIMITS.maxValue) {
        return {
          error: `Size “${size}”: enter each measurement in inches, between 0 and ${CHART_LIMITS.maxValue}.`,
        };
      }

      // Two decimals covers quarter and eighth inches, and keeps 16.499999 out of the database.
      values.push(Math.round(value * 100) / 100);
    }

    rows.push({ size, values });
  }

  return { chart: { columns, rows } };
}

/** A stored chart in the shape the size guide table renders. */
export function chartToGuide(chart: SizeChart): SizeGuide {
  return {
    // Position-based keys: two columns may share a name, and a key must not.
    columns: chart.columns.map((label, index) => ({ key: `column-${index}`, label })),
    rows: chart.rows.map((row) => ({ size: row.size, inches: row.values })),
  };
}

/** A built-in chart as an editable one, the starting point for a product's own. */
export function guideToChart(guide: SizeGuide): SizeChart {
  return {
    columns: guide.columns.map((column) => column.label),
    rows: guide.rows.map((row) => ({ size: row.size, values: [...row.inches] })),
  };
}

/** Whether a stored value is a chart the storefront can render. Defensive about old data. */
export function readSizeChart(stored: unknown): SizeChart | undefined {
  if (stored == null) return undefined;
  const parsed = parseSizeChart(stored);
  return "chart" in parsed ? parsed.chart : undefined;
}
