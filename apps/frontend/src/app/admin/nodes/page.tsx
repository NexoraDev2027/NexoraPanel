"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type HostingNode = {
  id: string;
  name: string;
  baseUrl: string;
  tokenId: string;
  status: "UNKNOWN" | "ONLINE" | "OFFLINE";
  lastCheckAt: string | null;
  lastError: string | null;
  createdAt: string;
};

type SystemInfo = {
  architecture: string;
  cpu_count: number;
  kernel_version: string;
  os: string;
  version: string;
};

type NodePageState =
  | { kind: "loading" }
  | { kind: "ready"; nodes: HostingNode[]; csrfToken: string; canManage: boolean }
  | { kind: "denied"; message: string }
  | { kind: "error"; message: string };

export default function AdminNodesPage() {
  const router = useRouter();
  const [state, setState] = useState<NodePageState>({ kind: "loading" });
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [tokenId, setTokenId] = useState("");
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingNodeId, setCheckingNodeId] = useState<string | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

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
        const session = await sessionResponse.json() as {
          csrfToken?: string;
          permissions?: string[];
        };
        if (!session.csrfToken || !Array.isArray(session.permissions)) {
          throw new Error("The API returned an invalid session response");
        }

        const nodesResponse = await fetch("/api/admin/nodes", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (nodesResponse.status === 401) {
          router.replace("/login");
          return;
        }
        if (nodesResponse.status === 403) {
          setState({ kind: "denied", message: "Your account does not have permission to view hosting nodes." });
          return;
        }
        if (!nodesResponse.ok) {
          throw new Error(`Node list request failed with HTTP ${nodesResponse.status}`);
        }

        const body = await nodesResponse.json() as { data?: HostingNode[] };
        if (!Array.isArray(body.data)) {
          throw new Error("The API returned an invalid node list response");
        }
        setState({
          kind: "ready",
          nodes: body.data,
          csrfToken: session.csrfToken,
          canManage: session.permissions.includes("nodes:manage"),
        });
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: "error",
            message: requestError instanceof Error ? requestError.message : "Unable to load nodes",
          });
        }
      });

    return () => controller.abort();
  }, [router]);

  async function registerNode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "ready" || !state.canManage || submitting) {
      return;
    }

    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/nodes", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": state.csrfToken,
        },
        body: JSON.stringify({ name, baseUrl, tokenId, token }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? `Node registration failed with HTTP ${response.status}`);
      }

      const body = await response.json() as { node?: HostingNode };
      const registeredNode = body.node;
      if (!registeredNode) {
        throw new Error("The API returned an invalid node registration response");
      }
      setState((current) => current.kind === "ready"
        ? { ...current, nodes: [registeredNode, ...current.nodes] }
        : current);
      setName("");
      setBaseUrl("");
      setTokenId("");
      setToken("");
      setMessage("Node credentials were stored encrypted. Run a health check to verify Wings connectivity.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to register node");
    } finally {
      setSubmitting(false);
    }
  }

  async function checkNode(node: HostingNode) {
    if (state.kind !== "ready" || !state.canManage || checkingNodeId) {
      return;
    }

    setCheckingNodeId(node.id);
    setError("");
    setMessage("");
    setSystemInfo(null);
    try {
      const response = await fetch(`/api/admin/nodes/${encodeURIComponent(node.id)}/check`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": state.csrfToken },
      });
      const body = await response.json().catch(() => null) as {
        error?: string;
        node?: HostingNode;
        system?: SystemInfo;
      } | null;
      if (!response.ok) {
        if (body?.node) {
          setState((current) => current.kind === "ready"
            ? { ...current, nodes: current.nodes.map((item) => item.id === body.node?.id ? body.node : item) }
            : current);
        }
        throw new Error(body?.error ?? `Wings health check failed with HTTP ${response.status}`);
      }
      if (!body?.node || !body.system) {
        throw new Error("The API returned an invalid Wings health response");
      }
      const updatedNode = body.node;
      const checkedSystem = body.system;
      setState((current) => current.kind === "ready"
        ? { ...current, nodes: current.nodes.map((item) => item.id === updatedNode.id ? updatedNode : item) }
        : current);
      setSystemInfo(checkedSystem);
      setMessage(`${checkedSystem.os} ${checkedSystem.architecture} · ${checkedSystem.cpu_count} CPU threads · Wings ${checkedSystem.version}`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to check Wings connectivity");
    } finally {
      setCheckingNodeId(null);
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
        <h1>Hosting nodes</h1>
        <p className="account-copy">Register Linux nodes running Pterodactyl Wings. Credentials stay in the backend and are encrypted at rest.</p>
        {state.kind === "loading" && <p className="account-message">Loading nodes...</p>}
        {(state.kind === "denied" || state.kind === "error") && <p className="auth-error" role="alert">{state.message}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="node-message" role="status">{message}</p>}
        {systemInfo && <span className="sr-only">Wings system information received successfully.</span>}

        {state.kind === "ready" && state.canManage && (
          <form className="node-form" onSubmit={registerNode}>
            <div className="section-heading">
              <div><h2>Register a node</h2><p>Use the HTTPS API URL and credentials configured for this Wings instance.</p></div>
            </div>
            <div className="node-form-grid">
              <label>Node name<input autoComplete="off" onChange={(event) => setName(event.target.value)} required value={name} /></label>
              <label>Wings HTTPS origin<input autoComplete="url" onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://node.example.com" required type="url" value={baseUrl} /></label>
              <label>Token ID<input autoComplete="off" onChange={(event) => setTokenId(event.target.value)} required value={tokenId} /></label>
              <label>Wings token<input autoComplete="new-password" onChange={(event) => setToken(event.target.value)} required type="password" value={token} /></label>
            </div>
            <button className="primary-button node-submit" disabled={submitting} type="submit">{submitting ? "Registering..." : "Register node"}</button>
          </form>
        )}

        {state.kind === "ready" && (
          <section className="user-table-card node-list-card" aria-label="Hosting nodes">
            <div className="table-heading"><strong>{state.nodes.length} nodes</strong><span>DATABASE STATUS · CHECK TO REFRESH</span></div>
            {state.nodes.length === 0 ? (
              <div className="account-message">No Wings nodes are registered.</div>
            ) : (
              <div className="user-table-scroll">
                <table className="user-table">
                  <thead><tr><th>Name</th><th>Endpoint</th><th>Status</th><th>Last checked</th><th>Action</th></tr></thead>
                  <tbody>
                    {state.nodes.map((node) => (
                      <tr key={node.id}>
                        <td>{node.name}<small className="node-token-id">{node.tokenId}</small></td>
                        <td>{node.baseUrl}</td>
                        <td><span className={`account-status ${node.status === "ONLINE" ? "account-status-active" : ""}`}>{node.status}</span></td>
                        <td>{node.lastCheckAt ? new Date(node.lastCheckAt).toLocaleString() : "Never checked"}</td>
                        <td>{state.canManage ? (
                          <button
                            className="table-action"
                            disabled={checkingNodeId !== null}
                            onClick={() => checkNode(node)}
                            type="button"
                          >
                            {checkingNodeId === node.id ? "Checking..." : "Check Wings"}
                          </button>
                        ) : "Read only"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </section>
    </main>
  );
}
