"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/server/audit";
import {
  createSizeGuide,
  deleteSizeGuide,
  getSizeGuide,
  updateSizeGuide,
} from "@/server/repositories/size-guides";
import { PermissionError, requirePermission } from "@/server/session";

/**
 * Size guide actions.
 *
 * Gated on `products:write`, like banners and style hints: this is merchandising, so a
 * manager can add a guide without also being able to change the tax rate.
 */

export interface SizeGuideActionState {
  error?: string;
  success?: string;
}

/**
 * A guide's picture appears on every product that uses it, and the product pages are
 * prerendered, so a change has to refresh all of them, not just the admin list.
 */
function revalidateGuides(): void {
  revalidatePath("/product/[slug]", "page");
  revalidatePath("/admin/size-guides");
  revalidatePath("/admin/products");
}

export async function saveSizeGuideAction(
  _previous: SizeGuideActionState,
  formData: FormData,
): Promise<SizeGuideActionState> {
  try {
    const admin = await requirePermission("products:write");

    const id = String(formData.get("id") ?? "").trim();
    const input = {
      name: String(formData.get("name") ?? ""),
      imageUrl: String(formData.get("imageUrl") ?? ""),
    };

    const guide = id ? await updateSizeGuide(id, input) : await createSizeGuide(input);

    await recordAudit({
      actorId: admin.id,
      actorEmail: admin.email,
      action: id ? "update" : "create",
      entity: "size-guide",
      entityId: guide.id,
      summary: `${id ? "Updated" : "Created"} size guide “${guide.name}”`,
    });

    revalidateGuides();
    return { success: id ? "Size guide updated." : "Size guide created." };
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message };
    return { error: (error as Error).message };
  }
}

export async function deleteSizeGuideAction(formData: FormData): Promise<void> {
  const admin = await requirePermission("products:write");

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  // Read the name first so the audit entry still says what was deleted.
  const guide = await getSizeGuide(id);

  await deleteSizeGuide(id);
  await recordAudit({
    actorId: admin.id,
    actorEmail: admin.email,
    action: "delete",
    entity: "size-guide",
    entityId: id,
    summary: `Deleted size guide “${guide?.name ?? id}”`,
  });

  revalidateGuides();
}
