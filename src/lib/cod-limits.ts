/**
 * How much cash-on-delivery one person can have outstanding.
 *
 * ## Why this exists
 *
 * A COD order is real the moment it is placed: nothing is paid, the parcel is booked with
 * the courier straight away, and if nobody answers the door the shop pays freight both ways.
 * Prepaid orders cannot be abused like that, because the abuser has to pay. So COD is the one
 * payment method where a bored person, a competitor, or a script can cost real money with no
 * money of their own, and the only defence is limiting how many open orders one person can
 * hold.
 *
 * ## Who counts as one person
 *
 * Three things, any of which matches:
 *
 * - the **account**, because that is who is signed in;
 * - the **delivery phone number**, because a second account with a fresh number is the
 *   obvious way round an account limit, but the courier still has to ring the same phone;
 * - the **delivery address** (PIN code plus the first line), because the same flat is the
 *   same flat whoever's name and number are typed.
 *
 * Matching on all three means getting round it takes a new account, a new phone number
 * AND a new address, which costs more than the abuse is worth.
 *
 * ## What counts
 *
 * COD orders that are not cancelled and are either placed in the last 24 hours, or still on
 * their way (processing or shipped) however old. A delivered order stops counting after a
 * day, so a good customer is never locked out of COD by their own history.
 */

/** Pure and imported by the server only; kept out of `src/server` so it can be unit tested. */
export const COD_LIMITS = {
  /** COD orders one person may place in any 24 hours. */
  perDay: 2,
  /** COD orders one person may have in flight (processing or shipped) at once. */
  open: 3,
} as const;

export const COD_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The few fields needed to decide, so the query selects nothing sensitive. */
export interface CodOrderSummary {
  customerId: string | null;
  phone: string;
  line1: string;
  postalCode: string | null;
  status: "processing" | "shipped" | "delivered" | "cancelled";
  placedAt: string;
}

export interface CodIdentity {
  customerId?: string;
  phone: string;
  line1: string;
  postalCode: string;
}

/** The last ten digits, so `+91 98765 43210`, `09876543210` and `9876543210` are one number. */
export function phoneKey(value: string): string {
  return value.replace(/\D/g, "").slice(-10);
}

/**
 * A delivery address reduced to what makes it the same place: the PIN code and the first
 * line with case, spacing and punctuation removed. Deliberately blunt. "Flat 4, 12 Oak St"
 * and "flat 4 12 oak st." are the same address, and a few false matches between neighbours
 * who both typed "Main Road" cost less than letting a repeat address through.
 */
export function addressKey(postalCode: string | null | undefined, line1: string): string {
  const pin = (postalCode ?? "").replace(/\D/g, "");
  const line = line1.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${pin}:${line}`;
}

function sameIdentity(order: CodOrderSummary, who: CodIdentity): boolean {
  if (who.customerId && order.customerId === who.customerId) return true;

  const phone = phoneKey(who.phone);
  if (phone.length >= 10 && phoneKey(order.phone) === phone) return true;

  // An address with no street part would match every order to that PIN code.
  const key = addressKey(who.postalCode, who.line1);
  return !key.endsWith(":") && addressKey(order.postalCode, order.line1) === key;
}

export type CodDecision = { allowed: true } | { allowed: false; reason: string };

/**
 * Whether this person may place another COD order, given the COD orders already on record.
 *
 * The refusal is worded without saying whose orders matched. The phone or the address may
 * belong to someone else's account, and the message must not tell a stranger that.
 */
export function judgeCodOrder(
  existing: CodOrderSummary[],
  who: CodIdentity,
  now: number = Date.now(),
): CodDecision {
  const mine = existing.filter(
    (order) => order.status !== "cancelled" && sameIdentity(order, who),
  );

  const today = mine.filter(
    (order) => now - new Date(order.placedAt).getTime() < COD_WINDOW_MS,
  ).length;

  const open = mine.filter(
    (order) => order.status === "processing" || order.status === "shipped",
  ).length;

  if (today >= COD_LIMITS.perDay || open >= COD_LIMITS.open) {
    return {
      allowed: false,
      reason:
        "Cash on delivery is not available for this order right now, because there are already " +
        "cash-on-delivery orders on its way to this address or phone number. " +
        "Please pay online instead, or wait until those are delivered.",
    };
  }

  return { allowed: true };
}
