import { randomUUID } from "node:crypto";
import type { AuditAction, AuditEntry } from "@/lib/types";
import { db, insertInto, unwrap } from "./supabase";
import type { AuditLogRow } from "./database.types";

/**
 * Audit trail.
 *
 * Every mutation records who did what to which entity. On a store with more than
 * one member of staff this is the difference between "the price is wrong" and
 * "the price was changed at 14:12 by this account".
 *
 * ## Append-only
 *
 * This used to keep the newest 500 rows and delete the rest on every write. That is the
 * wrong shape for an audit trail: whoever can generate rows can push out the evidence of
 * what they did first. Several hundred failed sign-ins, or uploads, were enough to erase a
 * day of history, and every write paid for two extra queries to maintain the cap.
 *
 * Nothing here deletes now, and migration 27 makes the database refuse to update or delete
 * a row at all. Old entries are removed only by `prune_audit_log`, deliberately, by time.
 *
 * ## A failed audit write must not undo a successful action
 *
 * Callers record AFTER the change has been made. If the audit insert throws, the action
 * has still happened, and reporting it as an error sends the person back to do it again
 * (a second product, a second refund). So a failed write is logged loudly and swallowed.
 * The trade is a gap in the trail on a database fault, which is visible in the server log,
 * against a duplicated destructive action, which is not.
 */

/**
 * Caps on text that can be influenced from outside, such as the email typed on a sign-in
 * form. Without them a single request could write an arbitrarily large row into a table
 * that is never trimmed.
 */
const MAX_ACTOR = 254;
const MAX_ENTITY_ID = 500;
const MAX_SUMMARY = 1000;

const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max)}…` : value;

function fromRow(row: AuditLogRow): AuditEntry {
  return {
    id: row.id,
    at: row.at,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    summary: row.summary,
  };
}

export async function recordAudit(entry: {
  actorId: string | null;
  actorEmail: string;
  action: AuditAction;
  entity: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  try {
    unwrap(
      await insertInto(db(), "audit_log", {
        // The whole UUID. Eight hex characters was fine while the table was capped at 500
        // rows; with no cap, a collision on a 32-bit id becomes likely after tens of
        // thousands of entries, and the colliding write would be lost.
        id: `aud_${randomUUID()}`,
        actor_id: entry.actorId,
        actor_email: clip(entry.actorEmail, MAX_ACTOR),
        action: entry.action,
        entity: entry.entity,
        entity_id: clip(entry.entityId, MAX_ENTITY_ID),
        summary: clip(entry.summary, MAX_SUMMARY),
      }).overrideTypes<unknown, { merge: false }>(),
    );
  } catch (error) {
    // See the note at the top: the action this records has already happened.
    console.error(
      `[audit] could not record ${entry.action} on ${entry.entity} ${entry.entityId}:`,
      error instanceof Error ? error.message : error,
    );
  }
}

export async function listAudit(limit = 100): Promise<AuditEntry[]> {
  const rows = unwrap(
    await db()
      .from("audit_log")
      .select("*")
      .order("at", { ascending: false })
      .limit(limit)
      .overrideTypes<AuditLogRow[], { merge: false }>(),
  );
  return rows.map(fromRow);
}

/** Recent activity for one entity, shown on its detail page. */
export async function auditFor(entity: string, entityId: string): Promise<AuditEntry[]> {
  const rows = unwrap(
    await db()
      .from("audit_log")
      .select("*")
      .eq("entity", entity)
      .eq("entity_id", entityId)
      .order("at", { ascending: false })
      .overrideTypes<AuditLogRow[], { merge: false }>(),
  );
  return rows.map(fromRow);
}
