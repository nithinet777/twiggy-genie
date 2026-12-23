"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Copy, KeyRound, Trash2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

interface TokenRow {
  id: string;
  name: string;
  tokenPrefix: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export default function ConnectPage() {
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [name, setName] = useState("Cursor / Claude Desktop");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://your-deployment.vercel.app");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setOrigin(window.location.origin);
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const loadTokens = useCallback(async () => {
    const res = await fetch("/api/tokens");
    if (!res.ok) {
      setError("Please sign in on the home page first to manage MCP tokens.");
      return;
    }
    const data = (await res.json()) as { tokens: TokenRow[] };
    setTokens(data.tokens);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/tokens")
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setError("Please sign in on the home page first to manage MCP tokens.");
          return;
        }
        const data = (await res.json()) as { tokens: TokenRow[] };
        if (active) setTokens(data.tokens);
      })
      .catch(() => {
        if (active) setError("Could not load tokens.");
      });
    return () => {
      active = false;
    };
  }, []);

  const createToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: { token: string };
      error?: { message?: string };
    };
    if (!res.ok || !data.token) {
      setError(data.error?.message || "Could not create token.");
      return;
    }
    setNewToken(data.token.token);
    await loadTokens();
  };

  const revoke = async (id: string) => {
    const res = await fetch("/api/tokens", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) await loadTokens();
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const tokPlaceholder = newToken ?? "<YOUR_BEARER_TOKEN>";
  const mcpUrl = `${origin}/mcp`;

  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: { Authorization: `Bearer ${tokPlaceholder}` },
        },
      },
    },
    null,
    2
  );

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            mcpUrl,
            "--header",
            `Authorization: Bearer ${tokPlaceholder}`,
          ],
        },
      },
    },
    null,
    2
  );

  const inspectorCmd = `npx @modelcontextprotocol/inspector --transport http --server-url ${mcpUrl} --header "Authorization: Bearer ${tokPlaceholder}"`;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Genie
        </Link>

        <h1 className="font-display mt-4 text-3xl font-bold tracking-tight">Connect MCP Clients</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Remote endpoint: <code className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs">{mcpUrl}</code>.
          Tokens are 32-byte random secrets stored only as SHA-256 hashes.
        </p>

        <form
          onSubmit={createToken}
          className="mt-6 flex flex-wrap gap-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Token label"
            className="min-w-[200px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)]"
          >
            <KeyRound className="h-4 w-4" />
            Create token
          </button>
        </form>

        {newToken && (
          <div className="mt-4 rounded-2xl border-2 border-[var(--accent)] bg-[var(--accent-soft)] p-4">
            <p className="text-xs font-bold text-[var(--accent)]">
              Copy this token now — it won&apos;t be shown again:
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-lg bg-[var(--surface)] px-3 py-2 text-xs">
                {newToken}
              </code>
              <button
                type="button"
                onClick={() => copyText("tok", newToken)}
                className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white"
              >
                {copied === "tok" ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-[var(--danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--danger)]">
            {error}
          </div>
        )}

        <section className="mt-8 space-y-4">
          <h2 className="font-display text-xl font-bold">Client Snippets</h2>
          {[
            { id: "cursor", label: "Cursor (.cursor/mcp.json)", code: cursorConfig },
            { id: "claude", label: "Claude Desktop (via mcp-remote)", code: claudeConfig },
            { id: "inspector", label: "MCP Inspector CLI", code: inspectorCmd },
          ].map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold">{item.label}</span>
                <button
                  type="button"
                  onClick={() => copyText(item.id, item.code)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--surface-muted)]"
                >
                  <Copy className="h-3 w-3" />
                  {copied === item.id ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-[var(--bg)] p-3 text-xs">{item.code}</pre>
            </div>
          ))}
        </section>

        <section className="mt-8">
          <h2 className="font-display text-xl font-bold">Your Tokens</h2>
          <div className="mt-3 space-y-2">
            {tokens.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No tokens created yet.</p>
            ) : (
              tokens.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold">
                      {t.name}{" "}
                      <code className="ml-1 text-xs text-[var(--text-muted)]">{t.tokenPrefix}…</code>
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {t.revokedAt ? "Revoked" : "Active"} · Created{" "}
                      {new Date(t.createdAt).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  {!t.revokedAt && (
                    <button
                      type="button"
                      onClick={() => void revoke(t.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)] px-2.5 py-1 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
