import { NextResponse } from "next/server";
import { SAMPLE_PLC_PROJECTS } from "@/lib/plc/samples";

export async function GET() {
  return NextResponse.json({
    count: SAMPLE_PLC_PROJECTS.length,
    samples: SAMPLE_PLC_PROJECTS,
  });
}
