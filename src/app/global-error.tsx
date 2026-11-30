"use client";

import { useEffect } from "react";

/**
 * Catches a failure in the ROOT layout itself, which no other boundary can.
 *
 * The root layout reads the shop's settings to build the page metadata and constructs a URL
 * from one of them. If that read fails, or the saved address is not a valid URL, every route
 * on the site failed with the framework's default error page. This replaces the whole
 * document, so it brings its own `<html>` and `<body>` and uses no stylesheet, font or data
 * of the site: all of those are what may be broken.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled error in the root layout:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1.25rem",
          padding: "1.5rem",
          textAlign: "center",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
          background: "#f8f5ee",
          color: "#1a1a1a",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "1.75rem", fontWeight: 500 }}>We hit a snag</h1>
        <p style={{ margin: 0, maxWidth: "26rem", fontSize: "0.95rem", lineHeight: 1.6 }}>
          The site could not be loaded just now. Please try again in a moment.
        </p>
        <button
          type="button"
          onClick={reset}
          style={{
            minHeight: "2.75rem",
            padding: "0 1.5rem",
            border: "1px solid #1a1a1a",
            background: "transparent",
            color: "inherit",
            fontSize: "0.8rem",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            cursor: "pointer",
          }}
        >
          Try again
        </button>
        {error.digest ? (
          <p style={{ margin: 0, fontSize: "0.75rem", opacity: 0.6 }}>Reference: {error.digest}</p>
        ) : null}
      </body>
    </html>
  );
}
