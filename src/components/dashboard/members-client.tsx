"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import type { MemberRole } from "@/lib/db/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import { getInitials } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Member {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  role: MemberRole;
  createdAt: string;
}

interface PendingInvite {
  id: string;
  email: string;
  role: MemberRole;
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
}

interface Props {
  currentUserId: string;
  canInvite: boolean;
  canRemove: boolean;
  canChangeRole: boolean;
  members: Member[];
  invitations: PendingInvite[];
}

export function MembersClient({
  currentUserId,
  canInvite,
  canRemove,
  canChangeRole,
  members,
  invitations,
}: Props) {
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <div className="space-y-6">
      {canInvite && (
        <div className="flex justify-end">
          <Button onClick={() => setInviteOpen(true)}>+ Invite member</Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Name</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Role</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <MemberRow
                    key={m.id}
                    member={m}
                    isMe={m.userId === currentUserId}
                    canRemove={canRemove}
                    canChangeRole={canChangeRole}
                    onChanged={() => router.refresh()}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {invitations.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Pending invitations ({invitations.length})
          </h2>
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y divide-border">
                {invitations.map((inv) => (
                  <li key={inv.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{inv.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Invited by {inv.invitedByName} · expires{" "}
                        {new Date(inv.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge variant="muted">{ROLE_LABELS[inv.role]}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      {inviteOpen && (
        <InviteModal
          onClose={() => setInviteOpen(false)}
          onInvited={() => {
            setInviteOpen(false);
            router.refresh();
          }}
          submitting={inviting}
          setSubmitting={setInviting}
        />
      )}
    </div>
  );
}

function MemberRow({
  member,
  isMe,
  canRemove,
  canChangeRole,
  onChanged,
}: {
  member: Member;
  isMe: boolean;
  canRemove: boolean;
  canChangeRole: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function changeRole(newRole: MemberRole) {
    setBusy(true);
    try {
      const res = await fetch(`/api/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      if (res.ok) {
        toast.success(`Role updated to ${ROLE_LABELS[newRole]}`);
        onChanged();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not update role");
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Remove ${member.name ?? member.email} from the workspace?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/members/${member.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Member removed");
        onChanged();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not remove member");
      }
    } finally {
      setBusy(false);
    }
  }

  // Owners can't be demoted/removed via this UI — guards both server + client.
  const canModifyThis = !isMe && member.role !== "owner";

  return (
    <tr className="border-b border-border/50 last:border-0">
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-white text-[10px] font-bold">
            {getInitials(member.name ?? member.email)}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">
              {member.name ?? "(no name)"}
              {isMe && <span className="text-muted-foreground font-normal"> (you)</span>}
            </p>
            <p className="text-xs text-muted-foreground truncate">{member.email}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        {canChangeRole && canModifyThis ? (
          <select
            aria-label={`Role for ${member.email}`}
            value={member.role}
            onChange={(e) => changeRole(e.target.value as MemberRole)}
            disabled={busy}
            className="rounded-md border border-input bg-background px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <option value="admin">Admin</option>
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
          </select>
        ) : (
          <Badge variant="muted">{ROLE_LABELS[member.role]}</Badge>
        )}
      </td>
      <td className="px-4 py-3 text-xs text-muted-foreground">
        {new Date(member.createdAt).toLocaleDateString()}
      </td>
      <td className="px-4 py-3 text-right">
        {canRemove && canModifyThis && (
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="text-xs text-destructive hover:underline disabled:opacity-50"
          >
            Remove
          </button>
        )}
      </td>
    </tr>
  );
}

function InviteModal({
  onClose,
  onInvited,
  submitting,
  setSubmitting,
}: {
  onClose: () => void;
  onInvited: () => void;
  submitting: boolean;
  setSubmitting: (v: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("member");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/members/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setError(data.error ?? "Could not send invitation.");
      setSubmitting(false);
      return;
    }

    toast.success(`Invitation sent to ${email}`);
    onInvited();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-fade-in"
    >
      <Card className="w-full max-w-md">
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <h2 id="invite-title" className="text-lg font-semibold">
              Invite member
            </h2>
            <p className="text-sm text-muted-foreground">
              They&apos;ll receive an email with a link to join your workspace.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                autoFocus
                placeholder="teammate@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-role">Role</Label>
              <select
                id="invite-role"
                value={role}
                onChange={(e) => setRole(e.target.value as MemberRole)}
                disabled={submitting}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="admin">Admin</option>
                <option value="member">Member</option>
                <option value="viewer">Viewer</option>
              </select>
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
                {submitting ? "Sending..." : "Send invitation"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
