/**
 * Delhivery Webhook Endpoint
 *
 * Receives status updates from Delhivery and updates database.
 * POST /api/webhooks/delhivery
 */

import { NextRequest, NextResponse } from 'next/server';
import { handleWebhook, type ProcessedWebhookData } from '@/lib/delhivery/webhook';
import { callRpc, db } from '@/server/supabase';
import { afterResponse } from '@/server/email/after-response';
import { syncWaybills } from '@/server/tracking-sync';

/**
 * Record a pushed scan, then let the tracking sync decide what it means.
 *
 * ## Why this does not write the status itself
 *
 * It used to write the pushed status straight onto the shipment and derive "picked up" and
 * "delivered" from the status TEXT with `includes('picked')` and `includes('delivered')`.
 * Those match "Not Picked", "Undelivered", "Not Delivered" and "RTO Delivered", so a failed
 * delivery attempt set `delivered_at`. That column is write-once (`coalesce`) and the sweep
 * stops polling a shipment once it is set, so one failed attempt could end tracking for a
 * parcel that had not arrived, and open the returns window from a delivery that never
 * happened. It also never moved the order, so even a genuine "Delivered" left the order
 * `processing`. And it wrote whatever arrived with no regard for order, so a late-delivered
 * old event could overwrite a newer status.
 *
 * Now the push is a prompt. The scan is stored (idempotent, so a repeated delivery is
 * harmless) and `syncWaybills` asks Delhivery's pull API about that waybill and applies the
 * answer through the same code the scheduled sweep uses. One definition of picked up and
 * delivered (the courier's own date fields), one path that advances the order, and nothing
 * the courier sends out of order can move a status backwards.
 *
 * Goes through the shared lazy client in `src/server/supabase.ts` rather than constructing
 * its own, for the reason documented on `repositories/shipping.ts`: a client built at module
 * scope turns a missing variable into a crash on import.
 */
async function processWebhookData(data: ProcessedWebhookData): Promise<void> {
  const { waybill, statusCode, status, scanDatetime, location, instructions } = data;

  if (scanDatetime) {
    const { error: scanError } = await callRpc(db(), 'add_shipping_scan', {
      p_waybill: waybill,
      p_scan_datetime: scanDatetime,
      p_scan_type: 'UD',
      p_scan_status: status,
      p_status_code: statusCode,
      p_location: location,
      p_instructions: instructions,
      p_raw_data: data.rawPayload,
    });

    // Secondary to the sync below, which re-reads the whole history anyway.
    if (scanError) {
      console.error('Failed to add shipping scan:', scanError.message);
    }
  }

  /*
   * After the response, not before it. Delhivery's own notes warn that a slow answer times out
   * on their side and the scan is missed, and the pull API plus a few database writes is not
   * fast. Nothing is lost if this fails: the scan above is already stored and the scheduled
   * sweep reads the same data, which is the arrangement 	racking-sync.ts describes (push for
   * latency, pull for correctness).
   */
  afterResponse(async () => {
    try {
      await syncWaybills([waybill]);
    } catch (error) {
      console.error(`[delhivery] could not sync  after a push:`, error);
    }
  });
}
export async function POST(request: NextRequest) {
  const webhookSecret = process.env.DELHIVERY_WEBHOOK_SECRET?.trim();

  /*
   * No secret, no endpoint — the same fail-closed shape as the Cashfree webhook.
   * 503 because the fault is configuration, not the caller. This route writes
   * shipment status with the Supabase service role, so it must never run
   * unauthenticated.
   */
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'Delhivery webhooks are not configured, so this endpoint is disabled.' },
      { status: 503 },
    );
  }

  try {
    // Raw text before anything parses it — the signature covers these exact bytes.
    const rawBody = await request.text();
    const signature = request.headers.get('x-delhivery-signature');

    const result = await handleWebhook(
      rawBody,
      signature,
      webhookSecret,
      processWebhookData
    );

    if (!result.success) {
      if (result.unauthorized) {
        console.error('[delhivery] webhook signature did not match; rejecting.');
        return NextResponse.json({ error: result.message }, { status: 401 });
      }
      // Our side failed (the database, or Delhivery's pull API): a 5xx so the sender retries.
      if (result.retryable) {
        return NextResponse.json({ error: result.message }, { status: 500 });
      }
      return NextResponse.json({ error: result.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
