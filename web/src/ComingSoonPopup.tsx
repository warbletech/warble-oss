
/**
 * Welcome popup labelled "Coming soon". Shown once per browser
 * (localStorage), dismissible by button, backdrop click, or Escape.
 * The entrance animation is skipped under prefers-reduced-motion.
 */
import { useEffect, useRef, useState } from "react";

type Props = { storageKey: string; heading: string; body: string; linkHref?: string; linkLabel?: string };

export default function ComingSoonPopup({ storageKey, heading, body, linkHref, linkLabel }: Props) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(storageKey)) setOpen(true);
    } catch {
      /* storage blocked: do not show */
    }
  }, [storageKey]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);

  }, [open]);

  function dismiss() {
    try { window.localStorage.setItem(storageKey, "1"); } catch { /* ignore */ }
    setOpen(false);
  }

  if (!open) return null;
  return (
    <div
      onClick={dismiss}
      style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.6)", padding: "1rem" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${storageKey}-title`}
        onClick={(e) => e.stopPropagation()}
        className="warble-welcome"
        style={{ maxWidth: "28rem", width: "100%", background: "#0b1220", color: "#e5edf7", border: "1px solid #2dd4bf55", borderRadius: "1rem", padding: "1.5rem", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}
      >
        <p style={{ margin: 0, fontSize: "0.7rem", letterSpacing: "0.12em", textTransform: "uppercase", color: "#5eead4", fontWeight: 700 }}>
          Coming soon
        </p>
        <h2 id={`${storageKey}-title`} style={{ margin: "0.4rem 0 0.6rem", fontSize: "1.35rem", fontWeight: 800 }}>{heading}</h2>
        <p style={{ margin: 0, lineHeight: 1.55, color: "#c3cfdf" }}>{body}</p>
        <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.25rem", flexWrap: "wrap" }}>
          <button ref={closeRef} type="button" onClick={dismiss}
            style={{ background: "#2dd4bf", color: "#04201c", border: 0, borderRadius: "0.5rem", padding: "0.55rem 1rem", fontWeight: 700, cursor: "pointer" }}>
            Got it
          </button>
          {linkHref ? (
            <a href={linkHref} onClick={dismiss} style={{ color: "#5eead4", padding: "0.55rem 0.25rem", fontWeight: 600 }}>{linkLabel ?? "Learn more"}</a>
          ) : null}
        </div>
      </div>
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .warble-welcome { animation: warble-welcome-in 420ms cubic-bezier(.16,1,.3,1); }
        }
        @keyframes warble-welcome-in { from { opacity: 0; transform: translateY(12px) scale(.97); } to { opacity: 1; transform: none; } }
      `}</style>
    </div>
  );
}
