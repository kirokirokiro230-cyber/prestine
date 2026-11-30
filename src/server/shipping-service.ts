/**
 * Shipment manifestation, as a server-only service.
 *
 * ## Why this is not a server action
 *
 * Manifesting allocates an AWB with Delhivery and debits the account wallet, so
 * it must never be reachable by an anonymous caller. Every export of a
 * `"use server"` module is an individually invocable HTTP endpoint, which makes
 * an action file the wrong home for an operation that spends money.
 *
 * It also has two callers with different authority:
 *
 * - the Cashfree webhook and `reconcilePayment`, which run with no session at
 *   all because the authority is the verified payment, not a user
 * - staff in the admin panel, whose authority is `orders:write`
 *
 * So the operation lives here, unguarded and un-exported to the network, and
 * `src/app/actions/shipping.ts` wraps it in a `requirePermission` gate for the
 * admin path. Gating this function itself would break automatic manifestation,
 * since a webhook has no admin session to present.
 */

import {
  cancelShipment,
  getDelhiveryClient,
  createShipment as createDelhiveryShipment,
} from "@/lib/delhivery";
import { buildShipmentInput } from "@/lib/delhivery/build-shipment";
import { getUserFriendlyError } from "@/lib/delhivery/utils";
import type { Order } from "@/lib/types";
import { announce } from "@/server/notifications";
import { addOrderNote, getOrder } from "@/server/repositories/orders";
import {
  createShipmentChecked,
  getOrderShipments,
  getDefaultPickupLocation,
  hasForwardShipment,
} from "@/server/repositories/shipping";

export type ManifestShipmentResult =
  | { ok: true; waybill: string; trackingUrl: string }
  | { ok: false; error: string };

/**
 * Manifest a Delhivery shipment for an order.
 *
 * Callers are responsible for authorisation. Never export this from a
 * `"use server"` module.
 */
export async function manifestShipmentForOrder(
  orderId: string,
): Promise<ManifestShipmentResult> {
  try {
    const order = await getOrder(orderId);
    if (!order) {
      return { ok: false, error: "Order not found" };
    }

    /*
     * Never spend wallet money on goods that have not been paid for.
     *
     * This function books a courier and debits the Delhivery account, and every caller
     * used to be trusted to have checked first. Three callers pass a verified payment,
     * which is why it worked — but the fourth, the admin "create shipment" button, did
     * not, and nothing here stopped a prepaid order still in `pending` from shipping.
     * Checked at the point the money is spent so it holds however this is reached.
     *
     * COD is allowed unpaid: the cash arrives with the courier by design.
     */
    if (order.status === "cancelled") {
      return { ok: false, error: "That order was cancelled, so it cannot be shipped." };
    }
    if (order.paymentMethod !== "cod" && order.paymentStatus !== "paid") {
      return {
        ok: false,
        error: "That order has not been paid for yet, so it cannot be shipped.",
      };
    }

    /*
     * Guards against double-manifesting, which would pull a second AWB and charge twice.
     * The unique index on forward shipments (migration 25) is the backstop; this is the
     * cheap check that avoids provoking it.
     *
     * Strict: if the database cannot answer, this throws and nothing is booked. The
     * ordinary reader answers "no shipments" on an error, and a guard that reads a database
     * hiccup as "go ahead and spend money" is not a guard.
     */
    if (await hasForwardShipment(orderId)) {
      return { ok: false, error: "Shipment already exists for this order" };
    }

    const pickupLocation = await getDefaultPickupLocation();
    if (!pickupLocation) {
      const error = "No default pickup location configured";
      await announce.shipmentFailed(order.id, error);
      return { ok: false, error };
    }

    const shipmentInput = buildShipmentInput(order, pickupLocation);

    const client = getDelhiveryClient();
    const response = await createDelhiveryShipment(client, shipmentInput);

    if (!response.success || !response.packages || response.packages.length === 0) {
      const error = response.rmk || "Failed to create shipment with Delhivery";
      await announce.shipmentFailed(order.id, error);
      return { ok: false, error };
    }

    const waybill = response.packages[0].waybill?.trim();

    if (!waybill) {
      const error =
        "Delhivery accepted the shipment but did not return a waybill number. " +
        "Check the Delhivery portal before trying again, or this order may be booked twice.";
      await announce.shipmentFailed(order.id, error);
      return { ok: false, error };
    }

    /*
     * Past this point the courier has accepted the booking and the wallet has been
     * charged. What happens next decides whether anyone can find it again, so the result of
     * the write is read, not assumed. It used to be ignored: a failed insert still returned
     * success, so the waybill existed only at Delhivery, the order never learned its
     * tracking number, the tracking sweep could not see it, and trying again booked a
     * second one.
     */
    return await recordBooking(order, waybill, {
      paymentMode: shipmentInput.paymentMode === "COD" ? "cod" : "prepaid",
      weightGrams: shipmentInput.weightGrams,
      codAmount: shipmentInput.codAmount || 0,
      rawResponse: response,
    });
  } catch (error) {
    console.error("[delhivery] manifest failed:", error);

    /*
     * A timeout is the one failure where the booking may well have happened. Delhivery
     * could have created the waybill and charged for it, and the reply simply not arrived.
     * Saying "failed, try again" there is how a second booking gets made, so the message
     * tells staff to look first.
     */
    if ((error as { code?: string } | null)?.code === "TIMEOUT") {
      const message =
        "Delhivery did not answer in time, so it is unknown whether this shipment was created. " +
        "Check the Delhivery portal for this order before creating it again.";
      await announce.shipmentFailed(orderId, message);
      return { ok: false, error: message };
    }

    const friendly = getUserFriendlyError(error);
    // The one that matters most: an empty Delhivery wallet surfaces here, and it stops
    // EVERY order shipping until someone tops it up.
    await announce.shipmentFailed(orderId, friendly);
    return { ok: false, error: friendly };
  }
}

