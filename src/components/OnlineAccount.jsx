import { useState } from "react";

const fieldClass =
  "mt-2 w-full rounded-md border border-white/10 bg-[var(--field)] px-3 py-2 text-sm text-neutral-100 outline-none focus:border-[var(--accent)]";

export function OnlineAccount({ divided = false }) {
  const desktop = typeof window === "undefined" ? null : window.desktop;
  const saved = desktop?.network;
  const [enabled, setEnabled] = useState(Boolean(saved?.enabled));
  const [server, setServer] = useState(saved?.server ?? "https://taskman.aamoghtech.org");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (!desktop?.setNetwork || !saved) return null;

  const apply = async (nextEnabled, nextServer = server) => {
    setPending(true);
    setError("");
    try {
      const result = await desktop.setNetwork({ enabled: nextEnabled, server: nextServer });
      if (!result?.ok) {
        setEnabled(Boolean(saved.enabled));
        setError(result?.error || "Could not update the online account.");
        setPending(false);
        return;
      }
      if (result.unchanged) {
        setServer(result.server);
        setEnabled(result.enabled);
        setPending(false);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      if (!/destroyed|canceled|cancelled/i.test(message)) {
        setEnabled(Boolean(saved.enabled));
        setError("Could not update the online account.");
      }
      setPending(false);
    }
  };

  const savedServer = saved.server.replace(/\/+$/, "");
  const typedServer = server.trim().replace(/\/+$/, "");
  const serverChanged = typedServer !== savedServer;

  return (
    <section className={divided ? "border-b border-white/10 pb-6" : "mt-8 border-t border-white/10 pt-6"}>
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-neutral-100">Online account</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Online account"
          disabled={pending}
          onClick={() => {
            const next = !enabled;
            setEnabled(next);
            apply(next);
          }}
          className={`relative h-6 w-11 shrink-0 rounded-full ${enabled ? "bg-[var(--accent)]" : "bg-white/15"} disabled:opacity-50`}
        >
          <span className={`absolute top-0.5 size-5 rounded-full bg-[var(--knob)] ${enabled ? "right-0.5" : "left-0.5"}`} />
        </button>
        <span className="text-sm text-neutral-400">{enabled ? "On" : "Off"}</span>
      </div>
      <p className="mt-1 max-w-xl text-xs text-neutral-500">
        Off keeps tasks on this computer. On signs in to the server below. Tasks already on this computer stay here
        when you switch back.
      </p>
      <label className="mt-4 block">
        <span className="text-sm font-medium text-neutral-100">Server</span>
        <input
          value={server}
          onChange={(event) => setServer(event.target.value)}
          spellCheck={false}
          autoComplete="off"
          disabled={pending}
          className={fieldClass}
        />
      </label>
      {serverChanged ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => apply(enabled)}
          className="mt-3 rounded-md border border-[var(--accent)] px-3 py-1.5 text-sm text-[var(--accent-text)] disabled:opacity-50"
        >
          Use this server
        </button>
      ) : null}
      {error ? <p className="mt-2 text-sm text-[var(--danger)]">{error}</p> : null}
    </section>
  );
}
