import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ScanGuard PLC 98 — Industrial Code Audit Studio for System Integrators",
  description:
    "Multi-platform PLC static analysis + AI semantic auditing for Rockwell Studio 5000, Siemens TIA Portal, Beckhoff TwinCAT 3, CODESYS, Schneider, Omron, and Mitsubishi.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#008080] font-sans text-[#000000] selection:bg-[#000080] selection:text-[#ffffff]">
        {children}
      </body>
    </html>
  );
}