/* ------------------------------------------------------------------ */
/* Recording a booking the courier has already accepted                */
/* ------------------------------------------------------------------ */

/** Tries to save a booking before giving up. A dropped connection is the usual cause. */
const RECORD_ATTEMPTS = 3;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Save a waybill Delhivery has just issued, and be honest about the outcome.
 *
 * There are three, and they are different problems:
 *
 * - **Saved.** The normal case.
 * - **A shipment is already recorded** (the database refused with a unique violation). Either
 *   the same waybill, which means a retry of ours already landed and there is nothing to do,
 *   or a different one, which means a second request booked this order at the same moment
 *   and won. Then THIS booking is surplus and is cancelled with Delhivery, so it is not
 *   collected and charged for.
 * - **Could not be saved.** The waybill exists only at Delhivery. That is the dangerous one,
 *   because the obvious next step (press "Create shipment" again) books a second parcel.
 *   So it is written onto the order where staff will see it, announced, and returned as a
 *   failure that says so.
 */
async function recordBooking(
  order: Order,
  waybill: string,
  details: {
    paymentMode: "cod" | "prepaid";
    weightGrams: number;
    codAmount: number;
    rawResponse: unknown;
  },
): Promise<ManifestShipmentResult> {
  const succeeded = (): ManifestShipmentResult => ({
    ok: true,
    waybill,
    trackingUrl: `https://www.delhivery.com/track/package/${waybill}`,
  });

  let lastError = "unknown error";

  for (let attempt = 1; attempt <= RECORD_ATTEMPTS; attempt += 1) {
    const created = await createShipmentChecked({
      orderId: order.id,
      waybill,
      shipmentType: "forward",
      paymentMode: details.paymentMode,
      weightGrams: details.weightGrams,
      codAmount: details.codAmount,
      shippingCharges: order.totals.shipping,
      rawResponse: details.rawResponse,
    });

    if (created.ok) return succeeded();

    if (created.reason === "duplicate") return resolveDuplicate(order, waybill, succeeded);

    lastError = created.message;
    if (attempt < RECORD_ATTEMPTS) await wait(attempt * 400);
  }

  const error =
    `Delhivery booked waybill ${waybill} for this order, but it could not be saved here ` +
    `(${lastError}). Do NOT press Create shipment again, or a second parcel will be booked. ` +
    `Cancel ${waybill} in the Delhivery portal, or ask a developer to record it.`;

  console.error(`[delhivery] ${order.id}: ${error}`);

  await addOrderNote(order.id, `ACTION NEEDED: ${error}`).catch((noteError) =>
    console.error("[delhivery] could not write the unrecorded-waybill note:", noteError),
  );
  await announce.shipmentFailed(order.id, error);

  return { ok: false, error };
}

/**
 * The database already holds a forward shipment for this order. Decide whether ours is the
 * same booking or an extra one.
 */
async function resolveDuplicate(
  order: Order,
  waybill: string,
  succeeded: () => ManifestShipmentResult,
): Promise<ManifestShipmentResult> {
  const existing = (await getOrderShipments(order.id)).find(
    (shipment) => shipment.shipment_type === "forward",
  );

  // The same waybill is already stored: an earlier attempt of this very booking landed.
  if (existing?.waybill === waybill) return succeeded();

  /*
   * Only cancel when a DIFFERENT waybill is positively on record. If the existing row could
   * not be read, the conflict might have been this very waybill, and cancelling it would
   * cancel the real booking.
   */
  if (existing && existing.waybill !== waybill) await cancelSurplusBooking(order, waybill);

  return { ok: false, error: "Shipment already exists for this order" };
}

/** Cancel a second booking that lost a race, and leave a trace either way. */
async function cancelSurplusBooking(order: Order, waybill: string): Promise<void> {
  try {
    const cancelled = await cancelShipment(getDelhiveryClient(), waybill);

    if (cancelled.success) {
      await addOrderNote(
        order.id,
        `A second shipment request raced this one and booked waybill ${waybill}. It was cancelled with Delhivery; the order keeps its first waybill.`,
      );
      return;
    }

    await addOrderNote(
      order.id,
      `ACTION NEEDED: a second shipment request booked an extra waybill ${waybill}, and Delhivery did not confirm cancelling it (${cancelled.message}). Cancel it in the Delhivery portal before pickup.`,
    );
    await announce.courierCancelFailed(order.id, waybill, cancelled.message);
  } catch (error) {
    console.error(`[delhivery] could not cancel surplus waybill ${waybill}:`, error);

    await addOrderNote(
      order.id,
      `ACTION NEEDED: a second shipment request booked an extra waybill ${waybill}, and cancelling it with Delhivery failed. Cancel it in the Delhivery portal before pickup.`,
    ).catch((noteError) => console.error("[delhivery] could not write the surplus note:", noteError));

    await announce.courierCancelFailed(
      order.id,
      waybill,
      error instanceof Error ? error.message : "Delhivery could not be reached.",
    );
  }
}
