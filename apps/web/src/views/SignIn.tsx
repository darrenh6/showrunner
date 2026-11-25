import { type SessionInfo, signInUrl } from "../api";
import { appUrl } from "../base";
import type { Snapshot } from "../api";

export function SignOut() {
  return (
    <form method="post" action={appUrl("auth/logout")} class="inline">
      <button class="link">Sign out</button>
    </form>
  );
}

export function DiscordStatus({ session, snap, rosterName }: {
  session: SessionInfo | null; snap: Snapshot; rosterName?: string;
}) {
  if (!session) return null;
  if (!session.enabled)
    return <p class="notice warn">You can't sign in with Discord yet: it isn't set up on this server.</p>;
  if (!session.user)
    return (
      <p class="notice">
        <a class="btn primary" href={signInUrl()}>Sign in with Discord</a>
        <span class="muted"> to check in as yourself.</span>
      </p>
    );
  const { user } = session;
  if (snap.you.role === "admin") return <p class="notice">You're signed in as {user.name} (admin). <SignOut /></p>;
  if (!snap.you.rosterId)
    return (
      <p class="notice warn">
        You're signed in as {user.name}, but you aren't on the roster. Send your Discord ID to the admin: <code>{user.id}</code> <SignOut />
      </p>
    );
  return <p class="notice">You're checking in as <strong>{rosterName ?? user.name}</strong>. <SignOut /></p>;
}
