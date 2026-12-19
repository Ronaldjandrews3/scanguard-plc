import type { Metadata } from "next";
import "./ra.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "ScanGuard PLC — Controls audit studio",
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
      <body className="min-h-screen font-sans">
        {children}
      </body>
    </html>
  );
}
