/**
 * Shape guards for what the browser stores.
 *
 * Local storage is outside the app's control: it can hold anything, left by an older version,
 * edited by hand, or written by another script on the page. These check the fields the app
 * actually reads, so a value that does not fit is discarded instead of crashing the page
 * that reads it. See `createJsonStore`.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const arrayOf =
  <T>(isItem: (item: unknown) => boolean) =>
  (value: unknown): value is T[] =>
    Array.isArray(value) && value.every(isItem);

const optional = (check: (value: unknown) => boolean) => (value: unknown) =>
  value === undefined || check(value);

export const isCartLines = arrayOf<import("./types").CartLine>(
  (line) =>
    isRecord(line) &&
    isString(line.id) &&
    isString(line.productId) &&
    isString(line.slug) &&
    isString(line.name) &&
    isString(line.colorId) &&
    isString(line.colorName) &&
    isString(line.colorHex) &&
    isString(line.size) &&
    isString(line.category) &&
    isFiniteNumber(line.unitPrice) &&
    optional(isFiniteNumber)(line.compareAtPrice) &&
    Number.isInteger(line.quantity) &&
    (line.quantity as number) >= 1,
);

export const isWishlistEntries = arrayOf<import("./types").WishlistEntry>(
  (entry) =>
    isRecord(entry) &&
    isString(entry.productId) &&
    isString(entry.colorId) &&
    isFiniteNumber(entry.addedAt),
);

export const isStringList = arrayOf<string>(isString);

export const isAddresses = arrayOf<import("./types").Address>(
  (address) =>
    isRecord(address) &&
    isString(address.name) &&
    isString(address.line1) &&
    isString(address.city) &&
    isString(address.region) &&
    isString(address.phone) &&
    optional(isString)(address.postalCode),
);

export const isOrderRefs = arrayOf<import("./types").OrderRef>(
  (ref) =>
    isRecord(ref) && isString(ref.id) && isString(ref.email) && isString(ref.placedAt),
);

export const isTimestamp = (value: unknown): value is number => isFiniteNumber(value);