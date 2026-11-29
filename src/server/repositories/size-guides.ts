import { randomUUID } from "node:crypto";
import {
  validateSizeGuide,
  type SizeGuideImage,
  type SizeGuideImageInput,
} from "@/lib/size-guide-images";
import { db, insertInto, unwrap, updateTable } from "../supabase";
import type { ProductRow, SizeGuideRow } from "../database.types";

/**
 * Merchant-managed size guides: a name and a picture, chosen per product.
 *
 * Table from migration 22. Everything here throws if that migration has not been run;
 * callers that must not fail because of it (the product page) catch and carry on.
 */

function fromRow(row: SizeGuideRow): SizeGuideImage {
  return {
    id: row.id,
    name: row.name,
    imageUrl: row.image_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Whether an error means "migration 22 has not been run", rather than a real failure. */
export function isMissingSizeGuideTable(error: unknown): boolean {
  return /size_guides|size_guide_id|schema cache/i.test((error as Error)?.message ?? "");
}

export async function listSizeGuides(): Promise<SizeGuideImage[]> {
  const rows = unwrap(
    await db()
      .from("size_guides")
      .select("*")
      .order("name", { ascending: true })
      .overrideTypes<SizeGuideRow[], { merge: false }>(),
  );
  return rows.map(fromRow);
}

/**
 * Guides for the product form's dropdown, or none if they cannot be read.
 *
 * The product editor is core and size guides are an extra, so a missing table (migration 22
 * not run) or a database blip must not stop anyone editing a price. The form hides the
 * field when the list is empty.
 */
export async function listSizeGuidesForForm(): Promise<SizeGuideImage[]> {
  try {
    return await listSizeGuides();
  } catch (error) {
    if (!isMissingSizeGuideTable(error)) {
      console.error("[size-guides] could not load size guides:", error);
    }
    return [];
  }
}

export async function getSizeGuide(id: string): Promise<SizeGuideImage | undefined> {
  const row = unwrap(
    await db()
      .from("size_guides")
      .select("*")
      .eq("id", id)
      .maybeSingle()
      .overrideTypes<SizeGuideRow, { merge: false }>(),
  );
  return row ? fromRow(row) : undefined;
}

/** How many products use each guide, keyed by guide id, for the admin list. */
export async function countProductsByGuide(): Promise<Record<string, number>> {
  const rows = unwrap(
    await db()
      .from("products")
      .select("size_guide_id")
      .not("size_guide_id", "is", null)
      .overrideTypes<Array<Pick<ProductRow, "size_guide_id">>, { merge: false }>(),
  );

  const counts: Record<string, number> = {};
  for (const row of rows) {
    if (row.size_guide_id) counts[row.size_guide_id] = (counts[row.size_guide_id] ?? 0) + 1;
  }
  return counts;
}

function assertValid(input: SizeGuideImageInput): void {
  const problem = validateSizeGuide(input);
  if (problem) throw new Error(problem);
}

/** The unique index on `lower(name)` is the real guard; this turns its error into English. */
function friendly(error: { message: string; code?: string }): Error {
  if (error.code === "23505" || /size_guides_name_key|duplicate key/i.test(error.message)) {
    return new Error("There is already a size guide with that name.");
  }
  return new Error(error.message);
}

export async function createSizeGuide(input: SizeGuideImageInput): Promise<SizeGuideImage> {
  assertValid(input);

  const { data, error } = await insertInto(db(), "size_guides", {
    id: `sg_${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    image_url: input.imageUrl.trim(),
  })
    .select("*")
    .single()
    .overrideTypes<unknown, { merge: false }>();

  if (error) throw friendly(error);
  return fromRow(data as SizeGuideRow);
}

export async function updateSizeGuide(
  id: string,
  input: SizeGuideImageInput,
): Promise<SizeGuideImage> {
  assertValid(input);

  const { data, error } = await updateTable(db(), "size_guides", {
    name: input.name.trim(),
    image_url: input.imageUrl.trim(),
    updated_at: new Date().toISOString(),
  })
    .eq("id", id)
    .select("*")
    .maybeSingle()
    .overrideTypes<unknown, { merge: false }>();

  if (error) throw friendly(error);
  if (!data) throw new Error("That size guide no longer exists.");
  return fromRow(data as SizeGuideRow);
}

/** Products that used it fall back to the built-in chart: `on delete set null`. */
export async function deleteSizeGuide(id: string): Promise<void> {
  const { error } = await db().from("size_guides").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
