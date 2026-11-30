import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SigninForm } from "@/components/account/signin-form";
import { safeInternalPath } from "@/lib/safe-redirect";
import { currentCustomer } from "@/server/customer-session";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default async function SigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  // `safeInternalPath`, not a `startsWith("/")` test: `/\evil.example` passes that and
  // browsers read it as `//evil.example`, so a signed-in visitor could be bounced off-site.
  const safeNext = safeInternalPath(next, "/account");

  if (await currentCustomer()) redirect(safeNext);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-5 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Link href="/" className="font-display text-2xl tracking-[0.3em] text-content">
            <span className="-mr-[0.3em] pr-[0.3em]">PRESTINE</span>
          </Link>
        </div>

        <div className="border border-line bg-surface p-6">
          <div className="mb-5">
            <h1 className="font-display text-2xl leading-tight">Sign in</h1>
            <p className="mt-1.5 text-xs text-content-muted">
              Welcome back.
            </p>
          </div>

          <SigninForm next={safeNext} />
        </div>

        <p className="mt-6 text-center text-xs text-content-subtle">
          <Link href="/" className="link-underline">
            Return to the store
          </Link>
        </p>
      </div>
    </div>
  );
}
