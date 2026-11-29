"use client";

import { useActionState, useState } from "react";
import { PencilSimple, Plus, X } from "@phosphor-icons/react";
import {
  deleteSizeGuideAction,
  saveSizeGuideAction,
  type SizeGuideActionState,
} from "@/app/admin/actions/size-guides";
import { ImageUploadField } from "@/components/admin/image-upload";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { MAX_GUIDE_NAME_LENGTH, type SizeGuideImage } from "@/lib/size-guide-images";
import { pluralise } from "@/lib/format";
import { ConfirmSubmit, FormFeedback, Panel, SubmitButton } from "./primitives";

/**
 * Size guide manager: a named picture per garment type.
 *
 * The picture is shown whole (`bg-contain`) rather than cropped to a thumbnail, because a
 * "how to measure" diagram is only useful if the arrows and labels on its edges are visible,
 * and a cropped one makes two different guides look alike in the list.
 *
 * Saving closes the editor. The form is keyed on what is being edited, so it resets between
 * guides, but a create would otherwise leave the new guide's values sitting in a form whose
 * hidden id is still empty, and a second click on Save would try to create it again.
 */
export function SizeGuideManager({
  guides,
  usage,
}: {
  guides: SizeGuideImage[];
  /** How many products use each guide, keyed by guide id. */
  usage: Record<string, number>;
}) {
  /** `null` = closed, `""` = creating, otherwise the id being edited. */
  const [editing, setEditing] = useState<string | null>(null);
  const current = editing ? guides.find((guide) => guide.id === editing) : undefined;

  const [state, action] = useActionState<SizeGuideActionState, FormData>(
    async (previous, formData) => {
      const result = await saveSizeGuideAction(previous, formData);
      if (!result.error) setEditing(null);
      return result;
    },
    {},
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Outside the editor, which closes on success. */}
      <FormFeedback error={editing === null ? undefined : state.error} success={state.success} />

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr] xl:items-start">
        <Panel
          title="Size guides"
          description={
            guides.length === 0
              ? "No size guides yet."
              : `${guides.length} size ${guides.length === 1 ? "guide" : "guides"}. Choose one on each product.`
          }
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(editing === "" ? null : "")}
            >
              <Plus size={13} aria-hidden />
              New size guide
            </Button>
          }
        >
          {guides.length === 0 ? (
            <p className="text-sm text-content-muted">
              Add a guide for each kind of garment, for example T-shirt, Shirt and Jacket, with a
              picture showing how to measure it.
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {guides.map((guide) => {
                const count = usage[guide.id] ?? 0;

                return (
                  <li key={guide.id} className="flex flex-col border border-line">
                    <div
                      role="img"
                      aria-label={`${guide.name} size guide`}
                      className="aspect-4/3 w-full bg-surface-sunken bg-contain bg-center bg-no-repeat"
                      style={{ backgroundImage: `url(${JSON.stringify(guide.imageUrl)})` }}
                    />

                    <div className="flex items-start justify-between gap-3 border-t border-line p-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-medium">{guide.name}</h3>
                        <p className="mt-0.5 text-xs text-content-subtle">
                          {count === 0
                            ? "Not used by any product"
                            : `Used by ${pluralise(count, "product")}`}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(editing === guide.id ? null : guide.id)}
                          aria-label={`Edit “${guide.name}”`}
                          title="Edit"
                          className="grid size-9 place-items-center text-content-muted transition-colors hover:text-content"
                        >
                          <PencilSimple size={14} aria-hidden />
                        </button>

                        <form action={deleteSizeGuideAction}>
                          <input type="hidden" name="id" value={guide.id} />
                          <ConfirmSubmit confirmLabel="Confirm delete">Delete</ConfirmSubmit>
                        </form>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {editing !== null ? (
          <Panel
            title={current ? "Edit size guide" : "New size guide"}
            action={
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close editor"
                className="grid size-8 place-items-center text-content-muted transition-colors hover:text-content"
              >
                <X size={15} aria-hidden />
              </button>
            }
          >
            <FormFeedback error={state.error} />

            {/* Keyed so switching guides resets the uncontrolled inputs and the upload. */}
            <form key={editing} action={action} className="mt-2 flex flex-col gap-5">
              <input type="hidden" name="id" value={current?.id ?? ""} />

              <TextField
                label="Name"
                name="name"
                defaultValue={current?.name}
                maxLength={MAX_GUIDE_NAME_LENGTH}
                hint="Shown in the product form's list, for example T-shirt, Shirt or Jacket."
                required
              />

              <ImageUploadField
                name="imageUrl"
                label="Size guide picture"
                defaultValue={current?.imageUrl}
                hint="The size chart or how-to-measure diagram. Recommended 1200 px wide or more, so the labels stay readable on a phone."
              />

              <div className="flex items-center gap-3">
                <SubmitButton>{current ? "Save changes" : "Create size guide"}</SubmitButton>
                <Button type="button" variant="ghost" size="md" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          </Panel>
        ) : (
          <Panel title="How size guides work">
            <div className="flex flex-col gap-3 text-sm leading-relaxed text-content-muted">
              <p>
                When you create or edit a product, pick one of these in the Sizes section. Its
                picture opens from the &ldquo;Size guide&rdquo; link beside the size buttons on that
                product&rsquo;s page.
              </p>
              <p>
                A product with no size guide chosen keeps showing the built-in chart. Deleting a
                guide returns the products that used it to the built-in chart; the products
                themselves are not touched.
              </p>
              <p>
                Changing a guide&rsquo;s picture updates every product that uses it, so a
                correction is made once.
              </p>
            </div>
            <Button variant="outline" size="md" className="mt-5" onClick={() => setEditing("")}>
              <Plus size={13} aria-hidden />
              New size guide
            </Button>
          </Panel>
        )}
      </div>
    </div>
  );
}
