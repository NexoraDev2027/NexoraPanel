"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type LoginResponse = {
  user?: {
    email?: string;
  };
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? `Sign in failed with HTTP ${response.status}`);
      }

      const body = await response.json() as LoginResponse;
      if (!body.user?.email) {
        throw new Error("The API returned an invalid sign-in response");
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <a className="auth-brand" href="/" aria-label="Nexora Panel home">
        <img src="/nexora-mark.svg" alt="" width="42" height="42" />
        <span><strong>NEXORA</strong><small>PANEL</small></span>
      </a>
      <section className="auth-card" aria-labelledby="login-heading">
        <div className="eyebrow"><span className="eyebrow-line" /> SECURE ACCESS</div>
        <h1 id="login-heading">Welcome back.</h1>
        <p>Sign in to your Nexora control plane.</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="email">Email address</label>
          <input
            autoComplete="username"
            autoFocus
            id="email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
          <label htmlFor="password">Password</label>
          <input
            autoComplete="current-password"
            id="password"
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="primary-button" disabled={submitting} type="submit">
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <a className="back-link" href="/">Back to Nexora overview</a>
      </section>
      <p className="auth-footer">SELF-HOSTED · YOUR INFRASTRUCTURE · YOUR CONTROL</p>
    </main>
  );
}
