"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

export function PasswordResetRequestForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const supabase = createClient();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setMessage("");
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      const email = String(formData.get("email") || "").trim();

      const appUrl = (
        process.env.NEXT_PUBLIC_APP_URL || window.location.origin
      ).replace(/\/$/, "");

      const { error: requestError } =
        await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${appUrl}/auth/callback?next=/reset-password`,
        });

      if (requestError) {
        setError(requestError.message);
      } else {
        setMessage(
          "If that email is registered with PaySplit, you'll receive a password reset link shortly."
        );
      }
    } catch {
      setError(
        "Could not send the password reset request. Check your connection and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="surface space-y-5 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-bold">Forgot password?</h1>
        <p className="mt-2 text-sm text-muted">
          Enter your email and we will send a secure reset link.
        </p>
      </div>

      <label className="block text-sm text-slate-700">
        Email address
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="input mt-2"
        />
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="rounded-lg bg-sky-50 p-3 text-sm text-sky-800"
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="btn-primary w-full disabled:opacity-50"
      >
        {busy ? "Sending…" : "Send reset link"}
      </button>

      <p className="text-center text-sm text-muted">
        <Link className="text-sky-700" href="/login">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

export function NewPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const supabase = createClient();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setError("");

    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") || "");
    const confirmation = String(formData.get("confirmPassword") || "");

    if (password.length < 10) {
      setError("Use at least 10 characters for your password.");
      setBusy(false);
      return;
    }

    if (password !== confirmation) {
      setError("Passwords do not match.");
      setBusy(false);
      return;
    }

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        setBusy(false);
        return;
      }

      router.replace("/login?passwordUpdated=1");
      router.refresh();
    } catch {
      setError(
        "Could not update your password. Check your connection and try again."
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="surface space-y-5 p-6 md:p-8">
      <div className="text-center">
        <h1 className="text-2xl font-bold">Reset password</h1>
        <p className="mt-2 text-sm text-muted">
          Choose a new password for your PaySplit account.
        </p>
      </div>

      <label className="block text-sm text-slate-700">
        New password
        <input
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          className="input mt-2"
        />
      </label>

      <label className="block text-sm text-slate-700">
        Confirm password
        <input
          name="confirmPassword"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          className="input mt-2"
        />
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="btn-primary w-full disabled:opacity-50"
      >
        {busy ? "Updating…" : "Continue"}
      </button>
    </form>
  );
}