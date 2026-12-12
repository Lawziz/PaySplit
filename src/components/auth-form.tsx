"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  const supabase = createClient();

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const formData = new FormData(e.currentTarget);
      const email = String(formData.get("email") || "").trim();
      const password = String(formData.get("password") || "");

      if (mode === "signup") {
        const firstName = String(formData.get("firstName") || "").trim();
        const lastName = String(formData.get("lastName") || "").trim();
        const confirm = String(formData.get("confirmPassword") || "");

        if (password !== confirm) {
          setMessage("Passwords do not match.");
          setBusy(false);
          return;
        }

        if (password.length < 10) {
          setMessage("Use at least 10 characters for your password.");
          setBusy(false);
          return;
        }

        const appUrl = (
          process.env.NEXT_PUBLIC_APP_URL || window.location.origin
        ).replace(/\/$/, "");

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              first_name: firstName,
              last_name: lastName,
            },
            emailRedirectTo: `${appUrl}/auth/callback`,
          },
        });

        if (error) {
          setMessage(error.message);
        } else {
          setMessage(
            "Account created. Check your email for the verification link before signing in."
          );
        }

        setBusy(false);
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          setMessage(error.message);
          setBusy(false);
          return;
        }

        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      setMessage(
        mode === "login"
          ? "Could not reach PaySplit to sign you in. Check your connection and try again."
          : "Could not reach PaySplit to create your account. Check your connection and try again."
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="surface space-y-4 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-bold">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {mode === "login"
            ? "Sign in to manage your salary allocations."
            : "Start organising your salary with PaySplit."}
        </p>
      </div>

      {mode === "signup" && (
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm text-slate-700">
            First name
            <input
              name="firstName"
              required
              className="input mt-2"
              autoComplete="given-name"
            />
          </label>

          <label className="text-sm text-slate-700">
            Last name
            <input
              name="lastName"
              required
              className="input mt-2"
              autoComplete="family-name"
            />
          </label>
        </div>
      )}

      <label className="block text-sm text-slate-700">
        Email address
        <input
          name="email"
          type="email"
          required
          className="input mt-2"
          autoComplete="email"
        />
      </label>

      <label className="block text-sm text-slate-700">
        Password
        <input
          name="password"
          type="password"
          required
          className="input mt-2"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
        />
      </label>

      {mode === "login" && (
        <div className="-mt-2 text-right">
          <Link className="text-sm text-sky-700" href="/forgot-password">
            Forgot password?
          </Link>
        </div>
      )}

      {mode === "signup" && (
        <label className="block text-sm text-slate-700">
          Confirm password
          <input
            name="confirmPassword"
            type="password"
            required
            className="input mt-2"
            autoComplete="new-password"
          />
        </label>
      )}

      {message && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-lg bg-sky-50 p-3 text-sm text-sky-800"
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="btn-primary inline-flex w-full items-center justify-center gap-2 disabled:cursor-wait disabled:opacity-70"
      >
        {busy && (
          <LoaderCircle
            size={18}
            aria-hidden="true"
            className="animate-spin"
          />
        )}

        {busy
          ? mode === "login"
            ? "Signing in…"
            : "Creating account…"
          : mode === "login"
            ? "Sign in"
            : "Create account"}
      </button>

      <p className="text-center text-sm text-muted">
        {mode === "login" ? (
          <>
            New to PaySplit?{" "}
            <Link className="text-sky-700" href="/signup">
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already registered?{" "}
            <Link className="text-sky-700" href="/login">
              Sign in
            </Link>
          </>
        )}
      </p>
    </form>
  );
}