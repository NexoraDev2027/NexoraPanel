"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type AdminUser = {
  id: string;
  email: string;
  isActive: boolean;
  roles: string[];
  createdAt: string;
};

type UserListState =
  | { kind: "loading" }
  | { kind: "ready"; users: AdminUser[]; total: number; currentUserId: string; csrfToken: string; canManage: boolean }
  | { kind: "denied"; message: string }
  | { kind: "error"; message: string };

export default function AdminUsersPage() {
  const router = useRouter();
  const [state, setState] = useState<UserListState>({ kind: "loading" });
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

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

      const session = await response.json() as {
        user?: { id?: string };
        csrfToken?: string;
        permissions?: string[];
      };
      if (!session.user?.id || !session.csrfToken || !Array.isArray(session.permissions)) {
        throw new Error("The API returned an invalid session response");
      }

      const usersResponse = await fetch("/api/admin/users?limit=50", {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (usersResponse.status === 401) {
        router.replace("/login");
        return;
      }
      if (usersResponse.status === 403) {
        setState({ kind: "denied", message: "Your account does not have permission to view this page." });
        return;
      }
      if (!usersResponse.ok) {
        throw new Error(`User list request failed with HTTP ${usersResponse.status}`);
      }

      const body = await usersResponse.json() as { data?: AdminUser[]; pagination?: { total?: number } };
      if (!Array.isArray(body.data) || typeof body.pagination?.total !== "number") {
        throw new Error("The API returned an invalid user list response");
      }
      setState({
        kind: "ready",
        users: body.data,
        total: body.pagination.total,
        currentUserId: session.user.id,
        csrfToken: session.csrfToken,
        canManage: session.permissions.includes("users:manage"),
      });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setState({ kind: "error", message: error instanceof Error ? error.message : "Unable to load users" });
      }
    });

    return () => controller.abort();
  }, [router]);

  async function updateUserStatus(user: AdminUser) {
    if (state.kind !== "ready" || !state.canManage || pendingUserId) {
      return;
    }

    setPendingUserId(user.id);
    setActionError("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/status`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": state.csrfToken,
        },
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? `Account update failed with HTTP ${response.status}`);
      }

      const body = await response.json() as { user?: AdminUser };
      if (!body.user) {
        throw new Error("The API returned an invalid account update response");
      }
      setState((current) => current.kind === "ready"
        ? { ...current, users: current.users.map((item) => item.id === body.user?.id ? body.user : item) }
        : current);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to update account");
    } finally {
      setPendingUserId(null);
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
        <h1>Customer accounts</h1>
        <p className="account-copy">This list is fetched from the backend and requires the <code>users:read</code> permission.</p>
        {state.kind === "loading" && <p className="account-message">Loading accounts...</p>}
        {(state.kind === "denied" || state.kind === "error") && (
          <p className="auth-error" role="alert">{state.message}</p>
        )}
        {actionError && <p className="auth-error" role="alert">{actionError}</p>}
        {state.kind === "ready" && (
          <section className="user-table-card" aria-label="Customer accounts">
            <div className="table-heading"><strong>{state.total} accounts</strong><span>LIVE API DATA</span></div>
            {state.users.length === 0 ? (
              <div className="account-message">No accounts have been created.</div>
            ) : (
              <div className="user-table-scroll">
                <table className="user-table">
                  <thead>
                    <tr><th>Email</th><th>Roles</th><th>Status</th><th>Created</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {state.users.map((user) => (
                      <tr key={user.id}>
                        <td>{user.email}</td>
                        <td>{user.roles.join(", ")}</td>
                        <td><span className={`account-status ${user.isActive ? "account-status-active" : ""}`}>{user.isActive ? "Active" : "Suspended"}</span></td>
                        <td>{new Date(user.createdAt).toLocaleDateString()}</td>
                        <td>
                          {state.canManage && user.id !== state.currentUserId ? (
                            <button
                              className="table-action"
                              disabled={pendingUserId !== null}
                              onClick={() => updateUserStatus(user)}
                              type="button"
                            >
                              {pendingUserId === user.id ? "Updating..." : user.isActive ? "Suspend" : "Reactivate"}
                            </button>
                          ) : state.canManage ? "Current account" : "Read only"}
                        </td>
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
