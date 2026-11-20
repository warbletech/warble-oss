// Lazy chunk (warble-gcp-v3.0#91): VChart + its Arco theme are loaded only when the Graphs page is opened.
// Data is intentionally empty. The future feed would be GET /status/metrics; it is NOT implemented and
// nothing here fetches it. Prometheus is not proxied.
import React from "react";
// On-demand VChart: only the core, the line chart and the two cartesian axes are registered.
import { VChartSimple } from "@visactor/react-vchart";
import { VChart as VChartCore } from "@visactor/vchart/esm/core";
import { registerLineChart } from "@visactor/vchart/esm/chart";
import { registerCartesianLinearAxis, registerCartesianBandAxis } from "@visactor/vchart/esm/component";
import { initVChartArcoTheme } from "@visactor/vchart-arco-theme";

VChartCore.useRegisters([registerLineChart, registerCartesianLinearAxis, registerCartesianBandAxis]);

// Reads Arco CSS tokens and follows body[arco-theme] (the #129 light/dark switch).
initVChartArcoTheme({ defaultMode: "light", isWatchingMode: true });

const lineSpec = (title, unit) => ({
  type: "line",
  data: [{ id: "series", values: [] }], // empty on purpose: no fake numbers
  background: "transparent",
  xField: "time",
  yField: "value",
  seriesField: "service",
  axes: [
    { orient: "bottom", type: "band", title: { visible: true, text: "time" } },
    // No tick labels: with empty data VChart would draw a default 0..1 scale, i.e. made-up numbers.
    { orient: "left", type: "linear", title: { visible: true, text: unit }, label: { visible: false } },
  ],
  title: { visible: false, text: title },
  legends: { visible: false },
  tooltip: { visible: false },
});

export const SPECS = { requests: lineSpec("Requests", "requests / min"), latency: lineSpec("Latency", "ms") };

export default function Charts({ Card, Empty, Grid }) {
  const panel = (key, title) => (
    <Grid.Col span={12} key={key}>
      <Card title={title} data-chart={key}>
        <div style={{ position: "relative", height: 260 }}>
          <VChartSimple vchartConstructor={VChartCore} spec={SPECS[key]} style={{ height: 260 }} options={{ autoFit: true }} />
          <div style={{ position: "absolute", inset: "0 0 40px 40px", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
            <Empty description="No data yet. Metrics feed (GET /status/metrics) is not published." />
          </div>
        </div>
      </Card>
    </Grid.Col>
  );
  return <Grid.Row gutter={16}>{panel("requests", "Requests")}{panel("latency", "Latency")}</Grid.Row>;
}
