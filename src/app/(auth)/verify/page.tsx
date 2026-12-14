import type { Metadata } from "next";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Continue" };

/** Landing page for every auth email (sign-up, password reset, email change, invite). */
export default function VerifyPage() {
  return <VerifyForm />;
}
