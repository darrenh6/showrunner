import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { appUrl, routePath } from "./base";
import { applyMode, currentMode, type Mode } from "./mode";
import { fetchDefaultSlug, identity, useRoom, useSession } from "./api";
import { Admin } from "./views/Admin";
import { CheckIn } from "./views/CheckIn";
import { Countdown } from "./views/Countdown";
import { Schedule } from "./views/Schedule";
import "./styles.css";

const STEPS = [
  ["countdown", "Countdown"],
  ["checkin", "Check-in"],
  ["schedule", "Live"],
  ["done", "Final"],
] as const;

const STATUS: Record<string, string> = { countdown: "Upcoming", checkin: "Check-in open", schedule: "Live", done: "Completed" };

function ModeToggle() {
  const [mode, setMode] = useState<Mode>(currentMode());
  const next: Mode = mode === "dark" ? "light" : "dark";
  return (
    <button class="mode-btn" onClick={() => { applyMode(next); setMode(next); }} aria-label={`Switch to ${next} mode`}>
      {next === "light" ? "Light mode" : "Dark mode"}
    </button>
  );
}

function Nav({ brand, status, isAdminUser, onAdminPage }: { brand: string; status: string; isAdminUser: boolean; onAdminPage: boolean }) {
  return (
    <header class="nav">
      <a class="brand" href={appUrl("")}>{brand}</a>
      <nav class="nav-right" aria-label="Site">
        {status !== "live" && <span class="conn" role="status">{status}</span>}
        {onAdminPage ? <a href={appUrl("")}>Back to site</a> : isAdminUser && <a href={appUrl("admin")}>Admin</a>}
        <ModeToggle />
      </nav>
    </header>
  );
}

function Room({ slug }: { slug: string }) {
  const path = routePath();
  const isAdmin = path.startsWith("/admin");
  const [player, setPlayer] = useState(identity.player());
  const [key, setKey] = useState(isAdmin ? identity.key() : "");
  const room = useRoom(slug, { player, key });
  const session = useSession();
  const { config, snap } = room;

  useEffect(() => {
    document.title = config?.name ?? "Showrunner";
  }, [config]);

  if (!config || !snap) return <main class="center" role="status">{room.status === "offline" ? "Reconnecting…" : "Loading…"}</main>;

  const brand = config.subtitle ?? config.name;
  const nav = <Nav brand={brand} status={room.status} isAdminUser={snap.you.role === "admin"} onAdminPage={isAdmin} />;

  if (isAdmin)
    return (
      <>
        {nav}
        <Admin room={room} config={config} snap={snap} session={session} adminKey={key} setKey={(k) => { identity.setKey(k); setKey(k); }} />
      </>
    );

  const pick = (id: string) => { identity.setPlayer(id); setPlayer(id); };
  const phase = snap.state.phase;
  const stage = STEPS.findIndex(([p]) => p === phase);
  const date = new Date(config.startsAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return (
    <>
      {nav}
      <section class="banner">
        <div class="banner-inner">
          <h1 class="event-title">{config.name}</h1>
          <p class="chips">
            <span class={`chip-status ${phase === "schedule" ? "live" : ""}`}>{STATUS[phase]}</span>
            <span>{date}</span>
          </p>
        </div>
      </section>
      <nav class="stages-wrap" aria-label="Event stage">
        <ol class="stages">
          {STEPS.map(([p, label], i) => (
            <li key={p} class={`stage ${i < stage ? "done" : i === stage ? "now" : ""}`} aria-current={i === stage ? "step" : undefined}>
              <span class="label">Step {i + 1}</span>
              <span class="name">{label}{i < stage && <span class="check" aria-label="done">✓</span>}</span>
            </li>
          ))}
        </ol>
      </nav>
      <main class="content">
        {phase === "countdown" && <Countdown startsAt={config.startsAt} />}
        {phase === "checkin" && <CheckIn room={room} config={config} snap={snap} session={session} pick={pick} meId={config.authProvider === "discord" ? (snap.you.rosterId ?? "") : player} />}
        {(phase === "schedule" || phase === "done") && <Schedule config={config} snap={snap} />}
      </main>
    </>
  );
}

function App() {
  const [slug, setSlug] = useState<string | null | undefined | { error: string }>(undefined);
  useEffect(() => { fetchDefaultSlug().then(setSlug); }, []);
  if (slug === undefined) return <main class="center">Loading…</main>;
  if (slug === null) return <main class="center">No tournament found.</main>;
  if (typeof slug === "object") return <main class="center" role="alert">{slug.error}</main>;
  return <Room slug={slug} />;
}

render(<App />, document.getElementById("app")!);
