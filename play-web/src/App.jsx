import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { createPoller } from "./poller.js";
import { makeGauges, HISTORY } from "./Gauges.js";
import { makePages93 } from "./Pages93.js";
// Stock Arco icons; swap Traces/Remediation for #88's custom icons (src/icons/) once that lands.
import { IconCheckCircle, IconDashboard, IconApps, IconStorage, IconBranch, IconTool } from "@arco-design/web-react/icon";
import { Layout, Menu, Card, Tag, Table, Typography, Button, Space, Link, Switch, Progress, Grid, Empty, Skeleton, Alert } from "@arco-design/web-react";

// Separate chunk, loaded only when the Graphs page is shown.
const Charts = lazy(() => import("./Charts.jsx"));
import { initialTheme, applyTheme, saveTheme, STATUS_COLOR } from "./themeMode.js";
import { STATUS_CHECKS, CHARTS, IMAGE, helmPull, dockerPull } from "./data.js";

const { HealthGauges, QuotaCard } = makeGauges({ Card, Progress, Typography, Space, Grid });
const { TracesPage, RemediationPage } = makePages93({ Card, Empty, Table, Tag, Typography, Alert });
const { Header, Sider, Content, Footer } = Layout;
const { Title, Paragraph, Text } = Typography;
const PAGES = { status: "Status", graphs: "Graphs", charts: "Charts", image: "Image", traces: "Traces", remediation: "Remediation" };
const ICONS = { status: IconCheckCircle, graphs: IconDashboard, charts: IconApps, image: IconStorage, traces: IconBranch, remediation: IconTool };
const pageFromHash = () => {
  const h = window.location.hash.replace("#", "");
  return PAGES[h] ? h : "status";
};

function useStatus() {
  const [rows, setRows] = useState(STATUS_CHECKS.map((c) => ({ ...c, state: "checking", code: null, latencyMs: null, checkedAt: null, history: [] })));
  const poller = useRef(null);
  useEffect(() => {
    poller.current = createPoller({
      checks: STATUS_CHECKS,
      onResult: (id, r) => setRows((rs) => rs.map((x) => (x.id === id ? { ...x, ...r, history: [...x.history, r.up].slice(-HISTORY) } : x))),
    });
    return () => poller.current.stop();
  }, []);
  const recheck = useCallback(() => poller.current && poller.current.refresh(), []);
  return [rows, recheck];
}

const LABEL = { up: "up", degraded: "up (slow)", down: "down", checking: "checking" };
function StatusTag({ state }) {
  return <Tag color={STATUS_COLOR[state] || STATUS_COLOR.checking}>{LABEL[state] || state}</Tag>;
}

function StatusPage() {
  const [rows, recheck] = useStatus();
  const columns = [
    { title: "Service", dataIndex: "name" },
    { title: "Check", dataIndex: "path", render: (p) => <Text code>{p}</Text> },
    { title: "HTTP", dataIndex: "code", render: (c, r) => (c == null ? (r.error || "-") : c === 0 ? "redirect" : c) },
    { title: "Latency", dataIndex: "latencyMs", render: (l) => (l == null ? "-" : `${l} ms`) },
    { title: "Last checked", dataIndex: "checkedAt", render: (t) => (t ? t.toLocaleTimeString() : "-") },
    { title: "Status", dataIndex: "state", render: (s) => <StatusTag state={s} /> },
  ];
  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <HealthGauges rows={rows} />
      <Card title="Service status (every 15 s, only HTTP 200 is up)" extra={<Button size="small" onClick={recheck}>Re-check</Button>}>
        <Table rowKey="id" columns={columns} data={rows} pagination={false} />
      </Card>
      <QuotaCard />
    </Space>
  );
}

function ChartsPage() {
  const columns = [
    { title: "Chart", dataIndex: "name" },
    { title: "Version", dataIndex: "version" },
    { title: "License", dataIndex: "license", render: (l) => <Tag color="arcoblue">{l}</Tag> },
    { title: "Install", render: (_, c) => <Text code copyable>{helmPull(c)}</Text> },
  ];
  return (
    <Card title="Helm charts">
      <Table rowKey="name" columns={columns} data={CHARTS} pagination={false} />
    </Card>
  );
}

function ImagePage() {
  return (
    <Card title="Container image">
      <Space direction="vertical">
        <Text>
          <Text code>{IMAGE.ref}</Text> <Tag color="arcoblue">{IMAGE.license}</Tag>
        </Text>
        <Text code copyable>{dockerPull(IMAGE)}</Text>
      </Space>
    </Card>
  );
}

export default function App() {
  const [page, setPage] = useState(pageFromHash());
  useEffect(() => {
    const on = () => setPage(pageFromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [theme, setTheme] = useState(() => initialTheme(window.localStorage, window.matchMedia));
  useEffect(() => applyTheme(document.body, theme), [theme]);
  const toggleTheme = (dark) => { const m = dark ? "dark" : "light"; saveTheme(window.localStorage, m); setTheme(m); };
  const go = (k) => { window.location.hash = k; setPage(k); };
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Header style={{ padding: "0 24px", borderBottom: "1px solid var(--color-border)", background: "var(--color-bg-2)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Title heading={4} style={{ margin: "14px 0" }}>FRAKMA demo stack</Title>
        <Space>
          <Typography.Text>Dark</Typography.Text>
          <Switch aria-label="Dark mode" checked={theme === "dark"} onChange={toggleTheme} />
        </Space>
      </Header>
      <Layout>
        <Sider width={200} style={{ background: "var(--color-bg-2)" }}>
          <Menu selectedKeys={[page]} onClickMenuItem={go} style={{ height: "100%" }}>
            {Object.entries(PAGES).map(([k, v]) => { const I = ICONS[k]; return <Menu.Item key={k}><I />{v}</Menu.Item>; })}
          </Menu>
        </Sider>
        <Content style={{ padding: 24, background: "var(--color-bg-1)" }}>
          <Paragraph>
            Services from the Warble v3.0 stack on the <Text code>warble-byok</Text> GKE cluster (us-central1).
          </Paragraph>
          {page === "status" && <StatusPage />}
          {page === "graphs" && (
            <Suspense fallback={<Card><Skeleton animation text={{ rows: 6 }} /></Card>}>
              <Charts Card={Card} Empty={Empty} Grid={Grid} />
            </Suspense>
          )}
          {page === "charts" && <ChartsPage />}
          {page === "image" && <ImagePage />}
          {page === "traces" && <TracesPage />}
          {page === "remediation" && <RemediationPage />}
        </Content>
      </Layout>
      <Footer style={{ padding: "12px 24px", textAlign: "center", background: "var(--color-bg-2)", color: "var(--color-text-2)" }}>
        <Link href="https://frakma.io/">← frakma.io</Link> · UI built with Arco Design (MIT), see THIRD_PARTY_NOTICES.md
      </Footer>
    </Layout>
  );
}
