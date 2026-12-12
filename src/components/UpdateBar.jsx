import { useEffect, useState } from "react";

const idle = { phase: "idle", version: null, percent: null, dismissed: false, message: null };

export function UpdateBar() {
  const [status, setStatus] = useState(idle);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const desktop = window.desktop;
    if (!desktop?.onUpdater) return undefined;
    let ignore = false;
    desktop.updaterStatus?.().then((next) => {
      if (!ignore && next) setStatus(next);
    });
    desktop.onUpdater((next) => {
      if (next) setStatus(next);
    });
    return () => {
      ignore = true;
      desktop.clearUpdater?.();
    };
  }, []);

  const visible =
    !status.dismissed &&
    (status.phase === "available" || status.phase === "downloading" || status.phase === "downloaded");
  if (!visible) return null;

  const version = status.version ? `TaskMan ${status.version}` : "A new TaskMan";
  const downloading = status.phase === "downloading" || (pending && status.phase !== "available");
  const percent = Number.isFinite(status.percent)
    ? Math.max(0, Math.min(100, Math.round(status.percent)))
    : null;
  const label = status.message
    ? status.message
    : downloading
      ? `Downloading ${version}${percent == null ? "…" : `… ${percent}%`}`
      : `${version} is available.`;

  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[var(--sidebar)] px-4 py-2 text-sm text-neutral-100">
      <p>{label}</p>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          disabled={status.phase === "downloading" || pending}
          onClick={() => {
            setPending(true);
            window.desktop
              .installUpdate()
              .then((next) => {
                if (next?.message) setPending(false);
              })
              .catch(() => setPending(false));
          }}
          className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          Install now
        </button>
        <button
          type="button"
          onClick={() => {
            setPending(false);
            window.desktop.dismissUpdate();
          }}
          className="rounded-md px-3 py-1.5 text-sm text-neutral-300 hover:bg-white/5"
        >
          Later
        </button>
      </div>
    </div>
  );
}
