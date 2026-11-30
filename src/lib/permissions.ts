import type { AdminRole, Permission } from "./types";

/**
 * What each role may do.
 *
 * One table, imported by both the server (`requirePermission`) and the admin sidebar, which
 * is a client component and cannot import `src/server/auth.ts`. The sidebar used to carry
 * its own copy of this table, and two copies of an access-control rule is how one of them
 * ends up more generous than the other. Hiding a menu entry is a courtesy; the server still
 * checks every action and every page.
 *
 * ## Reading and acting are separate on purpose
 *
 * `orders:write` is the everyday fulfilment permission every role holds. It used to be the
 * only one covering anything to do with orders, which meant the lowest role could also send
 * free-form email to any address, issue refunds, read the revenue reports, list every
 * customer and read the audit log. Those are split out so "pack and ship orders" does not
 * quietly include "move money" and "read the whole customer base".
 *
 * | Permission        | owner | manager | staff |
 * | ----------------- | :---: | :-----: | :---: |
 * | orders:write      |   x   |    x    |   x   |
 * | products:write    |   x   |    x    |       |
 * | discounts:write   |   x   |    x    |       |
 * | refunds:write     |   x   |    x    |       |
 * | email:send        |   x   |    x    |       |
 * | reports:read      |   x   |    x    |       |
 * | customers:read    |   x   |    x    |       |
 * | audit:read        |   x   |         |       |
 * | settings:write    |   x   |         |       |
 * | staff:write       |   x   |         |       |
 */
export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  owner: [
    "orders:write",
    "products:write",
    "discounts:write",
    "refunds:write",
    "email:send",
    "reports:read",
    "customers:read",
    "audit:read",
    "settings:write",
    "staff:write",
  ],
  manager: [
    "orders:write",
    "products:write",
    "discounts:write",
    "refunds:write",
    "email:send",
    "reports:read",
    "customers:read",
  ],
  staff: ["orders:write"],
};

export function roleHas(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}