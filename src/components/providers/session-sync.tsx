"use client";

import { useEffect } from "react";
import { addressStore, orderStore } from "@/lib/stores";

/**
 * Forget a signed-out customer's personal details on this browser.
 *
 * The browser keeps the delivery addresses a shopper saved and the reference + email of each
 * order they placed (the "claim ticket": together they let anyone cancel the order or ask for
 * a return). Nothing removed them at sign-out, so on a shared or borrowed device the next
 * person, signed in or not, was offered the previous customer's saved addresses and could act
 * on their orders.
 *
 * The server knows whether a session exists. This watches that, and when it goes from signed
 * in to signed out it empties those two stores. The "was signed in" marker lives in storage
 * rather than in memory, so it still works when sign-out reloads the page, and nothing is
 * cleared for a visitor who was never signed in, whose local orders are all they have.
 *
 * The bag and saved items are kept: they hold no personal details and losing them on sign-out
 * would be an annoyance, not a protection.
 */
const MARKER = "prestine:was-signed-in";

export function SessionSync({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    try {
      if (signedIn) {
        window.localStorage.setItem(MARKER, "1");
        return;
      }

      if (window.localStorage.getItem(MARKER)) {
        window.localStorage.removeItem(MARKER);
        addressStore.write([]);
        orderStore.write([]);
      }
    } catch {
      // Storage blocked: there is nothing stored to clear.
    }
  }, [signedIn]);

  return null;
}
