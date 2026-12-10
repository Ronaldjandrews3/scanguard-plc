import type { Metadata } from "next";
import { PortalClientView } from "@/components/PortalClientView";

export const metadata: Metadata = {
  title: "Integrator Client Portal — ScanGuard PLC",
  description:
    "Branded PLC code audit portal with live health scorecard, FAT checklist, and interactive finding remediation.",
};

export default async function ClientPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PortalClientView token={token} />;
}
