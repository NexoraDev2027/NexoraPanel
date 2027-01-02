"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type SessionUser = {
  id: string;
  email: string;
  roles: string[];
  createdAt: string;
};

type SessionState =
  | { kind: "loading" }
  | { kind: "ready"; user: SessionUser; csrfToken: string }
  | { kind: "error"; message: string };

export default function DashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<SessionState>({ kind: "loading" });
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) {
        throw new Error(`Account request failed with HTTP ${response.status}`);
      }

      const body = await response.json() as { user?: SessionUser; csrfToken?: string };
      if (!body.user || !body.csrfToken) {
        throw new Error("The API returned an invalid session response");
      }
      setSession({ kind: "ready", user: body.user, csrfToken: body.csrfToken });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setSession({ kind: "error", message: error instanceof Error ? error.message : "Unable to load account" });
      }
    });

    return () => controller.abort();
  }, [router]);

  async function logout() {
    if (session.kind !== "ready") {
      return;
    }
    setLoggingOut(true);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": session.csrfToken },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? `Sign out failed with HTTP ${response.status}`);
      }
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setSession({ kind: "error", message: error instanceof Error ? error.message : "Unable to sign out" });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <main className="account-shell">
      <header className="account-header">
        <a className="brand" href="/" aria-label="Nexora Panel home">
          <img src="/nexora-mark.svg" alt="" width="38" height="38" />
          <span><strong>NEXORA</strong><small>PANEL</small></span>
        </a>
        {session.kind === "ready" && (
          <button className="subtle-button" disabled={loggingOut} onClick={logout} type="button">
            {loggingOut ? "Signing out..." : "Sign out"}
          </button>
        )}
      </header>

      <section className="account-content">
        <div className="eyebrow"><span className="eyebrow-line" /> ACCOUNT</div>
        <h1>Welcome to your panel.</h1>
        {session.kind === "loading" && <p className="account-message">Loading your account...</p>}
        {session.kind === "error" && <p className="auth-error" role="alert">{session.message}</p>}
        {session.kind === "ready" && (
          <>
            <p className="account-copy">Signed in as <strong>{session.user.email}</strong>.</p>
            <div className="account-grid">
              <article className="foundation-card">
                <span className="foundation-number">ACCOUNT</span>
                <div className="foundation-symbol symbol-database">◈</div>
                <h3>Your profile</h3>
                <p>Role assignments are loaded from the authenticated backend session.</p>
                <span className="foundation-state">{session.user.roles.join(" · ").toUpperCase()}</span>
              </article>
              <article className="foundation-card">
                <span className="foundation-number">HOSTING</span>
                <div className="foundation-symbol symbol-node">⌘</div>
                <h3>Servers</h3>
                <p>Server records become available after a hosting node is connected.</p>
                <span className="foundation-state">NO SERVER API CONFIGURED</span>
              </article>
              {session.user.roles.includes("admin") && (
                <article className="foundation-card">
                  <span className="foundation-number">ADMIN</span>
                  <div className="foundation-symbol symbol-server">▣</div>
                  <h3>Administration</h3>
                  <p>Manage accounts and configure trusted Wings nodes through protected APIs.</p>
                  <a className="card-link" href="/admin/users">Manage users <span aria-hidden="true">→</span></a>
                  <a className="card-link" href="/admin/nodes">Manage nodes <span aria-hidden="true">→</span></a>
                  <a className="card-link" href="/admin/integrations">Pterodactyl integration <span aria-hidden="true">→</span></a>
                </article>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
