import type { Metadata } from "next";
import { ResetPasswordForm } from "./form";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached from the reset email: /auth/callback has already signed the person in. */
export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
