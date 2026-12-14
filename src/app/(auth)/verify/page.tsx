import type { Metadata } from "next";
import { VerifyForm } from "./verify-form";

// no-referrer: the token is never sent to another site.
export const metadata: Metadata = { title: "Continue", referrer: "no-referrer" };

/** Landing page for every auth email (sign-up, password reset, email change, invite). */
export default function VerifyPage() {
  return <VerifyForm />;
}
