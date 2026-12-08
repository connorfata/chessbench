import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ChessBench — 3D LLM Chess Arena",
  description:
    "Real-world BYOK LLM-vs-LLM chess benchmark. Same skill.md, legal moves only, pure head-to-head intelligence.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, backgroundColor: "#161B1A", color: "#EAECEB", fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
