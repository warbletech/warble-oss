// Health gauges + quota card (warble-gcp-v3.0#90). Plain React.createElement so node tests can render it.
//
// Mapping (documented in README):
// - One Arco circle <Progress> per probe, driven only by the poller's result (state + up history), never a body.
// - The circle is always full once checked; its *status* carries the state:
//   up -> "success", up (slow) -> "warning", down -> "error" (Arco danger), checking -> "normal" with an empty ring.
// - formatText returns the state label, so no number or "%" ever renders inside the circle.
// - Under each circle: "k/n checks up" over the last HISTORY polls (a fraction, not a percent).
// - Quota: only the text "Not published". No Progress, no number, no spend.
// Arco components are injected (makeGauges(Arco)) so this file also runs under node's test runner,
// where @arco-design/web-react is CommonJS and has no ESM named exports.
import React from "react";

const h = React.createElement;
export const HISTORY = 10;
export const GAUGE = {
  up: { status: "success", percent: 100, label: "up" },
  degraded: { status: "warning", percent: 100, label: "up (slow)" },
  down: { status: "error", percent: 100, label: "down" },
  checking: { status: "normal", percent: 0, label: "checking" },
};

export function uptimeText(history = []) {
  if (!history.length) return "no checks yet";
  const up = history.filter(Boolean).length;
  return `${up}/${history.length} checks up`;
}

export function makeGauges({ Card, Progress, Typography, Space, Grid }) {
  const { Text } = Typography;
  function HealthGauges({ rows }) {
  return h(Card, { title: "Health", "data-testid": "health" },
    h(Grid.Row, { gutter: 24 },
      rows.map((r) => {
        const g = GAUGE[r.state] || GAUGE.checking;
        return h(Grid.Col, { key: r.id, span: 8, style: { textAlign: "center" } },
          h(Space, { direction: "vertical", align: "center" },
            h("div", { "data-gauge": r.id, "data-state": r.state },
              h(Progress, { type: "circle", size: "large", percent: g.percent, status: g.status, formatText: () => g.label })),
            h(Text, { bold: true }, r.name),
            h(Text, { type: "secondary" }, uptimeText(r.history))));
      })));
}

  function QuotaCard() {
    return h(Card, { title: "Quota", "data-testid": "quota" }, h(Text, { type: "secondary" }, "Not published"));
  }
  return { HealthGauges, QuotaCard };
}
