// Traces placeholder + read-only Remediation list (warble-gcp-v3.0#93).
// No fetch, no mutating requests, no apply/approve controls, no manifest or patch bodies.
// Arco components are injected (like Gauges.js) so node tests can render these.
import React from "react";
import { REMEDIATION_SAMPLES } from "./remediation-samples.js";

const h = React.createElement;
export const TRACES_EMPTY = "No traces published yet.";

export function makePages93({ Card, Empty, Table, Tag, Typography, Alert }) {
  const { Text } = Typography;
  function TracesPage() {
    return h(Card, { title: "Traces", "data-page": "traces" }, h(Empty, { description: TRACES_EMPTY }));
  }
  function RemediationPage({ rows = REMEDIATION_SAMPLES } = {}) {
    const columns = [
      { title: "Finding", dataIndex: "finding" },
      { title: "Target", dataIndex: "targetName", render: (_, r) => h(Text, null, `${r.targetKind}/${r.targetName}`) },
      { title: "Generator", dataIndex: "generator" },
      { title: "State", dataIndex: "state", render: (s) => h(Tag, { "data-state": s }, s) },
      { title: "Source", dataIndex: "source", render: (s) => h(Tag, { color: "rgb(var(--warning-6))", "data-source": s }, s) },
    ];
    return h(Card, { title: "Remediation (sample data)", "data-page": "remediation" },
      h(Alert, { type: "info", style: { marginBottom: 16 }, content: "Sample proposals for illustration only. They are read-only: nothing here is applied, approved or sent anywhere." }),
      h(Table, { rowKey: "id", columns, data: rows, pagination: false }));
  }
  return { TracesPage, RemediationPage };
}
