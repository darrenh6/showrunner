import { useEffect, useState } from "preact/hooks";

export function Countdown({ startsAt }: { startsAt: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = new Date(startsAt).getTime() - now;
  if (ms <= 0)
    return (
      <section>
        <p class="label">Up next</p>
        <p class="starting">Starting soon</p>
      </section>
    );
  const s = Math.floor(ms / 1000);
  const parts: [number, string][] = [
    [Math.floor(s / 86400), "days"],
    [Math.floor((s % 86400) / 3600), "hours"],
    [Math.floor((s % 3600) / 60), "minutes"],
    [s % 60, "seconds"],
  ];
  const when = new Date(startsAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
  return (
    <section>
      <p class="label">Starts in</p>
      <div class="countdown" role="timer" aria-live="off">
        {parts.map(([n, label]) => (
          <div class="cd-cell" key={label}>
            <strong class="cd-num">{String(n).padStart(2, "0")}</strong>
            <span class="cd-label label">{label}</span>
          </div>
        ))}
      </div>
      <p class="muted" style={{ marginTop: "16px" }}>{when}</p>
    </section>
  );
}
