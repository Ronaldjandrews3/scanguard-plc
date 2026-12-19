import { runStaticPlcAudit } from "./analyzer";
import { parsePlcSource } from "./parser";

export const METRICS = [
  { input: "cycleMs", label: "Cycle time", output: "rateCpm", numerator: "60000.0" },
  { input: "parts", label: "Total parts", output: "yieldPct", numerator: "#goodParts * 100.0" },
  { input: "windowMs", label: "Sample duration", output: "loadPct", numerator: "#busyMs * 100.0" },
] as const;

export type Guards = Record<(typeof METRICS)[number]["input"], boolean>;
export const BASE_GUARDS: Guards = { cycleMs: false, parts: false, windowMs: true };
export const REVIEW_GUARDS: Guards = { cycleMs: true, parts: false, windowMs: false };

export function inspectExample(guards: Guards) {
  const body = METRICS.map(({ input, label, output, numerator }) => {
    const calculation = `#${output} := ${numerator} / #${input};`;
    return (
      `// ${label}\n` +
      (guards[input]
        ? `IF #${input} > 0.0 THEN
    ${calculation}
ELSE
    #${output} := 0.0;
END_IF;`
        : calculation)
    );
  }).join("\n");

  const source = `FUNCTION_BLOCK "FB_ShiftSummary"
VAR_INPUT
    cycleMs : Real;
    goodParts : Real;
    parts : Real;
    busyMs : Real;
    windowMs : Real;
END_VAR
VAR_OUTPUT
    rateCpm : Real;
    yieldPct : Real;
    loadPct : Real;
END_VAR
BEGIN
${body}
END_FUNCTION_BLOCK`;
  const project = parsePlcSource("FB_ShiftSummary.scl", source, "siemens");
  const { findings } = runStaticPlcAudit(project);
  return {
    lines: project.routines[0].lines,
    findings: findings.filter((f) => f.ruleId === "PLC-LOG-003"),
  };
}
