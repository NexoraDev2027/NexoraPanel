"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type PanelIntegration = {
  baseUrl: string;
  status: "UNKNOWN" | "ONLINE" | "OFFLINE";
  lastCheckAt: string | null;
  lastError: string | null;
  createdAt: string;
};

type PanelEgg = {
  id: number;
  name: string;
  dockerImages: Record<string, string>;
};

type PanelNest = {
  id: number;
  name: string;
  eggs: PanelEgg[];
};

type IntegrationState =
  | { kind: "loading" }
  | { kind: "ready"; integration: PanelIntegration | null; csrfToken: string; nests: PanelNest[] | null }
  | { kind: "denied"; message: string }
  | { kind: "error"; message: string };

export default function AdminIntegrationsPage() {
  const router = useRouter();
  const [state, setState] = useState<IntegrationState>({ kind: "loading" });
  const [baseUrl, setBaseUrl] = useState("");
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (sessionResponse) => {
        if (sessionResponse.status === 401) {
          router.replace("/login");
          return;
        }
        if (!sessionResponse.ok) {
          throw new Error(`Account request failed with HTTP ${sessionResponse.status}`);
        }
        const session = await sessionResponse.json() as { csrfToken?: string; permissions?: string[] };
        if (!session.csrfToken || !Array.isArray(session.permissions)) {
          throw new Error("The API returned an invalid session response");
        }
        if (!session.permissions.includes("integrations:manage")) {
          setState({ kind: "denied", message: "Your account cannot manage integrations." });
          return;
        }

        const response = await fetch("/api/admin/integrations/pterodactyl", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (response.status === 403) {
          setState({ kind: "denied", message: "Your account cannot manage integrations." });
          return;
        }
        if (!response.ok) {
          throw new Error(`Integration request failed with HTTP ${response.status}`);
        }
        const body = await response.json() as {
          configured?: boolean;
          integration?: PanelIntegration | null;
        };
        if (typeof body.configured !== "boolean" || (body.configured && !body.integration)) {
          throw new Error("The API returned an invalid integration response");
        }
        setState({
          kind: "ready",
          integration: body.integration ?? null,
          csrfToken: session.csrfToken,
          nests: null,
        });
        if (body.integration) {
          setBaseUrl(body.integration.baseUrl);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ kind: "error", message: error instanceof Error ? error.message : "Unable to load integration" });
        }
      });

    return () => controller.abort();
  }, [router]);

  async function configure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "ready" || !token || saving) {
      return;
    }

    setSaving(true);
    setActionError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/integrations/pterodactyl", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": state.csrfToken,
        },
        body: JSON.stringify({ baseUrl, token }),
      });
      const body = await response.json().catch(() => null) as {
        error?: string;
        integration?: PanelIntegration;
      } | null;
      if (!response.ok || !body?.integration) {
        throw new Error(body?.error ?? `Integration configuration failed with HTTP ${response.status}`);
      }
      setState((current) => current.kind === "ready"
        ? { ...current, integration: body.integration ?? null }
        : current);
      setToken("");
      setMessage("Panel credentials were encrypted and saved. Run a connection check to verify API access.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to configure the Panel integration");
    } finally {
      setSaving(false);
    }
  }

  async function checkConnection() {
    if (state.kind !== "ready" || !state.integration || checking) {
      return;
    }

    setChecking(true);
    setActionError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/integrations/pterodactyl/check", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": state.csrfToken },
      });
      const body = await response.json().catch(() => null) as {
        error?: string;
        integration?: PanelIntegration;
        panel?: { totalNodes?: number };
      } | null;
      if (body?.integration) {
        setState((current) => current.kind === "ready"
          ? { ...current, integration: body.integration ?? null }
          : current);
      }
      if (!response.ok) {
        throw new Error(body?.error ?? `Panel API check failed with HTTP ${response.status}`);
      }
      if (typeof body?.panel?.totalNodes !== "number") {
        throw new Error("The API returned an invalid Panel status response");
      }
      setMessage(`Application API connected · ${body.panel.totalNodes} nodes configured.`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to check the Panel API");
    } finally {
      setChecking(false);
    }
  }

  async function loadEggCatalog() {
    if (state.kind !== "ready" || !state.integration || loadingCatalog) {
      return;
    }

    setLoadingCatalog(true);
    setActionError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/integrations/pterodactyl/catalog", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const body = await response.json().catch(() => null) as {
        error?: string;
        data?: { nests?: PanelNest[]; hasMoreNests?: boolean };
      } | null;
      if (!response.ok) {
        throw new Error(body?.error ?? `Egg catalog request failed with HTTP ${response.status}`);
      }
      if (!Array.isArray(body?.data?.nests) || typeof body.data.hasMoreNests !== "boolean") {
        throw new Error("The API returned an invalid Egg catalog response");
      }
      const data = body.data;
      setState((current) => current.kind === "ready"
        ? { ...current, nests: data.nests ?? null }
        : current);
      setMessage(data.hasMoreNests
        ? "First 100 Panel nests loaded. Additional pages are available in Pterodactyl."
        : "Panel nests and Egg metadata loaded. No Egg installation scripts are exposed.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to load the Egg catalog");
    } finally {
      setLoadingCatalog(false);
    }
  }

  return (
    <main className="account-shell">
      <header className="account-header">
        <a className="brand" href="/dashboard" aria-label="Nexora Panel dashboard">
          <img src="/nexora-mark.svg" alt="" width="38" height="38" />
          <span><strong>NEXORA</strong><small>PANEL</small></span>
        </a>
        <a className="subtle-button" href="/dashboard">Back to dashboard</a>
      </header>
      <section className="account-content">
        <div className="eyebrow"><span className="eyebrow-line" /> ADMINISTRATION</div>
        <h1>Pterodactyl integration</h1>
        <p className="account-copy">Connect the Pterodactyl Panel Application API. The token is encrypted at rest and never returned to the browser. This connection check does not create servers.</p>
        {state.kind === "loading" && <p className="account-message">Loading integration...</p>}
        {(state.kind === "denied" || state.kind === "error") && (
          <p className="auth-error" role="alert">{state.message}</p>
        )}
        {actionError && <p className="auth-error" role="alert">{actionError}</p>}
        {message && <p className="node-message" role="status">{message}</p>}
        {state.kind === "ready" && (
          <>
            <form className="node-form" onSubmit={configure}>
              <div className="section-heading">
                <div><h2>Panel Application API</h2><p>Use an HTTPS origin and an Application API token with node read access.</p></div>
              </div>
              <div className="node-form-grid">
                <label>Panel HTTPS origin<input autoComplete="url" onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://panel.example.com" required type="url" value={baseUrl} /></label>
                <label>Application API token<input autoComplete="new-password" onChange={(event) => setToken(event.target.value)} required type="password" value={token} /></label>
              </div>
              <button className="primary-button node-submit" disabled={saving || !token} type="submit">{saving ? "Saving..." : "Save credentials"}</button>
            </form>

            <section className="user-table-card node-list-card" aria-label="Pterodactyl Panel connection status">
              <div className="table-heading"><strong>Connection status</strong><span>APPLICATION API</span></div>
              {state.integration ? (
                <div className="integration-status">
                  <div><span className={`account-status ${state.integration.status === "ONLINE" ? "account-status-active" : ""}`}>{state.integration.status}</span><strong>{state.integration.baseUrl}</strong></div>
                  <small>{state.integration.lastCheckAt ? `Last checked ${new Date(state.integration.lastCheckAt).toLocaleString()}` : "Not checked yet"}</small>
                  {state.integration.lastError && <small className="integration-error">{state.integration.lastError}</small>}
                  <div className="integration-actions">
                    <button className="table-action" disabled={checking} onClick={checkConnection} type="button">{checking ? "Checking..." : "Check connection"}</button>
                    <button className="table-action" disabled={loadingCatalog} onClick={loadEggCatalog} type="button">{loadingCatalog ? "Loading..." : "Load Eggs"}</button>
                  </div>
                </div>
              ) : (
                <div className="account-message">No Panel integration is configured.</div>
              )}
            </section>
            {state.nests && (
              <section className="user-table-card node-list-card" aria-label="Pterodactyl Egg catalog">
                <div className="table-heading"><strong>{state.nests.reduce((count, nest) => count + nest.eggs.length, 0)} Eggs</strong><span>LIVE PANEL CATALOG</span></div>
                {state.nests.length === 0 ? (
                  <div className="account-message">The Panel does not have any readable nests.</div>
                ) : (
                  <div className="egg-nest-list">
                    {state.nests.map((nest) => (
                      <article className="egg-nest" key={nest.id}>
                        <h2>{nest.name} <small>NEST {nest.id}</small></h2>
                        {nest.eggs.length === 0
                          ? <p>No readable Eggs in this nest.</p>
                          : <ul>{nest.eggs.map((egg) => (
                            <li key={egg.id}>
                              <strong>{egg.name}</strong>
                              <span>EGG {egg.id}</span>
                              <small>{Object.keys(egg.dockerImages).join(" · ") || "No Docker images configured"}</small>
                            </li>
                          ))}</ul>}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}
