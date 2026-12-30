"use client";

import { useEffect, useState } from "react";

type HealthResponse = {
  service: string;
  status: string;
  scope: string;
  timestamp: string;
  uptimeSeconds: number;
};

type ConnectionState =
  | { kind: "checking" }
  | { kind: "connected"; health: HealthResponse }
  | { kind: "unavailable"; message: string };

const navigation = [
  { label: "Overview", active: true },
  { label: "Servers", active: false },
  { label: "Nodes", active: false },
  { label: "Activity", active: false },
  { label: "Settings", active: false },
];

export default function Home() {
  const [connection, setConnection] = useState<ConnectionState>({ kind: "checking" });

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/health", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`API returned HTTP ${response.status}`);
        }

        const health = (await response.json()) as HealthResponse;
        if (health.service !== "nexora-api" || health.status !== "running") {
          throw new Error("API health response did not match the expected contract");
        }

        setConnection({ kind: "connected", health });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setConnection({
          kind: "unavailable",
          message: error instanceof Error ? error.message : "Unknown connection error",
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="panel-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Nexora Panel home">
          <img src="/nexora-mark.svg" alt="" width="38" height="38" />
          <span>
            <strong>NEXORA</strong>
            <small>PANEL</small>
          </span>
        </a>
        <div className="workspace-label">CONTROL PLANE</div>
        <nav aria-label="Main navigation">
          {navigation.map((item) => (
            <span
              className={`nav-item${item.active ? " nav-item-active" : ""}`}
              aria-current={item.active ? "page" : undefined}
              key={item.label}
            >
              <span className="nav-indicator" />
              {item.label}
              {!item.active && <span className="nav-soon">Planned</span>}
            </span>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="node-glyph" aria-hidden="true">⌘</span>
          <span>
            <strong>Node connection</strong>
            <small>Wings setup required</small>
          </span>
          <span className="status-dot status-muted" aria-label="Not configured" />
        </div>
      </aside>

      <section className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><b>/</b> Overview</div>
          <div className="topbar-right">
            <span className="environment-tag">SELF-HOSTED</span>
            <a className="sign-in-link" href="/login">Sign in <span aria-hidden="true">→</span></a>
            <span className="avatar" aria-label="Account">N</span>
          </div>
        </header>

        <div className="dashboard">
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> CONTROL CENTER</div>
              <h1>Your infrastructure,<br /><span>in one place.</span></h1>
              <p className="welcome-copy">
                A secure foundation for managing game servers and applications across your own nodes.
              </p>
            </div>
            <div className="orb-wrap" aria-hidden="true">
              <div className="orb"><div className="orb-core" /></div>
              <div className="orb-ring orb-ring-one" />
              <div className="orb-ring orb-ring-two" />
              <span className="orbit-point orbit-point-one" />
              <span className="orbit-point orbit-point-two" />
            </div>
          </div>

          <section className="section-block" aria-labelledby="system-status-heading">
            <div className="section-heading">
              <div>
                <h2 id="system-status-heading">Control plane status</h2>
                <p>Live process health from the Nexora API</p>
              </div>
              <span className="live-label"><span className="live-pulse" /> LIVE CHECK</span>
            </div>

            <div className="status-card">
              <div className={`status-icon ${connection.kind === "connected" ? "status-icon-ok" : connection.kind === "unavailable" ? "status-icon-error" : ""}`}>
                {connection.kind === "checking" ? "…" : connection.kind === "connected" ? "✓" : "!"}
              </div>
              <div className="status-copy">
                <strong>
                  {connection.kind === "checking"
                    ? "Checking API connection"
                    : connection.kind === "connected"
                      ? "API process is running"
                      : "API connection unavailable"}
                </strong>
                <span>
                  {connection.kind === "checking"
                    ? "Waiting for a response from the backend."
                    : connection.kind === "connected"
                      ? `Process uptime ${formatUptime(connection.health.uptimeSeconds)} · ${connection.health.scope} check`
                      : `${connection.message}. Start the backend with npm run dev:backend.`}
                </span>
              </div>
              <span className={`health-pill health-${connection.kind}`}>
                {connection.kind === "checking" ? "CHECKING" : connection.kind === "connected" ? "RUNNING" : "OFFLINE"}
              </span>
            </div>
          </section>

          <section className="section-block next-steps" aria-labelledby="next-steps-heading">
            <div className="section-heading">
              <div>
                <h2 id="next-steps-heading">Foundation in progress</h2>
                <p>Infrastructure capabilities become available as their services are configured.</p>
              </div>
            </div>
            <div className="foundation-grid">
              <article className="foundation-card">
                <span className="foundation-number">01</span>
                <div className="foundation-symbol symbol-database">◈</div>
                <h3>Persistent data</h3>
                <p>SQLite-backed identities, permissions, and encrypted node records.</p>
                <span className="foundation-state">DATABASE SETUP · UPCOMING</span>
              </article>
              <article className="foundation-card">
                <span className="foundation-number">02</span>
                <div className="foundation-symbol symbol-node">⌘</div>
                <h3>Trusted nodes</h3>
                <p>Backend-only Wings communication with explicit node credentials.</p>
                <span className="foundation-state">WINGS INTEGRATION · UPCOMING</span>
              </article>
              <article className="foundation-card">
                <span className="foundation-number">03</span>
                <div className="foundation-symbol symbol-server">▣</div>
                <h3>Isolated servers</h3>
                <p>Per-server lifecycle and resource controls delegated to Wings.</p>
                <span className="foundation-state">PROVISIONING · UPCOMING</span>
              </article>
            </div>
          </section>
          <footer className="dashboard-footer">
            <span>© 2026 NEXORA PANEL</span>
            <span>OPEN SOURCE · SELF-HOSTED · BUILT FOR CONTROL</span>
          </footer>
        </div>
      </section>
      <div className="snowfall" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => (
          <span className={`snowflake snowflake-${index + 1}`} key={index} />
        ))}
      </div>
    </main>
  );
}

function formatUptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}
