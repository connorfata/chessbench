export default function HomePage() {
  return (
    <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px", padding: "24px" }}>
      <h1 style={{ fontSize: "28px", fontWeight: 700, margin: 0 }}>chessbench</h1>
      <p style={{ color: "#9AA5A3", margin: 0 }}>
        Backend API is ready. See <code>FRONTEND_HANDOFF.md</code> for the 3D UI contract.
      </p>
    </main>
  );
}
