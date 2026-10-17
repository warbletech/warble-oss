
/**
 * Terminal typing effect. Lines come from the caller (the warble-core
 * experience-center fixture script is the source for the default lines).
 * With prefers-reduced-motion, all lines render at once.
 */
import { useEffect, useState } from "react";

type Props = { lines: string[]; title?: string; className?: string; speedMs?: number };

export default function TerminalTyping({ lines, title = "warble", className, speedMs = 28 }: Props) {
  const [shown, setShown] = useState<string[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(lines);
      return;
    }
    let line = 0;
    let ch = 0;
    let timer: ReturnType<typeof setTimeout>;
    const out: string[] = [];
    const tick = () => {
      if (line >= lines.length) return;
      ch += 1;
      out[line] = lines[line].slice(0, ch);
      setShown([...out]);
      if (ch >= lines[line].length) {
        line += 1;
        ch = 0;
        timer = setTimeout(tick, speedMs * 12);
      } else {
        timer = setTimeout(tick, speedMs);
      }
    };
    timer = setTimeout(tick, 300);
    return () => clearTimeout(timer);
  }, [lines, speedMs]);

  return (
    <figure className={className} style={{ margin: 0 }}>
      <figcaption style={{ fontSize: "0.75rem", opacity: 0.8, marginBottom: "0.4rem", fontFamily: "monospace" }}>
        {title}
      </figcaption>
      {/* Full text for screen readers; animated copy is hidden from them. */}
      <pre className="sr-only">{lines.join("\n")}</pre>
      <pre aria-hidden="true" style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.85rem", lineHeight: 1.6, minHeight: `${lines.length * 1.6}em` }}>
        {shown.map((l, i) => (
          <div key={i}>
            <span style={{ opacity: 0.6 }}>$ </span>
            {l}
          </div>
        ))}
      </pre>
    </figure>
  );
}
