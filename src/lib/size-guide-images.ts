import { isUploadedImage } from "./uploads";

/**
 * Size guides the merchant manages: a name and a picture.
 *
 * Not to be confused with `SizeGuide` in `./size-guide`, which is the built-in table of
 * measurements. This is the merchant's own picture, chosen per product, and it takes the
 * built-in chart's place on the product page when a product has one.
 */

export interface SizeGuideImage {
  id: string;
  /** What the merchant calls it: "T-shirt", "Jacket". Also the picture's description. */
  name: string;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

/** What the storefront needs of a guide: the picture and what to call it. */
export type SizeGuidePicture = Pick<SizeGuideImage, "name" | "imageUrl">;

export interface SizeGuideImageInput {
  name: string;
  imageUrl: string;
}

export const MAX_GUIDE_NAME_LENGTH = 60;

/**
 * Why a guide cannot be saved, or `null` when it can.
 *
 * Lives here, not only in the form, so a guide can never be stored in a state the
 * storefront cannot render. The image check is the same gate banners use: an upload from
 * this project, or an absolute `https://` URL, and nothing else, so `javascript:` and
 * `data:` never reach an `<img src>`.
 */
export function validateSizeGuide(input: SizeGuideImageInput): string | null {
  const name = input.name.trim();
  if (!name) return "Give the size guide a name, for example “T-shirt”.";
  if (name.length > MAX_GUIDE_NAME_LENGTH) {
    return `Keep the name under ${MAX_GUIDE_NAME_LENGTH} characters.`;
  }

  const image = input.imageUrl.trim();
  if (!image) return "Upload the size guide picture.";
  if (!isUploadedImage(image) && !image.startsWith("https://")) {
    return "Upload a file, or give an absolute https:// URL to one hosted elsewhere.";
  }

  return null;
}
