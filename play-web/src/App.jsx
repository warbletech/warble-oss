import React, { useCallback, useEffect, useState } from "react";
import { Layout, Menu, Card, Tag, Table, Typography, Button, Space, Link } from "@arco-design/web-react";
import { STATUS_CHECKS, CHARTS, IMAGE, helmPull, dockerPull } from "./data.js";

const { Header, Sider, Content, Footer } = Layout;
const { Title, Paragraph, Text } = Typography;
const PAGES = { status: "Status", charts: "Charts", image: "Image" };
const pageFromHash = () => {
  const h = window.location.hash.replace("#", "");
  return PAGES[h] ? h : "status";
};

function useStatus() {
  const [rows, setRows] = useState(STATUS_CHECKS.map((c) => ({ ...c, state: "checking", code: null })));
  const check = useCallback(() => {
    setRows((r) => r.map((x) => ({ ...x, state: "checking", code: null })));
    STATUS_CHECKS.forEach((c) => {
      fetch(c.path, { cache: "no-store" }) // same-origin, unchanged path
        .then((res) => ({ state: res.ok ? "ok" : "error", code: res.status }))
        .catch(() => ({ state: "error", code: null }))
        .then((s) => setRows((r) => r.map((x) => (x.id === c.id ? { ...x, ...s } : x))));
    });
  }, []);
  useEffect(check, [check]);
  return [rows, check];
}

function StatusTag({ state }) {
  if (state === "ok") return <Tag color="green">ok</Tag>;
  if (state === "error") return <Tag color="red">error</Tag>;
  return <Tag color="gray">checking</Tag>;
}

function StatusPage() {
  const [rows, recheck] = useStatus();
  const columns = [
    { title: "Service", dataIndex: "name" },
    { title: "Check", dataIndex: "path", render: (p) => <Text code>{p}</Text> },
    { title: "HTTP", dataIndex: "code", render: (c) => (c == null ? "-" : c) },
    { title: "Status", dataIndex: "state", render: (s) => <StatusTag state={s} /> },
  ];
  return (
    <Card title="Service status" extra={<Button size="small" onClick={recheck}>Re-check</Button>}>
      <Table rowKey="id" columns={columns} data={rows} pagination={false} />
    </Card>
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
  const go = (k) => { window.location.hash = k; setPage(k); };
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Header style={{ padding: "0 24px", borderBottom: "1px solid var(--color-border)", background: "var(--color-bg-2)" }}>
        <Title heading={4} style={{ margin: "14px 0" }}>FRAKMA demo stack</Title>
      </Header>
      <Layout>
        <Sider width={200} style={{ background: "var(--color-bg-2)" }}>
          <Menu selectedKeys={[page]} onClickMenuItem={go} style={{ height: "100%" }}>
            {Object.entries(PAGES).map(([k, v]) => <Menu.Item key={k}>{v}</Menu.Item>)}
          </Menu>
        </Sider>
        <Content style={{ padding: 24 }}>
          <Paragraph>
            Services from the Warble v3.0 stack on the <Text code>warble-byok</Text> GKE cluster (us-central1).
          </Paragraph>
          {page === "status" && <StatusPage />}
          {page === "charts" && <ChartsPage />}
          {page === "image" && <ImagePage />}
        </Content>
      </Layout>
      <Footer style={{ padding: "12px 24px", textAlign: "center" }}>
        <Link href="https://frakma.io/">← frakma.io</Link> · UI built with Arco Design (MIT), see THIRD_PARTY_NOTICES.md
      </Footer>
    </Layout>
  );
}
