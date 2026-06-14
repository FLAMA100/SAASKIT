"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  usageCount: number;
  revokedAt: string | null;
}

interface Props {
  canCreate: boolean;
  canRevoke: boolean;
  keys: ApiKeyRow[];
}

export function ApiKeysClient({ canCreate, canRevoke, keys }: Props) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{ name: string; rawKey: string } | null>(null);

  const active = keys.filter((k) => !k.revokedAt);
  const revoked = keys.filter((k) => k.revokedAt);

  return (
    <div className="space-y-6">
      {canCreate && (
        <div className="flex justify-end">
          <Button onClick={() => setCreateOpen(true)}>+ Create API key</Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {active.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No API keys yet. {canCreate ? "Create one to get started." : ""}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {active.map((k) => (
                <KeyRow
                  key={k.id}
                  keyData={k}
                  canRevoke={canRevoke}
                  onChanged={() => router.refresh()}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {revoked.length > 0 && (
        <details className="space-y-2">
          <summary className="text-sm font-medium text-muted-foreground cursor-pointer hover:text-foreground">
            Revoked keys ({revoked.length})
          </summary>
          <Card className="mt-2">
            <CardContent className="p-0">
              <ul className="divide-y divide-border">
                {revoked.map((k) => (
                  <li
                    key={k.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 opacity-60"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{k.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">{k.keyPrefix}…</p>
                    </div>
                    <Badge variant="muted">Revoked</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </details>
      )}

      {createOpen && (
        <CreateKeyModal
          onClose={() => setCreateOpen(false)}
          onCreated={(rawKey, name) => {
            setCreateOpen(false);
            setRevealedKey({ rawKey, name });
            router.refresh();
          }}
        />
      )}

      {revealedKey && (
        <RevealKeyModal
          name={revealedKey.name}
          rawKey={revealedKey.rawKey}
          onClose={() => setRevealedKey(null)}
        />
      )}
    </div>
  );
}

function KeyRow({
  keyData,
  canRevoke,
  onChanged,
}: {
  keyData: ApiKeyRow;
  canRevoke: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function revoke() {
    if (!confirm(`Revoke "${keyData.name}"? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/api-keys/${keyData.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("API key revoked");
        onChanged();
      } else {
        toast.error("Could not revoke key");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="px-4 py-3 flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{keyData.name}</p>
        <p className="text-xs text-muted-foreground font-mono">{keyData.keyPrefix}…</p>
        <p className="text-xs text-muted-foreground mt-1">
          Created {new Date(keyData.createdAt).toLocaleDateString()} · used {keyData.usageCount}{" "}
          times
          {keyData.lastUsedAt &&
            ` · last used ${new Date(keyData.lastUsedAt).toLocaleDateString()}`}
        </p>
      </div>
      {canRevoke && (
        <button
          type="button"
          onClick={revoke}
          disabled={busy}
          className="text-xs text-destructive hover:underline disabled:opacity-50"
        >
          Revoke
        </button>
      )}
    </li>
  );
}

function CreateKeyModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (rawKey: string, name: string) => void;
}) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setError(data.error ?? "Could not create API key.");
      setSubmitting(false);
      return;
    }
    onCreated(data.rawKey, name);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-fade-in"
    >
      <Card className="w-full max-w-md">
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <h2 id="create-title" className="text-lg font-semibold">
              Create API key
            </h2>
            <p className="text-sm text-muted-foreground">
              Give it a memorable name so you can identify it later.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="key-name">Name</Label>
              <Input
                id="key-name"
                autoFocus
                placeholder="Production server"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                maxLength={60}
                disabled={submitting}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {error}
              </p>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                {submitting ? "Creating..." : "Create key"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function RevealKeyModal({
  name,
  rawKey,
  onClose,
}: {
  name: string;
  rawKey: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(rawKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback handled by users selecting the field
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reveal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm"
    >
      <Card className="w-full max-w-lg">
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <h2 id="reveal-title" className="text-lg font-semibold">
              Save your API key
            </h2>
            <p className="text-sm text-muted-foreground">
              This is the <strong>only time</strong> you&apos;ll see <strong>{name}</strong>. Copy
              it now and store it somewhere safe.
            </p>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3 font-mono text-xs break-all select-all">
            {rawKey}
          </div>

          <Button onClick={copy} className="w-full" variant={copied ? "secondary" : "primary"}>
            {copied ? "✓ Copied" : "Copy to clipboard"}
          </Button>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5"
            />
            <span>I&apos;ve saved this key somewhere safe</span>
          </label>

          <Button variant="outline" onClick={onClose} disabled={!confirmed} className="w-full">
            Done
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
