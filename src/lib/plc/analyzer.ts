import type {
  AuditFinding,
  FindingCategory,
  FindingSeverity,
  ParsedPlcProject,
} from "./types";

const SEVERITY_WEIGHT: Record<FindingSeverity, number> = {
  critical: 16,
  high: 9,
  medium: 4,
  low: 1.5,
  info: 0,
};

interface WriteOccurrence {
  symbol: string;
  kind: "OTE" | "OTL" | "OTU" | "ASSIGN";
  routineName: string;
  programName: string;
  lineNumber: number;
  rungNumber?: number;
  snippet: string;
  overrideContext?: boolean;
}

interface TimerCounterCall {
  instance: string;
  kind: string;
  routineName: string;
  programName: string;
  lineNumber: number;
  rungNumber?: number;
  snippet: string;
}

const TIMER_COUNTER_TYPE_RE =
  /^(?:TON|TOF|TP|RTO|TONR|TOFR|TON_TIME|TOF_TIME|TP_TIME|IEC_TIMER|CTU|CTD|CTUD|CTU_INT|CTD_INT|CTUD_INT|IEC_COUNTER|TIMER|COUNTER)$/i;

const NON_TIMER_CALL_KEYWORDS = new Set([
  "IF",
  "ELSIF",
  "WHILE",
  "UNTIL",
  "FOR",
  "CASE",
  "RETURN",
  "NOT",
  "AND",
  "OR",
  "XOR",
  "MOD",
  "TON",
  "TOF",
  "RTO",
  "TP",
  "TONR",
  "TOFR",
  "CTU",
  "CTD",
  "CTUD",
  "RES",
  "XIC",
  "XIO",
  "OTE",
  "OTL",
  "OTU",
  "JSR",
  "JMP",
  "LBL",
  "AFI",
  "MOV",
  "EQU",
  "NEQ",
  "GRT",
  "GEQ",
  "LES",
  "LEQ",
  "LIM",
  "DIV",
  "MUL",
  "ADD",
  "SUB",
  "SCP",
  "SCALE",
  "INT_TO_REAL",
  "REAL_TO_INT",
  "DINT_TO_REAL",
  "REAL_TO_DINT",
  "BOOL_TO_INT",
  "WORD_TO_INT",
  "ABS",
  "MIN",
  "MAX",
  "LIMIT",
  "SEL",
  "MUX",
]);

const BYPASS_OR_NONSAFETY_RE =
  /bypass|override|jump|force|debug|test_?mode|maint|jog|manual|perm|permissive|sim|mute|dry_?run/i;

const SAFETY_SIGNAL_NAME_RE =
  /e_?stop|estop|emergency_?stop|safety_?ok|safety_?healthy|safety_?relay|safety_?gate|safety_?zone|safety_?circuit|guard_?(?:gate|door|closed|ok|switch)|light_?curtain|twinsafe|sto_?ok|safe_?stop/i;

const MOTION_BLOCK_TYPE_RE =
  /^(?:MC_Power|MC_MoveAbsolute|MC_MoveVelocity|MC_MoveRelative)$/i;

const EDGE_BLOCK_TYPE_RE = /^(?:R_TRIG|P_TRIG|OSRI|OSR)$/i;

const SAFETY_RESET_INPUT_RE =
  /\b(?:#)?([A-Za-z0-9_.]*(?:(?:safety|safe|e_?stop|estop|guard|gate|curtain|sto)_?(?:reset|ack)|reset_?pb)[A-Za-z0-9_.]*)\b/gi;

const EDGE_DERIVED_SYMBOL_RE =
  /(?:_?(?:ons|osr|osri|r_?trig|p_?trig|edge|pulse|rising|one_?shot|trig|prev|old|last|mem)(?:\.q|\.sb|\.out)?|\.q)$/i;

const EDGE_DETECTOR_IN_EXPR_RE =
  /\b(?:ONS|OSR|OSRI|R_TRIG|P_TRIG|FP|PosEdge)\s*\(|\b[A-Za-z0-9_#.]*(?:r_?trig|p_?trig|rtrig|ptrig|ons|osr|edge|pulse)[A-Za-z0-9_.]*\s*\(\s*(?:CLK|IN)\s*:=/i;

const MOTION_INTERLOCK_RE =
  /\b(?:[A-Za-z0-9_#.]*(?:homed|home_?(?:ok|done|complete|status)|axis_?homed|referenced|safety_?(?:ok|healthy|zone|enable)|safe_?(?:ok|enable|stop)|e_?stop|estop|guard_?(?:closed|ok|gate)|gate_?closed|sto_?(?:ok|active|healthy)|twinsafe|axis_?fault|servo_?fault|drive_?fault|motion_?fault|no_?fault|fault_?active|axis_?ready|servo_?ready|f_[a-z0-9_]+)[A-Za-z0-9_.]*|[A-Za-z0-9_#.]+\.(?:AxisHomedStatus|PhysicalAxisFault|ModuleFault|AxisFault|DriveFault|Faulted|Error|ErrorID|ServoActionStatus|Homed))\b/i;

const ACTUATOR_OUTPUT_NAME_RE =
  /(?:motor|pump|valve|vacuum|gripper|solenoid|heater|move|extend|retract|drive|conveyor|agitator|pusher|gantry|spindle|clamp|press|run|cmd|start|enable|feed|fill|open|close|on)$/i;

const FAULT_INDICATOR_NAME_RE =
  /(?:fault|alarm|err|error|trip|warn|lamp|light|led|beacon|horn|siren|status|state|step|code|ack|reset|latch|ready|idle|stopped|aborted)/i;

const F_PREFIX_SAFETY_TAG_RE =
  /^(?:[A-Za-z0-9_"]+\.)?(?:F_[A-Za-z0-9_]+|f_(?:safe|estop|e_stop|guard|sto|sil|db|io|di|do|mot|drive|valve|reset|ok|fault|trip|zone|cell|door|gate|curtain|relay|enable|cmd|out|in)[A-Za-z0-9_]*)$/;

const PACKML_FAULT_NUM_RE = /^(?:90|99|900|999|9000|9999)$/;

function isRoutineSafetyContext(
  platform: ParsedPlcProject["platform"],
  routine: ParsedPlcProject["routines"][number]
): boolean {
  if (/\bsafety\b|\bf_(?:lad|fbd|scl|stl)\b/i.test(routine.blockType)) {
    return true;
  }
  if (
    /safety_?program|twinsafe|guardlogix|sil\d|^safety(?:_|$)|^f_(?:ob|fb|fc|main|safe)/i.test(
      routine.program
    )
  ) {
    return true;
  }
  if (platform === "rockwell") {
    return /^safety_?(?:main|routine|task|logic)|^f_(?:ob|fb|fc)/i.test(
      routine.name
    );
  }
  return /^(?:f_(?:ob|fb|fc|main|safe)|safety_?(?:main|prog|task|logic)|twinsafe|safe_)/i.test(
    routine.name
  );
}

function isPackmlFaultState(label: string, comment: string): boolean {
  const cleanLabel = label.trim();
  if (PACKML_FAULT_NUM_RE.test(cleanLabel)) return true;
  if (/(?:fault|abort|alarm|error|e_?stop|estop|trip)/i.test(cleanLabel)) {
    return true;
  }
  if (
    /(?:\bfault\b|\babort(?:ed|ing)?\b|\be-?stop\b|\bemergency\s*stop\b)/i.test(
      comment
    ) &&
    !/\bno\s+fault\b|\bfault\s*(?:clear|reset)\b/i.test(comment)
  ) {
    return true;
  }
  return false;
}

function isPackmlSafeTargetFromFault(
  target: string,
  branchComments: Map<string, string>
): boolean {
  const clean = target.trim();
  if (clean === "0" || PACKML_FAULT_NUM_RE.test(clean)) return true;
  if (/(?:idle|stop|reset|clear|home|init|fault|abort|safe|off|standby)/i.test(clean)) {
    return true;
  }
  const targetComment = branchComments.get(clean.toLowerCase()) || "";
  if (
    /(?:idle|stop|reset|clear|home|init|fault|abort|starting|standby)/i.test(
      targetComment
    )
  ) {
    return true;
  }
  return false;
}

function isPackmlResettingOrHoming(label: string, comment: string): boolean {
  return /(?:resetting|clearing|homing|home|init(?:ializ)?|starting)/i.test(
    `${label} ${comment}`
  );
}

function isPackmlStoppedOrIdle(label: string, comment: string): boolean {
  if (/(?:stopped|idle)/i.test(label)) return true;
  if (/^(?:0|2|4)$/.test(label.trim()) && /\b(?:stopped|idle)\b/i.test(comment)) {
    return true;
  }
  return false;
}

function isPackmlExecuteOrRunTarget(
  target: string,
  branchComments: Map<string, string>
): boolean {
  const clean = target.trim();
  if (clean === "0" || PACKML_FAULT_NUM_RE.test(clean)) return false;
  if (/(?:idle|stop|reset|clear|home|init|fault|abort|standby)/i.test(clean)) {
    return false;
  }
  if (/(?:exec|execute|run|running|prod|auto|active|cycle|operate|work)/i.test(clean)) {
    return true;
  }
  const comment = branchComments.get(clean.toLowerCase()) || "";
  if (/(?:idle|stop|reset|clear|home|init|starting|fault|abort|standby)/i.test(comment)) {
    return false;
  }
  if (
    /(?:exec|execute|run|running|prod|fill|place|pack|wait|move|cycle|work|active)/i.test(
      comment
    )
  ) {
    return true;
  }
  const num = Number(clean);
  if (!Number.isNaN(num) && num >= 100 && num < 900) {
    return true;
  }
  return false;
}

const TRIVIAL_MAGIC_NUMBERS = new Set([
  "0",
  "0.0",
  "0.00",
  "0.0001",
  "0.001",
  "0.01",
  "1",
  "1.0",
  "-1",
  "-1.0",
  "2",
  "2.0",
  "10",
  "10.0",
  "60",
  "60.0",
  "100",
  "100.0",
  "1000",
  "1000.0",
  "3600",
  "3600.0",
  "60000",
  "60000.0",
]);

const STATE_VAR_RE =
  /state|step|mode|idx|index|phase|stage|seq|case|err|code|fault_?id|retry|count|layer|zone|lane|station|cmd_?id/i;

const SETPOINT_VAR_RE =
  /sp$|_sp\b|setpoint|speed|freq|hz|psi|bar|temp|flow|level|torque|pos|weight|vol|fill|limit|thresh|deadband|hyst|gain|offset|scale|pressure|bias|target|cmd$/i;

const ADC_SCALING_LITERALS = new Set([
  "4000",
  "4095",
  "4096",
  "6241",
  "16383",
  "16384",
  "20000",
  "27648",
  "31208",
  "32000",
  "32767",
  "32768",
  "65535",
]);

const ENG_UNIT_NAME_RE =
  /(?:_|(?<=[a-z]))(?:psi|bar|kpa|mpa|mbar|degc|degf|tempc|tempf|celsius|fahrenheit|gpm|lpm|lph|cfm|scfm|m3h|kgph|tph|mlps|mlpm|rpm|hz|fpm|mpm|mps|mmps|cpm|bpm|ppm|pph|pct|percent|mm|cm|inch|um|ml|liter|liters|gal|kg|lb|lbs|oz|ton|nm|vac|vdc|mv|volt|volts|amp|amps|ma|kw|mw|kwh|ohm|ms|sec|min|mins|minute|minutes|hr|hrs|hour|hours|rad)(?:$|_|(?=[A-Z]))|(?:_c|_f|_k|_m|_s|_v|_a|_l|_g|_in|_ft|_pa)$/i;

const ENG_UNIT_DESC_RE =
  /\b(?:psi|bar|kpa|mpa|mbar|deg\s*[cf]|celsius|fahrenheit|gpm|lpm|l\/min|l\/h|m3\/h|cfm|rpm|hz|fpm|m\/min|m\/s|mm\/s|pct|percent|mm|cm|inch|ft|ml|liter|liters|gal|gallon|kg|lb|lbs|oz|nm|volt|volts|vac|vdc|mv|amp|amps|ma|4-20\s*ma|0-10\s*v|kw|mw|ms|sec|second|min|minute|hr|hour|rad|deg|cases\/min|bottles\/min|parcels\/hr|units)\b|[°%]|°[cf]/i;

export interface StaticAuditResult {
  findings: AuditFinding[];
  healthScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  categoryScores: Record<FindingCategory, number>;
}

export function runStaticPlcAudit(project: ParsedPlcProject): StaticAuditResult {
  const findings: AuditFinding[] = [];
  let seq = 1;
  const nextId = () => `ST-${String(seq++).padStart(3, "0")}`;

  const outputTagSet = new Set(
    project.tags
      .filter((t) => t.direction === "OUTPUT" || t.dataType.toUpperCase() === "BOOL")
      .map((t) => t.name)
  );

  const timerCounterTagMap = new Map<string, string>();
  const motionBlockTagMap = new Map<string, string>();
  const edgeBlockTagSet = new Set<string>();
  const safetyTagSet = new Set<string>();
  const explicitClassSafetyTagSet = new Set<string>();
  for (const t of project.tags) {
    const dt = t.dataType.trim();
    if (TIMER_COUNTER_TYPE_RE.test(dt)) {
      timerCounterTagMap.set(t.name.toLowerCase(), dt.toUpperCase());
    }
    if (MOTION_BLOCK_TYPE_RE.test(dt)) {
      motionBlockTagMap.set(t.name.toLowerCase(), dt);
    }
    if (EDGE_BLOCK_TYPE_RE.test(dt)) {
      edgeBlockTagSet.add(t.name.toLowerCase());
    }
    if (/\[Safety\]/i.test(t.scope)) {
      explicitClassSafetyTagSet.add(t.name.toLowerCase());
    }
    if (t.isSafety && !BYPASS_OR_NONSAFETY_RE.test(t.name)) {
      safetyTagSet.add(t.name.toLowerCase());
    }
  }

  const isClassSafetyOrFPrefixTag = (raw: string): boolean => {
    const clean = raw.replace(/^#/, "").replace(/"/g, "").trim();
    if (!clean) return false;
    const base = clean.split(".")[0];
    if (BYPASS_OR_NONSAFETY_RE.test(clean) || BYPASS_OR_NONSAFETY_RE.test(base)) {
      return false;
    }
    return (
      explicitClassSafetyTagSet.has(clean.toLowerCase()) ||
      explicitClassSafetyTagSet.has(base.toLowerCase()) ||
      F_PREFIX_SAFETY_TAG_RE.test(clean)
    );
  };

  const isSafetyIdentifier = (raw: string): boolean => {
    const clean = raw.replace(/^#/, "").trim();
    if (!clean) return false;
    const base = clean.split(".")[0];
    if (BYPASS_OR_NONSAFETY_RE.test(clean) || BYPASS_OR_NONSAFETY_RE.test(base)) {
      return false;
    }
    return (
      safetyTagSet.has(clean.toLowerCase()) ||
      safetyTagSet.has(base.toLowerCase()) ||
      SAFETY_SIGNAL_NAME_RE.test(clean)
    );
  };

  const writesBySymbol = new Map<string, WriteOccurrence[]>();
  const timerCounterCalls = new Map<string, TimerCounterCall[]>();
  const seenSafetyFindings = new Set<string>();
  const otlSymbols = new Map<string, WriteOccurrence>();
  const otuSymbols = new Set<string>();
  const calledRoutines = new Set<string>();
  let hasFirstScanCheck = false;

  const pushWrite = (occ: WriteOccurrence) => {
    const arr = writesBySymbol.get(occ.symbol) || [];
    arr.push(occ);
    writesBySymbol.set(occ.symbol, arr);
  };

  const pushTimerCounterCall = (call: TimerCounterCall) => {
    const key = call.instance.toLowerCase();
    const arr = timerCounterCalls.get(key) || [];
    arr.push(call);
    timerCounterCalls.set(key, arr);
  };

  for (const routine of project.routines) {
    const routineText = routine.rawCode;

    if (/\b(S:FS|FirstScan|First_Scan|OB100|OB_Startup|bFirstCycle)\b/i.test(routineText)) {
      hasFirstScanCheck = true;
    }

    // Track JSR calls for dead routine analysis
    for (const m of routineText.matchAll(/\bJSR\s*\(\s*([A-Za-z0-9_]+)/gi)) {
      calledRoutines.add(m[1]);
    }

    // Check Routine-level complexity & comments
    if (routine.complexity > 14 || routine.codeLineCount > 140) {
      findings.push({
        id: nextId(),
        ruleId: "PLC-MNT-004",
        source: "static",
        severity: "medium",
        category: "maintainability",
        title: `High Routine Complexity in ${routine.name}`,
        description: `Routine "${routine.name}" has a cyclomatic complexity of ${routine.complexity} across ${routine.codeLineCount} executable lines.`,
        impact:
          "Overly dense routines slow down on-site commissioning, raise regression risk during midnight breakdown edits, and are difficult for plant electricians to trace online.",
        recommendation:
          "Decompose state steps, device drivers, or interlock calculations into reusable AOIs / Function Blocks with clear input/output interfaces.",
        routineName: routine.name,
        programName: routine.program,
        lineNumber: 1,
        standardRef: "ISA-88 / IEC 61131-3 Modular Design",
        estimatedFixMinutes: 45,
        status: "open",
      });
    }

    if (routine.codeLineCount >= 4) {
      const routineCommentPct = Math.round(
        (routine.commentLineCount / routine.codeLineCount) * 100
      );
      if (routineCommentPct < 15) {
        findings.push({
          id: nextId(),
          ruleId: "PLC-MNT-003",
          source: "static",
          severity: "medium",
          category: "maintainability",
          title: `Insufficient Rung / Code Comment Coverage (${routineCommentPct}%)`,
          description: `Routine "${routine.name}" only documents ${routine.commentLineCount} of ${routine.codeLineCount} logic lines/rungs (recommended minimum: 20%).`,
          impact:
            "End-client maintenance technicians rely on clear rung headers and inline comments during unplanned downtime; undocumented code generates repeated support calls back to your integrator team.",
          recommendation:
            "Add concise intent comments above every state transition, interlock group, and output rung explaining WHY the condition exists.",
          routineName: routine.name,
          programName: routine.program,
          lineNumber: 1,
          standardRef: "Siemens Styleguide / Rockwell Best Practices",
          estimatedFixMinutes: 25,
          status: "open",
        });
      }
    }

    // Check CASE without ELSE in ST/SCL & PLC-PML-001 PackML/ISA-88 State Transitions
    if (routine.language !== "LD") {
      const caseMatches = [
        ...routineText.matchAll(
          /\bCASE\s+(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s+OF\b([\s\S]*?)\bEND_CASE\b/gi
        ),
      ];
      for (const cm of caseMatches) {
        const stateVar = cm[1];
        const caseBody = cm[2];
        const caseStartLine =
          routineText.slice(0, cm.index || 0).split("\n").length;

        if (!/\bELSE\b/i.test(caseBody)) {
          findings.push({
            id: nextId(),
            ruleId: "PLC-LOG-004",
            source: "static",
            severity: "high",
            category: "logic-safety",
            title: `State Machine CASE Missing ELSE Fault Handler`,
            description: `A CASE state machine in "${routine.name}" lacks an ELSE branch to capture unexpected or corrupted state values.`,
            impact:
              "If an HMI write, power glitch, or invalid jump sets an undefined step number, the machine will silently stall with actuators frozen in their previous state.",
            recommendation:
              "Add an ELSE branch that disables hazardous outputs, latches an invalid-state alarm, and transitions safely to a fault/idle state.",
            routineName: routine.name,
            programName: routine.program,
            lineNumber: caseStartLine,
            codeSnippet: routine.lines[caseStartLine - 1]?.text.trim(),
            suggestedFixCode: `ELSE\n    // Invalid state trap\n    q_bFaultActive := TRUE;\n    stat_nState := 99; // Safe fault state`,
            standardRef: "ISA-88 / PackML State Integrity",
            estimatedFixMinutes: 20,
            status: "open",
          });
        }

        // Parse CASE branches for PLC-PML-001
        interface CaseBranch {
          label: string;
          comment: string;
          startLine: number;
          bodyLines: Array<{ lineNumber: number; text: string }>;
        }

        const bodyRawLines = caseBody.split("\n");
        const branches: CaseBranch[] = [];
        let currentBranch: CaseBranch | null = null;
        let pendingBranchComment = "";

        for (let bIdx = 0; bIdx < bodyRawLines.length; bIdx++) {
          const rawLine = bodyRawLines[bIdx];
          const trimmedLine = rawLine.trim();
          const absLine = caseStartLine + bIdx;

          if (!trimmedLine) continue;
          if (trimmedLine.startsWith("//") || trimmedLine.startsWith("(*")) {
            if (!currentBranch) {
              pendingBranchComment = trimmedLine;
            } else {
              currentBranch.bodyLines.push({ lineNumber: absLine, text: rawLine });
            }
            continue;
          }

          if (/^ELSE\b/i.test(trimmedLine)) {
            currentBranch = {
              label: "ELSE",
              comment: trimmedLine,
              startLine: absLine,
              bodyLines: [],
            };
            branches.push(currentBranch);
            pendingBranchComment = "";
            continue;
          }

          const labelMatch = trimmedLine.match(
            /^([A-Za-z_][A-Za-z0-9_.]*|-?\d+(?:\s*,\s*-?\d+|\s*\.\.\s*-?\d+)?)\s*:(?!\=)(.*)$/
          );
          if (labelMatch) {
            const label = labelMatch[1].trim();
            const rest = labelMatch[2].trim();
            currentBranch = {
              label,
              comment: [pendingBranchComment, rest].filter(Boolean).join(" ").trim(),
              startLine: absLine,
              bodyLines: [],
            };
            branches.push(currentBranch);
            pendingBranchComment = "";
            const inlineCode = rest
              .replace(/\/\/.*$/, "")
              .replace(/\(\*[\s\S]*?\*\)/g, "")
              .trim();
            if (inlineCode) {
              currentBranch.bodyLines.push({ lineNumber: absLine, text: inlineCode });
            }
            continue;
          }

          if (currentBranch) {
            currentBranch.bodyLines.push({ lineNumber: absLine, text: rawLine });
          }
        }

        const branchCommentMap = new Map<string, string>();
        let hasResettingOrHomingBranch = false;
        let hasFaultBranch = false;

        for (const br of branches) {
          if (br.label === "ELSE") continue;
          branchCommentMap.set(br.label.toLowerCase(), br.comment);
          if (isPackmlResettingOrHoming(br.label, br.comment)) {
            hasResettingOrHomingBranch = true;
          }
          if (isPackmlFaultState(br.label, br.comment)) {
            hasFaultBranch = true;
          }
        }

        const escapedStateVar = stateVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const stateAssignRe = new RegExp(
          `(?:#)?${escapedStateVar}\\s*:=\\s*([A-Za-z0-9_.]+)\\s*;`,
          "gi"
        );

        // Check if routine enters a fault/abort state (e.g., nState := 99 / 900 / FAULT)
        let hasFaultEntryInRoutine = hasFaultBranch;
        for (const m of routineText.matchAll(stateAssignRe)) {
          if (isPackmlFaultState(m[1], "")) {
            hasFaultEntryInRoutine = true;
            break;
          }
        }

        const seenPmlKeys = new Set<string>();
        const emitPmlFinding = (
          key: string,
          title: string,
          description: string,
          recommendation: string,
          lineNumber: number,
          snippet: string,
          suggestedFixCode: string
        ) => {
          if (seenPmlKeys.has(key)) return;
          seenPmlKeys.add(key);
          findings.push({
            id: nextId(),
            ruleId: "PLC-PML-001",
            source: "static",
            severity: "high",
            category: "logic-safety",
            title,
            description,
            impact:
              "Violating ISA-88 / PackML state transition discipline allows unexpected automatic restart after a fault or leaves energized actuators stuck active on Abort/E-Stop entry.",
            recommendation,
            routineName: routine.name,
            programName: routine.program,
            lineNumber,
            symbol: stateVar,
            codeSnippet: snippet,
            suggestedFixCode,
            standardRef: "ANSI/ISA-TR88.00.02 (PackML) State Model",
            estimatedFixMinutes: 35,
            status: "open",
          });
        };

        // Track actuator outputs driven TRUE inside the state machine & outputs reset in Fault branches
        const drivenActuatorOutputs = new Set<string>();
        const faultBranchResetOutputs = new Set<string>();

        for (const br of branches) {
          const branchBodyCode = br.bodyLines
            .map((l) =>
              l.text
                .replace(/\/\/.*$/, "")
                .replace(/\(\*[\s\S]*?\*\)/g, "")
                .trim()
            )
            .join("\n");

          const brIsFault =
            br.label !== "ELSE" && isPackmlFaultState(br.label, br.comment);

          for (const bl of br.bodyLines) {
            const cleanBl = bl.text
              .replace(/\/\/.*$/, "")
              .replace(/\(\*[\s\S]*?\*\)/g, "")
              .trim();
            const outAssign = cleanBl.match(
              /^(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*:=\s*(TRUE|FALSE|1|0)\s*;/i
            );
            if (!outAssign) continue;
            const sym = outAssign[1];
            const val = outAssign[2].toUpperCase();
            const isActuator =
              (outputTagSet.has(sym) || ACTUATOR_OUTPUT_NAME_RE.test(sym)) &&
              !FAULT_INDICATOR_NAME_RE.test(sym);
            if (!isActuator) continue;
            if ((val === "TRUE" || val === "1") && !brIsFault) {
              drivenActuatorOutputs.add(sym);
            }
            if ((val === "FALSE" || val === "0") && brIsFault) {
              faultBranchResetOutputs.add(sym.toLowerCase());
            }
          }

          if (br.label === "ELSE") continue;

          // PML-A1: Direct jump from Fault/Abort state to Execute/Run state
          if (brIsFault) {
            for (const bl of br.bodyLines) {
              const cleanBl = bl.text
                .replace(/\/\/.*$/, "")
                .replace(/\(\*[\s\S]*?\*\)/g, "")
                .trim();
              for (const am of cleanBl.matchAll(stateAssignRe)) {
                const target = am[1];
                if (target.toLowerCase() === br.label.toLowerCase()) continue;
                if (!isPackmlSafeTargetFromFault(target, branchCommentMap)) {
                  emitPmlFinding(
                    `fault-jump:${br.label}:${target}`,
                    `Unsafe PackML Fault/Abort Jump (${br.label} → ${target}) in "${routine.name}"`,
                    `State machine "${stateVar}" jumps directly from Fault/Abort state "${br.label}" to active Execute/Run state "${target}" at line ${bl.lineNumber}, bypassing Clearing/Resetting and Idle.`,
                    `Transition from Fault/Abort state "${br.label}" only to Clearing/Resetting or Stopped/Idle (0) after an edge-detected Fault Reset and verified safety interlocks.`,
                    bl.lineNumber,
                    cleanBl,
                    `// PackML-compliant fault recovery:\n${br.label}: // Aborted / Fault\n    IF bFaultReset_ONS AND bSafetyOK THEN\n        ${stateVar} := 0; // Transition to Stopped/Clearing first\n    END_IF;`
                  );
                }
              }
            }
          }

          // PML-A2: Direct jump from Stopped/Idle to Execute/Run without Resetting/Homing guard
          if (isPackmlStoppedOrIdle(br.label, br.comment)) {
            const isExplicitStopped = /\bstopped\b/i.test(
              `${br.label} ${br.comment}`
            );
            const hasHomeOrResetGuard =
              /\b[A-Za-z0-9_#.]*(?:homed|home_?(?:ok|done|complete)|reset(?:ting|_?done|_?ok|_?complete)?|cleared|init_?(?:done|ok|complete)|ready_?to_?run)[A-Za-z0-9_.]*\b/i.test(
                branchBodyCode
              );
            for (const bl of br.bodyLines) {
              const cleanBl = bl.text
                .replace(/\/\/.*$/, "")
                .replace(/\(\*[\s\S]*?\*\)/g, "")
                .trim();
              for (const am of cleanBl.matchAll(stateAssignRe)) {
                const target = am[1];
                if (target.toLowerCase() === br.label.toLowerCase()) continue;
                if (
                  isPackmlResettingOrHoming(
                    target,
                    branchCommentMap.get(target.toLowerCase()) || ""
                  )
                ) {
                  continue;
                }
                const targetComment =
                  branchCommentMap.get(target.toLowerCase()) || "";
                const targetIsExplicitExec =
                  /(?:exec|execute|run|running)/i.test(
                    `${target} ${targetComment}`
                  );
                const targetIsActive = isPackmlExecuteOrRunTarget(
                  target,
                  branchCommentMap
                );

                if (
                  !hasResettingOrHomingBranch &&
                  !hasHomeOrResetGuard &&
                  ((isExplicitStopped && targetIsActive) ||
                    targetIsExplicitExec ||
                    (hasFaultEntryInRoutine && targetIsActive))
                ) {
                  emitPmlFinding(
                    `idle-jump:${br.label}:${target}`,
                    `Unsafe PackML Transition (${br.label} → ${target}) Missing Resetting/Homing Guard`,
                    `State machine "${stateVar}" in "${routine.name}" jumps directly from Stopped/Idle ("${br.label}") to active state "${target}" at line ${bl.lineNumber} without a Resetting/Homing state or Homed/Reset permissive check.`,
                    `Insert a dedicated Resetting/Homing step (or require verified bAxisHomed / bResetComplete + bSafetyOK guards) before entering Execute/Run state "${target}".`,
                    bl.lineNumber,
                    cleanBl,
                    `// PackML-compliant Stopped -> Resetting -> Idle -> Execute:\n${br.label}: // Stopped\n    IF bResetCmd_ONS AND bSafetyOK THEN\n        ${stateVar} := 10; // Resetting / Homing\n    END_IF;`
                  );
                }
              }
            }
          }
        }

        // PML-B: Failing to reset actuator command outputs on Fault/Abort entry
        if (drivenActuatorOutputs.size > 0) {
          const faultEntryBlocks = [
            ...routineText.matchAll(/\bIF\b([\s\S]*?)\bEND_IF\b/gi),
          ];
          for (const fb of faultEntryBlocks) {
            const blockText = fb[0];
            const blockClean = blockText
              .replace(/\/\/[^\n]*/g, "")
              .replace(/\(\*[\s\S]*?\*\)/g, "");
            // Skip if this IF block wraps the entire CASE statement
            if (/\bCASE\b/i.test(blockClean)) continue;
            // Inspect each IF / ELSIF / ELSE sub-branch independently
            const subBranches = blockClean.split(/\b(?:ELSIF|ELSE)\b/i);
            for (const sub of subBranches) {
              const faultTargets = [...sub.matchAll(stateAssignRe)].filter(
                (m) => isPackmlFaultState(m[1], "")
              );
              if (faultTargets.length === 0) continue;

              const resetInEntry = new Set<string>(faultBranchResetOutputs);
              for (const rm of sub.matchAll(
                /(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*:=\s*(?:FALSE|0)\s*;/gi
              )) {
                resetInEntry.add(rm[1].toLowerCase());
              }

              const unresetOutputs = [...drivenActuatorOutputs].filter(
                (out) => !resetInEntry.has(out.toLowerCase())
              );
              if (unresetOutputs.length > 0) {
                const entryLine =
                  routineText.slice(0, fb.index || 0).split("\n").length;
                emitPmlFinding(
                  `fault-unreset:${faultTargets[0][1]}:${unresetOutputs.join(",")}`,
                  `Fault/Abort Entry (${stateVar} := ${faultTargets[0][1]}) Fails to Reset Command Output${unresetOutputs.length > 1 ? "s" : ""} (${unresetOutputs.join(", ")})`,
                  `When "${routine.name}" transitions "${stateVar}" into Fault/Abort state "${faultTargets[0][1]}" (line ${entryLine}), active actuator output${unresetOutputs.length > 1 ? "s" : ""} ${unresetOutputs.join(", ")} ${unresetOutputs.length > 1 ? "are" : "is"} neither cleared on entry nor in a fault CASE branch.`,
                  `Explicitly de-energize all hazardous outputs (${unresetOutputs.map((o) => `${o} := FALSE;`).join(" ")}) on Fault/Abort entry and inside the Fault/Abort state handler.`,
                  entryLine,
                  blockText.split("\n").slice(0, 4).join("\n").trim(),
                  `// Reset all command outputs on Fault/Abort entry:\n${unresetOutputs.map((o) => `${o} := FALSE;`).join("\n")}\n${stateVar} := ${faultTargets[0][1]};`
                );
              }
            }
          }
        }
      }
    }

    // Line-by-line inspection
    const directIoLines: number[] = [];
    const seenHardcodedTimers = new Set<string>();
    const magicLiteralHits: Array<{
      lineNumber: number;
      literal: string;
      snippet: string;
    }> = [];
    const siemensStyleHits: Array<{
      lineNumber: number;
      token: string;
      kind: "m-marker" | "peripheral";
      snippet: string;
    }> = [];
    const lblPositions = new Map<
      string,
      { label: string; lineNumber: number; rungNumber?: number }
    >();
    const jmpCalls: Array<{
      label: string;
      lineNumber: number;
      rungNumber?: number;
      snippet: string;
    }> = [];
    const isSafetyRoutine = isRoutineSafetyContext(project.platform, routine);
    const isIoMapRoutine = /io_?map|input_?map|hw_?io/i.test(routine.name);
    const isSiemensFbOrFc =
      project.platform === "siemens" &&
      /^(?:FUNCTION_BLOCK|FUNCTION|FB\b|FC\b)/i.test(routine.blockType.trim());

    for (let i = 0; i < routine.lines.length; i++) {
      const lineObj = routine.lines[i];
      const text = lineObj.text;
      const trimmed = text.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("(*")) {
        continue;
      }
      const codeOnly = trimmed
        .replace(/\/\/.*$/, "")
        .replace(/\(\*[\s\S]*?\*\)/g, "")
        .trim();
      if (!codeOnly) continue;

      // 1. Rockwell Ladder writes: OTE, OTL, OTU
      for (const m of codeOnly.matchAll(/\b(OTE|OTL|OTU)\s*\(\s*([A-Za-z0-9_.:[\]]+)\s*\)/gi)) {
        const kind = m[1].toUpperCase() as "OTE" | "OTL" | "OTU";
        const symbol = m[2];
        const occ: WriteOccurrence = {
          symbol,
          kind,
          routineName: routine.name,
          programName: routine.program,
          lineNumber: lineObj.lineNumber,
          rungNumber: lineObj.rungNumber,
          snippet: codeOnly,
        };
        if (kind === "OTE") pushWrite(occ);
        if (kind === "OTL") otlSymbols.set(symbol, occ);
        if (kind === "OTU") otuSymbols.add(symbol);
      }

      // 2. ST / SCL boolean / output assignments outside simple ELSE pair
      const assignMatch = codeOnly.match(
        /^(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*:=\s*(TRUE|FALSE|1|0)\s*;/i
      );
      if (assignMatch) {
        const symbol = assignMatch[1];
        const prevContext = routine.lines
          .slice(Math.max(0, i - 3), i)
          .map((l) => l.text)
          .join("\n");
        const isOutputLike =
          outputTagSet.has(symbol) ||
          /^(q_|b|o_|out_|cmd_|motor|pump|valve|pusher|gantry|agitator)/i.test(symbol);
        // Flag assignments that are in separate IF/override blocks vs same IF/ELSE
        if (isOutputLike && !/^\s*ELSE\b/im.test(prevContext)) {
          pushWrite({
            symbol,
            kind: "ASSIGN",
            routineName: routine.name,
            programName: routine.program,
            lineNumber: lineObj.lineNumber,
            snippet: codeOnly,
            overrideContext: /bypass|override|debug/i.test(prevContext),
          });
        }
      }

      // 3. Commissioning Bypass / AFI / Debug Force Left in Logic
      if (
        /\bAFI\s*\(\s*\)/i.test(codeOnly) ||
        /\b(Safety_Door_Bypass|TempBypass|TestModeBypass|Debug_Force_Bit|DebugOverride|Always_Off|Always_On|[A-Za-z0-9_]*(?:Bypass|Debug_Force|Temp_Override|DebugOverride)[A-Za-z0-9_]*)\b/i.test(
          codeOnly
        )
      ) {
        const matchWord =
          codeOnly.match(/\bAFI\s*\(\s*\)/i)?.[0] ||
          codeOnly.match(
            /\b[A-Za-z0-9_]*(?:Bypass|Debug_Force|Temp_Override|DebugOverride)[A-Za-z0-9_]*\b/i
          )?.[0] ||
          "Bypass/AFI";

        findings.push({
          id: nextId(),
          ruleId: "PLC-COM-001",
          source: "static",
          severity: "critical",
          category: "commissioning",
          title: `Leftover Commissioning Bypass / Debug Hook (${matchWord})`,
          description: `Production logic in "${routine.name}" contains "${matchWord}", which disables or overrides normal machine/safety interlocks.`,
          impact:
            "Shipping a machine with temporary debug bits or AFI() instructions is one of the highest-liability mistakes for small system integrators—it can defeat jam detection, guard interlocks, or E-Stop paths.",
          recommendation:
            "Remove all temporary AFI(), debug force bits, and interlock bypasses prior to FAT sign-off. If a legitimate maintenance jog is needed, implement an audited keyed mode with reduced speed and hold-to-run logic.",
          routineName: routine.name,
          programName: routine.program,
          lineNumber: lineObj.lineNumber,
          rungNumber: lineObj.rungNumber,
          symbol: matchWord,
          codeSnippet: codeOnly,
          standardRef: "ISO 13849-1 / Pre-FAT Commissioning Gate",
          estimatedFixMinutes: 30,
          status: "open",
        });
      }

      // 4. Blocking WHILE / REPEAT loops inside cyclic scan
      if (/^\s*(WHILE|REPEAT)\b/i.test(codeOnly)) {
        findings.push({
          id: nextId(),
          ruleId: "PLC-SCN-001",
          source: "static",
          severity: "critical",
          category: "scan-runtime",
          title: `Blocking ${codeOnly.split(/\s+/)[0].toUpperCase()} Loop Inside Cyclic PLC Scan`,
          description: `Detected a "${codeOnly.split(/\s+/)[0].toUpperCase()}" loop in "${routine.name}" at line ${lineObj.lineNumber} without a guaranteed deterministic bound.`,
          impact:
            "PLC code executes cyclically; waiting on an input or unbounded condition inside WHILE/REPEAT will freeze I/O updates and trip the CPU scan-time watchdog, halting the entire line.",
          recommendation:
            "Replace polling/blocking loops with a non-blocking state machine step and a TON timeout timer so each PLC scan completes deterministically in <10 ms.",
          routineName: routine.name,
          programName: routine.program,
          lineNumber: lineObj.lineNumber,
          codeSnippet: codeOnly,
          suggestedFixCode: `// Non-blocking state step instead of WHILE:\nIF stat_nState = 10 THEN\n    IF bSensorInput THEN\n        stat_nState := 20;\n    END_IF;\nEND_IF;`,
          standardRef: "IEC 61131-3 Real-Time Scan Determinism",
          estimatedFixMinutes: 40,
          status: "open",
        });
      }

      // 5. Unguarded division by zero
      const divMatch = codeOnly.match(
        /(?:\/|\bDIV\s*\([^,]+,\s*)\s*([#A-Za-z_][A-Za-z0-9_.()]*(?:\([^)]*\))?)/i
      );
      if (divMatch && !/^https?:/i.test(codeOnly)) {
        const divisor = divMatch[1].replace(/^#/, "");
        // Ignore literal numeric divisors
        if (!/^\d+(\.\d+)?$/.test(divisor)) {
          const surrounding = routine.lines
            .slice(Math.max(0, i - 3), i + 1)
            .map((l) => l.text)
            .join(" ");
          const hasZeroGuard = new RegExp(
            `${divisor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(?:<>|!=|>|>=)\\s*0|\\b(?:NEQ|GRT)\\s*\\(\\s*${divisor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
            "i"
          ).test(surrounding);

          if (!hasZeroGuard) {
            findings.push({
              id: nextId(),
              ruleId: "PLC-LOG-003",
              source: "static",
              severity: "high",
              category: "logic-safety",
              title: `Unguarded Division by Zero Risk (${divisor})`,
              description: `Division by variable "${divisor}" in "${routine.name}" (line ${lineObj.lineNumber}) has no visible zero-check guard immediately preceding it.`,
              impact:
                "On startup, idle cycle, or zero-flow conditions, dividing by zero causes NaN/INF values (corrupting KPIs/PIDs) or triggers a minor/major PLC fault depending on CPU configuration.",
              recommendation: `Guard the division with an explicit check (e.g., IF ${divisor} > 0.0001 THEN ... ELSE result := 0.0; END_IF;).`,
              routineName: routine.name,
              programName: routine.program,
              lineNumber: lineObj.lineNumber,
              rungNumber: lineObj.rungNumber,
              symbol: divisor,
              codeSnippet: codeOnly,
              suggestedFixCode: `IF ${divisor} > 0.001 THEN\n    ${codeOnly}\nELSE\n    // Safe fallback value\nEND_IF;`,
              standardRef: "IEC 61131-3 Defensive Arithmetic",
              estimatedFixMinutes: 15,
              status: "open",
            });
          }
        }
      }

      // 6. Direct Physical I/O in Business/Sequence Logic
      const ioMatch = codeOnly.match(
        /(Local:\d+:[IO]\.[A-Za-z0-9_.]+|%[IQ][XBWDL]?\d+(?:\.\d+)*)/
      );
      if (ioMatch && !/io_?map|input_?map|output_?map|hw_?io/i.test(routine.name)) {
        directIoLines.push(lineObj.lineNumber);
      }

      // 7. Hardcoded Timer Presets
      const tonL5x = codeOnly.match(/\b(TON|TOF|RTO)\s*\(\s*([A-Za-z0-9_.]+)\s*,\s*(\d+)\s*,/i);
      const tonIec = codeOnly.match(/\b([A-Za-z0-9_#]+)\s*\([^)]*PT\s*:=\s*(T#[\w.]+)/i);
      if (tonL5x || tonIec) {
        const tName = tonL5x ? tonL5x[2] : tonIec![1];
        const tVal = tonL5x ? `${tonL5x[3]} ms` : tonIec![2];
        const key = `${routine.name}:${tName}`;
        if (!seenHardcodedTimers.has(key)) {
          seenHardcodedTimers.add(key);
          findings.push({
            id: nextId(),
            ruleId: "PLC-MNT-001",
            source: "static",
            severity: "medium",
            category: "maintainability",
            title: `Hardcoded Timer Preset (${tName} = ${tVal})`,
            description: `Timer "${tName}" in "${routine.name}" uses a hardcoded literal preset (${tVal}) instead of a configurable parameter/recipe tag.`,
            impact:
              "Tuning dwell, debounce, or jam timers during plant startup requires going online with PLC software instead of adjusting parameters from the HMI or recipe DB.",
            recommendation:
              "Bind timer presets to retentive configuration/recipe tags with min/max HMI bounds so commissioning adjustments require zero code edits.",
            routineName: routine.name,
            programName: routine.program,
            lineNumber: lineObj.lineNumber,
            rungNumber: lineObj.rungNumber,
            symbol: tName,
            codeSnippet: codeOnly,
            standardRef: "ISA-88 Parameterization / Maintainability",
            estimatedFixMinutes: 15,
            status: "open",
          });
        }
      }

      // 8. Track Timer/Counter Instance Invocations for PLC-LOG-005
      const seenTimerOffsets = new Set<number>();
      for (const m of codeOnly.matchAll(
        /\b(TON|TOF|RTO|TONR|TOFR|CTU|CTD|CTUD)\s*\(\s*(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*(?:,|\))/gi
      )) {
        const inst = m[2].replace(/^#/, "");
        const afterNameIdx = (m.index || 0) + m[0].length - 1;
        // Skip if formal parameter style like TON(IN := ...)
        if (/^\s*:=/.test(codeOnly.slice(afterNameIdx))) continue;
        seenTimerOffsets.add(m.index || 0);
        pushTimerCounterCall({
          instance: inst,
          kind: m[1].toUpperCase(),
          routineName: routine.name,
          programName: routine.program,
          lineNumber: lineObj.lineNumber,
          rungNumber: lineObj.rungNumber,
          snippet: codeOnly,
        });
      }

      for (const m of codeOnly.matchAll(
        /(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*\(([^()]*)\)/g
      )) {
        if (seenTimerOffsets.has(m.index || 0)) continue;
        const rawName = m[1].replace(/^#/, "");
        const upper = rawName.toUpperCase();
        if (NON_TIMER_CALL_KEYWORDS.has(upper)) continue;
        const args = m[2] || "";
        const baseName = rawName.split(".").pop() || rawName;
        const declaredType =
          timerCounterTagMap.get(rawName.toLowerCase()) ||
          timerCounterTagMap.get(baseName.toLowerCase());
        const hasTimerCounterNamedArg = /\b(?:PT|PV|CU|CD)\s*:=/i.test(args);
        const looksLikeTimerCounterInst =
          /^(?:ton|tof|rto|tmr|timer|ctu|ctd|ctr|cnt|fb_?(?:ton|tof|rto|ctu|ctd|timer|counter)|stat_(?:ton|tof|rto|ctu|ctd))/i.test(
            baseName
          ) && /\b(?:IN|PT|CU|CD|PV|R)\s*:=/i.test(args);

        if (declaredType || hasTimerCounterNamedArg || looksLikeTimerCounterInst) {
          const inferredKind =
            declaredType ||
            (/\b(?:CU|CD|PV)\s*:=/i.test(args) || /ctu|ctd|ctr|cnt/i.test(baseName)
              ? "COUNTER"
              : "TIMER");
          pushTimerCounterCall({
            instance: rawName,
            kind: inferredKind,
            routineName: routine.name,
            programName: routine.program,
            lineNumber: lineObj.lineNumber,
            rungNumber: lineObj.rungNumber,
            snippet: codeOnly,
          });
        }
      }

      // 9. PLC-SAF-001: Safety/E-Stop Signal OR'd with Non-Safety Bypass/Permissive OR Written in Non-Safety Routine
      const emitSafetyViolation = (
        symbol: string,
        title: string,
        description: string,
        recommendation: string,
        suggestedFixCode?: string
      ) => {
        const dedupKey = `${routine.name}:${lineObj.lineNumber}:${symbol.toLowerCase()}`;
        if (seenSafetyFindings.has(dedupKey)) return;
        seenSafetyFindings.add(dedupKey);
        findings.push({
          id: nextId(),
          ruleId: "PLC-SAF-001",
          source: "static",
          severity: "high",
          category: "logic-safety",
          title,
          description,
          impact:
            "Bypassing an E-Stop/guard interlock in parallel logic or mutating safety status tags from non-safety routines undermines functional safety integrity (ISO 13849-1 / IEC 62061) and exposes integrators to severe liability.",
          recommendation,
          routineName: routine.name,
          programName: routine.program,
          lineNumber: lineObj.lineNumber,
          rungNumber: lineObj.rungNumber,
          symbol,
          codeSnippet: codeOnly,
          suggestedFixCode,
          standardRef: "ISO 13849-1 / IEC 62061 Safety Segregation",
          estimatedFixMinutes: 35,
          status: "open",
        });
      };

      // 9a. Ladder parallel branch [branch1, branch2] OR'ing a safety signal with non-safety permissive/bypass
      for (const brMatch of codeOnly.matchAll(/\[([^\[\]]+,[^\[\]]+)\]/g)) {
        const branches = brMatch[1].split(",");
        let safetySym: string | null = null;
        let safetyIsNormallyOpen = false;
        let otherNonSafetySym: string | null = null;
        let otherIsBypass = false;

        for (const br of branches) {
          for (const cm of br.matchAll(/\b(XIC|XIO)\s*\(\s*(?:#)?([A-Za-z0-9_.:[\]]+)\s*\)/gi)) {
            const instr = cm[1].toUpperCase();
            const sym = cm[2].replace(/^#/, "");
            if (isSafetyIdentifier(sym)) {
              safetySym = sym;
              if (instr === "XIC") safetyIsNormallyOpen = true;
            } else {
              otherNonSafetySym = otherNonSafetySym || sym;
              if (BYPASS_OR_NONSAFETY_RE.test(sym)) {
                otherNonSafetySym = sym;
                otherIsBypass = true;
              }
            }
          }
        }

        if (safetySym && otherNonSafetySym) {
          const isFaultTripRung =
            !safetyIsNormallyOpen &&
            !otherIsBypass &&
            /\b(?:OTE|OTL)\s*\(\s*[A-Za-z0-9_.]*(?:fault|alarm|trip|err|stop)/i.test(
              codeOnly
            );
          if (!isFaultTripRung) {
            emitSafetyViolation(
              safetySym,
              `Safety Signal "${safetySym}" OR'd with Non-Safety Branch ("${otherNonSafetySym}")`,
              `Ladder parallel branch in "${routine.name}" (line ${lineObj.lineNumber}) places safety/E-Stop signal "${safetySym}" in parallel (OR) with non-safety signal "${otherNonSafetySym}".`,
              `Remove "${otherNonSafetySym}" from the parallel safety branch and wire "${safetySym}" strictly in series ahead of all hazardous outputs.`,
              `// Wire safety strictly in series (never OR'd with bypasses):\nXIC(${safetySym})XIC(Auto_Run_Permissive)OTE(Motor_Run);`
            );
          }
        }
      }

      // 9b. ST/SCL boolean OR with safety signal, or De Morgan NOT safety AND NOT bypass
      if (/\bOR\b/i.test(codeOnly)) {
        const isFaultAssign = /(?:fault|alarm|trip|err|stop)\s*:=/i.test(codeOnly);
        for (const om of codeOnly.matchAll(
          /(NOT\s+)?(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\)?\s+OR\s+\(?(NOT\s+)?(?:#)?([A-Za-z_][A-Za-z0-9_.]*)/gi
        )) {
          const negL = Boolean(om[1]);
          const left = om[2].replace(/^#/, "");
          const negR = Boolean(om[3]);
          const right = om[4].replace(/^#/, "");

          let safetySym: string | null = null;
          let otherSym: string | null = null;
          if (isSafetyIdentifier(left) && !negL && !isSafetyIdentifier(right)) {
            safetySym = left;
            otherSym = right;
          } else if (isSafetyIdentifier(right) && !negR && !isSafetyIdentifier(left)) {
            safetySym = right;
            otherSym = left;
          }

          if (safetySym && otherSym) {
            const isExplicitBypass =
              BYPASS_OR_NONSAFETY_RE.test(otherSym) || /^TRUE$/i.test(otherSym);
            if (isExplicitBypass || !isFaultAssign) {
              emitSafetyViolation(
                safetySym,
                `Safety Signal "${safetySym}" OR'd with Non-Safety Permissive ("${otherSym}")`,
                `Expression in "${routine.name}" (line ${lineObj.lineNumber}) ORs safety/E-Stop tag "${safetySym}" with non-safety signal "${otherSym}", allowing machine motion even when safety is tripped.`,
                `Enforce "${safetySym}" as a mandatory series AND condition with no bypass OR branch in standard logic.`,
                `IF ${safetySym} AND bAutoRunPermissive THEN\n    // Safe motion permitted\nEND_IF;`
              );
            }
          }
        }
      }

      for (const dm of codeOnly.matchAll(
        /\bNOT\s+(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s+AND\s+NOT\s+(?:#)?([A-Za-z_][A-Za-z0-9_.]*)/gi
      )) {
        const a = dm[1].replace(/^#/, "");
        const b = dm[2].replace(/^#/, "");
        if (isSafetyIdentifier(a) && BYPASS_OR_NONSAFETY_RE.test(b)) {
          emitSafetyViolation(
            a,
            `Safety Trip "${a}" Inhibited by Non-Safety Bypass ("${b}")`,
            `De Morgan interlock in "${routine.name}" (line ${lineObj.lineNumber}) gates E-Stop/safety shutdown "${a}" behind "NOT ${b}", defeating emergency stop action when bypass is active.`,
            `Remove "NOT ${b}" so loss of "${a}" unconditionally stops hazardous actuators.`
          );
        } else if (isSafetyIdentifier(b) && BYPASS_OR_NONSAFETY_RE.test(a)) {
          emitSafetyViolation(
            b,
            `Safety Trip "${b}" Inhibited by Non-Safety Bypass ("${a}")`,
            `De Morgan interlock in "${routine.name}" (line ${lineObj.lineNumber}) gates E-Stop/safety shutdown "${b}" behind "NOT ${a}", defeating emergency stop action when bypass is active.`,
            `Remove "NOT ${a}" so loss of "${b}" unconditionally stops hazardous actuators.`
          );
        }
      }

      // 9c. Safety/E-Stop signal written inside a non-safety routine
      // Class="Safety" or F_ safety-prefixed tag writes elevate to critical PLC-SAF-002;
      // other safety-named signal writes emit high PLC-SAF-001.
      const emitSafetyClassWriteViolation = (
        symbol: string,
        writeDesc: string
      ) => {
        const dedupKey = `${routine.name}:${lineObj.lineNumber}:${symbol.toLowerCase()}`;
        if (seenSafetyFindings.has(dedupKey)) return;
        seenSafetyFindings.add(dedupKey);
        findings.push({
          id: nextId(),
          ruleId: "PLC-SAF-002",
          source: "static",
          severity: "critical",
          category: "logic-safety",
          title: `Safety-Class / Fail-Safe Tag "${symbol}" Written in Non-Safety Routine`,
          description: `Standard (non-safety) routine "${routine.name}" (line ${lineObj.lineNumber}) ${writeDesc}. Writing to Class="Safety" or F_ fail-safe tags outside a certified safety task violates safety segregation.`,
          impact:
            "Standard application logic modifying safety-rated or fail-safe tags breaks GuardLogix / Siemens F-CPU safety isolation and creates a critical compliance and personnel safety hazard.",
          recommendation: `Move all writes to "${symbol}" exclusively into a certified Safety Program/Task (Class="Safety" / F-FB) and consume safety status strictly read-only in standard logic.`,
          routineName: routine.name,
          programName: routine.program,
          lineNumber: lineObj.lineNumber,
          rungNumber: lineObj.rungNumber,
          symbol,
          codeSnippet: codeOnly,
          standardRef: "ISO 13849-1 / IEC 62061 / GuardLogix Safety Architecture",
          estimatedFixMinutes: 45,
          status: "open",
        });
      };

      if (!isSafetyRoutine) {
        for (const m of codeOnly.matchAll(
          /\b(OTE|OTL|OTU|CLR)\s*\(\s*(?:#)?([A-Za-z0-9_.:[\]]+)\s*\)/gi
        )) {
          const instr = m[1].toUpperCase();
          const sym = m[2].replace(/^#/, "");
          if (isClassSafetyOrFPrefixTag(sym)) {
            emitSafetyClassWriteViolation(
              sym,
              `directly writes safety-class tag "${sym}" via ${instr}()`
            );
          } else if (instr !== "CLR" && isSafetyIdentifier(sym)) {
            emitSafetyViolation(
              sym,
              `Safety Signal "${sym}" Written Inside Non-Safety Routine`,
              `Standard routine "${routine.name}" (line ${lineObj.lineNumber}) directly writes safety/E-Stop signal "${sym}" via ${instr}().`,
              `Move all writes to safety status signals into a dedicated safety program/task (GuardLogix / TwinSAFE / F-CPU) or read them strictly read-only from hardwired safety relay inputs.`
            );
          }
        }

        for (const m of codeOnly.matchAll(
          /\bMOV\s*\(\s*[^,]+,\s*(?:#)?([A-Za-z0-9_.:[\]]+)\s*\)/gi
        )) {
          const sym = m[1].replace(/^#/, "");
          if (isClassSafetyOrFPrefixTag(sym)) {
            emitSafetyClassWriteViolation(
              sym,
              `writes safety-class tag "${sym}" via MOV()`
            );
          }
        }

        const stSafeWrite = codeOnly.match(
          /(?:^|\b(?:THEN|ELSE)\s+)(?:#)?("?[A-Za-z_][A-Za-z0-9_."]*"?)\s*:=\s*([^;]+);?/i
        );
        if (stSafeWrite) {
          const rawSym = stSafeWrite[1].replace(/^#/, "").trim();
          const sym = rawSym.replace(/"/g, "");
          const rhs = stSafeWrite[2].trim();
          const isDirectHwInputMap =
            isIoMapRoutine && /^(?:%I|Local:\d+:I\.)/i.test(rhs);
          if (isClassSafetyOrFPrefixTag(rawSym)) {
            emitSafetyClassWriteViolation(
              sym,
              `assigns "${sym} := ${rhs}"`
            );
          } else if (isSafetyIdentifier(sym) && !isDirectHwInputMap) {
            emitSafetyViolation(
              sym,
              `Safety Signal "${sym}" Written Inside Non-Safety Routine`,
              `Non-safety routine "${routine.name}" (line ${lineObj.lineNumber}) assigns "${sym} := ${rhs}". Safety/E-Stop signals must never be driven or forced by standard application logic.`,
              `Keep "${sym}" strictly read-only in standard routines and drive safety state solely from safety-rated hardware inputs or a certified safety task.`
            );
          }
        }
      }

      // 9d. PLC-SAF-002: GuardLogix / Safety Reset Missing Rising-Edge One-Shot
      {
        const isLadderLine =
          routine.language === "LD" || /^Rung\s+\d+:/i.test(codeOnly);
        const seenResetSymsOnLine = new Set<string>();
        for (const rm of codeOnly.matchAll(SAFETY_RESET_INPUT_RE)) {
          const sym = rm[1].replace(/^#/, "");
          if (
            !sym ||
            seenResetSymsOnLine.has(sym.toLowerCase()) ||
            EDGE_DERIVED_SYMBOL_RE.test(sym)
          ) {
            continue;
          }
          seenResetSymsOnLine.add(sym.toLowerCase());

          const escapedSym = sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

          if (isLadderLine) {
            // Only inspect when used as an input contact (XIC/XIO), not as an OTE/ONS storage bit
            const isReadAsContact = new RegExp(
              `\\b(?:XIC|XIO)\\s*\\(\\s*(?:#)?${escapedSym}\\s*\\)`,
              "i"
            ).test(codeOnly);
            if (!isReadAsContact) continue;

            const hasLadderEdge =
              EDGE_DETECTOR_IN_EXPR_RE.test(codeOnly) ||
              new RegExp(
                `\\bXIO\\s*\\(\\s*(?:#)?${escapedSym}_?(?:prev|old|last|mem|z1)\\s*\\)`,
                "i"
              ).test(codeOnly);

            if (!hasLadderEdge) {
              findings.push({
                id: nextId(),
                ruleId: "PLC-SAF-002",
                source: "static",
                severity: "critical",
                category: "logic-safety",
                title: `Safety Reset Input "${sym}" Missing Rising-Edge One-Shot (ONS/OSR)`,
                description: `Safety/E-Stop/guard reset input "${sym}" in "${routine.name}" (line ${lineObj.lineNumber}) is evaluated directly without rising-edge detection (ONS / OSR / R_TRIG / P_TRIG).`,
                impact:
                  "If an operator tapes down the reset pushbutton or the contact welds closed, level-triggered reset logic will continuously auto-reset E-Stop/guard trips—violating ISO 13849-1 manual reset requirements.",
                recommendation: `Insert a rising-edge one-shot (ONS / OSR) immediately after XIC(${sym}) so a stuck-high reset button can only produce a single pulse and cannot auto-reset subsequent trips.`,
                routineName: routine.name,
                programName: routine.program,
                lineNumber: lineObj.lineNumber,
                rungNumber: lineObj.rungNumber,
                symbol: sym,
                codeSnippet: codeOnly,
                suggestedFixCode: `XIC(${sym})ONS(ONS_${sym.replace(/[^A-Za-z0-9_]/g, "_")})XIC(Safety_GuardGate_Closed)OTE(Safety_Zone_Reset);`,
                standardRef: "ISO 13849-1 §5.2.2 / GuardLogix Safety Reset",
                estimatedFixMinutes: 20,
                status: "open",
              });
            }
          } else {
            // ST / SCL: ignore pure assignment targets (e.g., SafetyReset := FALSE) or prev-scan edge bookkeeping
            const isLhsWriteOnly = new RegExp(
              `^(?:#)?${escapedSym}\\s*:=`,
              "i"
            ).test(codeOnly);
            if (isLhsWriteOnly) continue;

            const isEdgePrevStore = new RegExp(
              `^(?:#)?[A-Za-z0-9_.]*(?:prev|old|last|mem|z1)\\s*:=\\s*(?:#)?${escapedSym}\\s*;`,
              "i"
            ).test(codeOnly);
            if (isEdgePrevStore) continue;

            const isManualEdgeExpr = new RegExp(
              `(?:(?:#)?${escapedSym}\\s+AND\\s+NOT\\s+(?:#)?[A-Za-z0-9_.]*(?:prev|old|last|mem|z1)|NOT\\s+(?:#)?[A-Za-z0-9_.]*(?:prev|old|last|mem|z1)\\s+AND\\s+(?:#)?${escapedSym})`,
              "i"
            ).test(codeOnly);
            if (isManualEdgeExpr) continue;

            // Check if sym itself is consumed by an R_TRIG / P_TRIG / OSRI call
            const surroundingEdgeWindow = routine.lines
              .slice(Math.max(0, i - 2), Math.min(routine.lines.length, i + 2))
              .map((l) => l.text)
              .join(" ");

            const isEdgeFbInput =
              new RegExp(
                `\\b(?:CLK|IN|InputBit)\\s*:=\\s*(?:#)?${escapedSym}\\b`,
                "i"
              ).test(codeOnly) ||
              new RegExp(
                `\\b(?:ONS|OSR|OSRI|R_TRIG|P_TRIG|FP|PosEdge|[A-Za-z0-9_#.]*(?:r_?trig|p_?trig|rtrig|ptrig|ons|osr|edge|pulse)[A-Za-z0-9_.]*)\\s*\\([^)]*\\b${escapedSym}\\b`,
                "i"
              ).test(surroundingEdgeWindow) ||
              [...edgeBlockTagSet].some((edgeInst) =>
                new RegExp(
                  `\\b${edgeInst.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\([^)]*\\b${escapedSym}\\b`,
                  "i"
                ).test(surroundingEdgeWindow)
              );

            if (!isEdgeFbInput) {
              findings.push({
                id: nextId(),
                ruleId: "PLC-SAF-002",
                source: "static",
                severity: "critical",
                category: "logic-safety",
                title: `Safety Reset Input "${sym}" Missing Rising-Edge One-Shot (R_TRIG/P_TRIG)`,
                description: `Safety/E-Stop/guard reset input "${sym}" in "${routine.name}" (line ${lineObj.lineNumber}) is used directly in logic without rising-edge detection (R_TRIG / P_TRIG / ONS / OSR).`,
                impact:
                  "A stuck, welded, or taped-down reset pushbutton will continuously re-arm safety circuits on every PLC scan, violating ISO 13849-1 manual reset integrity.",
                recommendation: `Feed "${sym}" into a dedicated R_TRIG / P_TRIG function block and trigger safety resets strictly from its single-scan .Q rising-edge output.`,
                routineName: routine.name,
                programName: routine.program,
                lineNumber: lineObj.lineNumber,
                rungNumber: lineObj.rungNumber,
                symbol: sym,
                codeSnippet: codeOnly,
                suggestedFixCode: `fbSafetyResetEdge(CLK := ${sym});\nIF fbSafetyResetEdge.Q AND bGuardClosed THEN\n    // Single rising-edge safety reset\nEND_IF;`,
                standardRef: "ISO 13849-1 §5.2.2 / GuardLogix & IEC Safety Reset",
                estimatedFixMinutes: 20,
                status: "open",
              });
            }
          }
        }
      }

      // 9e. PLC-MOT-001: Unprotected Motion / Servo Command (Rockwell MSO/MAM/MAJ/MAG & PLCopen MC_*)
      {
        const isLadderLine =
          routine.language === "LD" || /^Rung\s+\d+:/i.test(codeOnly);
        const motionHitsOnLine: Array<{
          instr: string;
          symbol: string;
          fullCall: string;
        }> = [];

        // Rockwell motion instructions: MSO, MAM, MAJ, MAG
        for (const mm of codeOnly.matchAll(/\b(MSO|MAM|MAJ|MAG)\s*\(([^)]*)\)/gi)) {
          const instr = mm[1].toUpperCase();
          const axisArg = (mm[2].split(",")[0] || instr).trim();
          motionHitsOnLine.push({
            instr,
            symbol: axisArg,
            fullCall: mm[0],
          });
        }

        // Direct PLCopen Motion block calls: MC_Power, MC_MoveAbsolute, MC_MoveVelocity, MC_MoveRelative
        for (const mc of codeOnly.matchAll(
          /\b(MC_Power|MC_MoveAbsolute|MC_MoveVelocity|MC_MoveRelative)\s*\(([^)]*)\)?/gi
        )) {
          const instr = mc[1];
          let fullCall = mc[0];
          if (!fullCall.includes(")")) {
            for (
              let k = i + 1;
              k < Math.min(routine.lines.length, i + 7);
              k++
            ) {
              fullCall += " " + routine.lines[k].text.trim();
              if (routine.lines[k].text.includes(")")) break;
            }
          }
          motionHitsOnLine.push({
            instr,
            symbol: instr,
            fullCall,
          });
        }

        // Declared PLCopen Motion FB instance calls (e.g., fbAxisMove : MC_MoveAbsolute)
        if (motionBlockTagMap.size > 0) {
          for (const ic of codeOnly.matchAll(
            /(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*\(([^)]*)\)?/g
          )) {
            const rawInst = ic[1].replace(/^#/, "");
            if (MOTION_BLOCK_TYPE_RE.test(rawInst)) continue;
            const baseInst = rawInst.split(".").pop() || rawInst;
            const mcType =
              motionBlockTagMap.get(rawInst.toLowerCase()) ||
              motionBlockTagMap.get(baseInst.toLowerCase());
            if (!mcType) continue;
            let fullCall = ic[0];
            if (!fullCall.includes(")")) {
              for (
                let k = i + 1;
                k < Math.min(routine.lines.length, i + 7);
                k++
              ) {
                fullCall += " " + routine.lines[k].text.trim();
                if (routine.lines[k].text.includes(")")) break;
              }
            }
            motionHitsOnLine.push({
              instr: mcType,
              symbol: rawInst,
              fullCall,
            });
          }
        }

        for (const mh of motionHitsOnLine) {
          // Skip explicit safe disable/reset calls (Execute := FALSE / Enable := FALSE)
          if (
            /\b(?:Execute|Enable)\s*:=\s*(?:FALSE|0)\b/i.test(mh.fullCall)
          ) {
            continue;
          }

          let interlockContext = `${codeOnly} ${mh.fullCall}`;

          if (isLadderLine) {
            // If rung references a permissive tag computed on a preceding rung, include its definition
            const rungContacts = [
              ...codeOnly.matchAll(/\bXIC\s*\(\s*([A-Za-z0-9_.]+)\s*\)/gi),
            ].map((m) => m[1]);
            for (
              let k = Math.max(0, i - 6);
              k < i;
              k++
            ) {
              const prevText = routine.lines[k].text;
              for (const rc of rungContacts) {
                if (
                  new RegExp(
                    `\\bOTE\\s*\\(\\s*${rc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\)`,
                    "i"
                  ).test(prevText)
                ) {
                  interlockContext += " " + prevText;
                }
              }
            }
          } else {
            // Walk backward to collect only genuinely enclosing IF/ELSIF conditions (skip closed IF blocks)
            let closedIfDepth = 0;
            const execVarMatch = mh.fullCall.match(
              /\b(?:Execute|Enable)\s*:=\s*(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\b/i
            );
            const execVar = execVarMatch ? execVarMatch[1] : null;

            for (let k = i - 1; k >= Math.max(0, i - 10); k--) {
              const prevClean = routine.lines[k].text
                .replace(/\/\/.*$/, "")
                .replace(/\(\*[\s\S]*?\*\)/g, "")
                .trim();
              if (!prevClean) continue;
              if (/^\s*END_IF\b/i.test(prevClean)) {
                closedIfDepth++;
                continue;
              }
              if (/^\s*IF\b/i.test(prevClean)) {
                if (closedIfDepth > 0) {
                  closedIfDepth--;
                } else {
                  interlockContext += " " + prevClean;
                }
                continue;
              }
              if (/^\s*ELSIF\b/i.test(prevClean) && closedIfDepth === 0) {
                interlockContext += " " + prevClean;
                continue;
              }
              if (
                execVar &&
                closedIfDepth === 0 &&
                new RegExp(
                  `^(?:#)?${execVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:=`,
                  "i"
                ).test(prevClean)
              ) {
                interlockContext += " " + prevClean;
              }
            }
          }

          if (!MOTION_INTERLOCK_RE.test(interlockContext)) {
            findings.push({
              id: nextId(),
              ruleId: "PLC-MOT-001",
              source: "static",
              severity: "high",
              category: "logic-safety",
              title: `Unprotected Motion / Servo Command (${mh.instr} on "${mh.symbol}")`,
              description: `Motion instruction "${mh.instr}" in "${routine.name}" (line ${lineObj.lineNumber}) executes without visible Homed, SafetyOK/E-Stop, or AxisFault interlock checks in the rung or enclosing condition.`,
              impact:
                "Issuing servo power or move commands without verifying axis homing, safety zone healthy status, and clear drive faults risks mechanical crashes, overtravel damage, and serious operator injury.",
              recommendation: `Gate "${mh.instr}" strictly behind verified SafetyOK/STO, AxisHomedStatus (for moves), and NOT AxisFault interlocks.`,
              routineName: routine.name,
              programName: routine.program,
              lineNumber: lineObj.lineNumber,
              rungNumber: lineObj.rungNumber,
              symbol: mh.symbol,
              codeSnippet: codeOnly,
              suggestedFixCode: isLadderLine
                ? `XIC(Sys_SafetyOK)XIC(${mh.symbol}.AxisHomedStatus)XIO(${mh.symbol}.PhysicalAxisFault)${codeOnly.replace(/^Rung\s+\d+:\s*/i, "")}`
                : `IF bSafetyOK AND bAxisHomed AND NOT bAxisFault THEN\n    ${codeOnly}\nEND_IF;`,
              standardRef: "PLCopen Motion / Rockwell CIP Motion Safety",
              estimatedFixMinutes: 30,
              status: "open",
            });
          }
        }
      }

      // 9f. PLC-PML-001 (Ladder): Direct Fault/Abort -> Execute jump via EQU/MOV
      if (routine.language === "LD" || /^Rung\s+\d+:/i.test(codeOnly)) {
        for (const em of codeOnly.matchAll(
          /\bEQU\s*\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*,\s*(\d+|[A-Za-z_][A-Za-z0-9_.]*)\s*\)/gi
        )) {
          const stVar = em[1];
          const fromState = em[2];
          if (!STATE_VAR_RE.test(stVar)) continue;
          const escapedVar = stVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const movRe = new RegExp(
            `\\bMOV\\s*\\(\\s*(\\d+|[A-Za-z_][A-Za-z0-9_.]*)\\s*,\\s*${escapedVar}\\s*\\)`,
            "gi"
          );
          const rungComment =
            lineObj.rungNumber !== undefined
              ? routine.rungs.find((rg) => rg.number === lineObj.rungNumber)
                  ?.comment || ""
              : "";

          for (const mm of codeOnly.matchAll(movRe)) {
            const toState = mm[1];
            if (toState.toLowerCase() === fromState.toLowerCase()) continue;

            if (
              isPackmlFaultState(fromState, rungComment) &&
              !isPackmlSafeTargetFromFault(toState, new Map())
            ) {
              findings.push({
                id: nextId(),
                ruleId: "PLC-PML-001",
                source: "static",
                severity: "high",
                category: "logic-safety",
                title: `Unsafe PackML Ladder Fault Jump (${stVar}: ${fromState} → ${toState})`,
                description: `Ladder rung in "${routine.name}" (line ${lineObj.lineNumber}) transitions state tag "${stVar}" directly from Fault/Abort state "${fromState}" to active state "${toState}" without Clearing/Resetting.`,
                impact:
                  "Jumping straight from a Fault/Abort step into active machine execution bypasses homing and fault acknowledgment, risking sudden unexpected restart.",
                recommendation: `From Fault/Abort state "${fromState}", transition only to Stopped/Idle (0) or a Resetting/Homing step gated by an edge-detected Fault Reset and SafetyOK.`,
                routineName: routine.name,
                programName: routine.program,
                lineNumber: lineObj.lineNumber,
                rungNumber: lineObj.rungNumber,
                symbol: stVar,
                codeSnippet: codeOnly,
                standardRef: "ANSI/ISA-TR88.00.02 (PackML) State Model",
                estimatedFixMinutes: 30,
                status: "open",
              });
            } else if (
              isPackmlStoppedOrIdle(fromState, rungComment) &&
              isPackmlExecuteOrRunTarget(toState, new Map()) &&
              !/\b[A-Za-z0-9_.]*(?:homed|home_?(?:ok|done|complete)|reset(?:_?done|_?ok|_?complete)?|cleared|init_?(?:done|ok))[A-Za-z0-9_.]*\b/i.test(
                codeOnly
              )
            ) {
              findings.push({
                id: nextId(),
                ruleId: "PLC-PML-001",
                source: "static",
                severity: "high",
                category: "logic-safety",
                title: `Unsafe PackML Ladder Transition (${stVar}: ${fromState} → ${toState}) Missing Homing/Reset Guard`,
                description: `Ladder rung in "${routine.name}" (line ${lineObj.lineNumber}) jumps "${stVar}" from Stopped/Idle (${fromState}) directly to active state "${toState}" without a Homed/Resetting guard.`,
                impact:
                  "Entering automatic execution from Stopped/Idle without homing or reset confirmation risks mechanical collisions or unexpected startup.",
                recommendation: `Require verified Homed / ResetComplete and SafetyOK interlocks (or transition through a dedicated Resetting/Homing step) before entering "${toState}".`,
                routineName: routine.name,
                programName: routine.program,
                lineNumber: lineObj.lineNumber,
                rungNumber: lineObj.rungNumber,
                symbol: stVar,
                codeSnippet: codeOnly,
                standardRef: "ANSI/ISA-TR88.00.02 (PackML) State Model",
                estimatedFixMinutes: 30,
                status: "open",
              });
            }
          }
        }
      }

      // 9g. PLC-SIE-001: Siemens TIA Portal Styleguide Violation (Global M-Markers / Immediate Peripheral I/O in FB/FC)
      if (isSiemensFbOrFc) {
        for (const mm of codeOnly.matchAll(
          /%[Mm](?:[BbWwDdLl])?\d+(?:\.\d+)?\b/g
        )) {
          siemensStyleHits.push({
            lineNumber: lineObj.lineNumber,
            token: mm[0],
            kind: "m-marker",
            snippet: codeOnly,
          });
        }
        const seenPeriphOnLine = new Set<string>();
        for (const pm of codeOnly.matchAll(
          /(?:"[^"]+"|%[IQ][XBWDL]?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_.]*):P\b|%[IQ][WD]\d+\b|%P[IQ][BWD]\d+\b/gi
        )) {
          const tok = pm[0];
          if (seenPeriphOnLine.has(tok)) continue;
          seenPeriphOnLine.add(tok);
          siemensStyleHits.push({
            lineNumber: lineObj.lineNumber,
            token: tok,
            kind: "peripheral",
            snippet: codeOnly,
          });
        }
      }

      // 9h. PLC-RWK-001: Rockwell Unsafe Jump (JMP/LBL) & Unlatched Major Fault Clearing (SSV)
      if (project.platform === "rockwell") {
        for (const lm of codeOnly.matchAll(/\bLBL\s*\(\s*([A-Za-z0-9_]+)\s*\)/gi)) {
          const key = lm[1].toLowerCase();
          if (!lblPositions.has(key)) {
            lblPositions.set(key, {
              label: lm[1],
              lineNumber: lineObj.lineNumber,
              rungNumber: lineObj.rungNumber,
            });
          }
        }
        for (const jm of codeOnly.matchAll(/\bJMP\s*\(\s*([A-Za-z0-9_]+)\s*\)/gi)) {
          jmpCalls.push({
            label: jm[1],
            lineNumber: lineObj.lineNumber,
            rungNumber: lineObj.rungNumber,
            snippet: codeOnly,
          });
        }
        for (const sm of codeOnly.matchAll(
          /\bSSV\s*\(\s*Program\s*,\s*([^,]+),\s*MajorFaultRecord\s*,([^)]+)\)/gi
        )) {
          const faultContext = routine.lines
            .slice(
              Math.max(0, i - 4),
              Math.min(routine.lines.length, i + 5)
            )
            .map((l) => l.text)
            .join("\n");
          const hasAlarmLatch =
            /\bOTL\s*\(\s*[A-Za-z0-9_.]*(?:alarm|alm|fault|flt|latch|trip|err|log|hist)[A-Za-z0-9_.]*\s*\)/i.test(
              faultContext
            ) ||
            /\b[A-Za-z0-9_#.]*(?:alarm|alm|fault|flt|latch|trip|err)[A-Za-z0-9_.]*\s*:=\s*(?:TRUE|1)\b/i.test(
              faultContext
            );
          if (!hasAlarmLatch) {
            findings.push({
              id: nextId(),
              ruleId: "PLC-RWK-001",
              source: "static",
              severity: "high",
              category: "scan-runtime",
              title: `Unlatched Major Fault Clearing via SSV(Program, ${sm[1].trim()}, MajorFaultRecord)`,
              description: `Routine "${routine.name}" (line ${lineObj.lineNumber}) clears controller MajorFaultRecord via SSV() without latching a diagnostic alarm bit or fault history record.`,
              impact:
                "Silently clearing Major Faults hides recurring arithmetic overflows, array out-of-bounds bugs, or I/O faults from operators and can leave the machine running with corrupted state.",
              recommendation:
                "Before calling SSV(Program, ..., MajorFaultRecord, ...), capture fault Type/Code via GSV and latch an HMI alarm bit (OTL) requiring operator/engineer acknowledgment.",
              routineName: routine.name,
              programName: routine.program,
              lineNumber: lineObj.lineNumber,
              rungNumber: lineObj.rungNumber,
              symbol: "MajorFaultRecord",
              codeSnippet: codeOnly,
              suggestedFixCode: `GSV(Program,THIS,MajorFaultRecord,FaultInfo)OTL(HMI_MajorFault_Alarm_Latch)SSV(Program,THIS,MajorFaultRecord,ClearFaultBuf);`,
              standardRef: "Rockwell Logix 5000 Major Fault Handling Best Practices",
              estimatedFixMinutes: 25,
              status: "open",
            });
          }
        }
      }

      // 10. PLC-MNT-005: Magic Numeric Literals in Comparisons / Setpoints / Scaling
      if (
        !/^\s*\d+(?:\.\.\d+)?\s*:/.test(codeOnly) &&
        !/^\s*FOR\b/i.test(codeOnly) &&
        !/\bCONSTANT\b/i.test(codeOnly)
      ) {
        const sanitizedForMagic = codeOnly
          .replace(/^Rung\s+\d+:\s*/i, "")
          .replace(/'[^']*'/g, "''")
          .replace(/"[^"]*"/g, '""')
          .replace(/\b(?:TON|TOF|RTO|TONR|CTU|CTD)\s*\([^)]*\)/gi, "")
          .replace(/\bT#[A-Za-z0-9_.]+/gi, "");

        let foundMagicLiteral: string | null = null;

        // 10a. ST/SCL comparisons: var > 82.5, var < (sp - 5.0)
        for (const cm of sanitizedForMagic.matchAll(
          /(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*(?:>=|<=|>|<)\s*(?:\([^)]*?)?(-?\d+(?:\.\d+)?)\b/g
        )) {
          const lhs = cm[1];
          const lit = cm[2];
          if (!STATE_VAR_RE.test(lhs) && !TRIVIAL_MAGIC_NUMBERS.has(lit)) {
            foundMagicLiteral = lit;
            break;
          }
        }
        if (!foundMagicLiteral) {
          for (const cm of sanitizedForMagic.matchAll(
            /\b(-?\d+(?:\.\d+)?)\s*(?:>=|<=|>|<)\s*(?:#)?([A-Za-z_][A-Za-z0-9_.]*)/g
          )) {
            const lit = cm[1];
            const rhs = cm[2];
            if (!STATE_VAR_RE.test(rhs) && !TRIVIAL_MAGIC_NUMBERS.has(lit)) {
              foundMagicLiteral = lit;
              break;
            }
          }
        }

        // 10b. Ladder comparisons: GRT/LES/GEQ/LEQ/LIM
        if (!foundMagicLiteral) {
          for (const lm of sanitizedForMagic.matchAll(
            /\b(?:GRT|LES|GEQ|LEQ|LIM)\s*\(([^)]+)\)/gi
          )) {
            const parts = lm[1].split(",").map((p) => p.trim());
            const hasStateVar = parts.some(
              (p) => /^[A-Za-z_#]/.test(p) && STATE_VAR_RE.test(p)
            );
            if (hasStateVar) continue;
            const magicArg = parts.find(
              (p) => /^-?\d+(?:\.\d+)?$/.test(p) && !TRIVIAL_MAGIC_NUMBERS.has(p)
            );
            if (magicArg) {
              foundMagicLiteral = magicArg;
              break;
            }
          }
        }

        // 10c. Hardcoded setpoint / process command assignments (ST := or Ladder MOV)
        if (!foundMagicLiteral) {
          const spAssign = sanitizedForMagic.match(
            /(?:^|\b(?:THEN|ELSE)\s+)(?:#)?([A-Za-z_][A-Za-z0-9_.]*)\s*:=\s*(-?\d+(?:\.\d+)?)\s*;?/i
          );
          if (
            spAssign &&
            SETPOINT_VAR_RE.test(spAssign[1]) &&
            !STATE_VAR_RE.test(spAssign[1]) &&
            !TRIVIAL_MAGIC_NUMBERS.has(spAssign[2])
          ) {
            foundMagicLiteral = spAssign[2];
          }
        }
        if (!foundMagicLiteral) {
          const movMatch = sanitizedForMagic.match(
            /\bMOV\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\)/i
          );
          if (
            movMatch &&
            SETPOINT_VAR_RE.test(movMatch[2]) &&
            !STATE_VAR_RE.test(movMatch[2]) &&
            !TRIVIAL_MAGIC_NUMBERS.has(movMatch[1])
          ) {
            foundMagicLiteral = movMatch[1];
          }
        }

        // 10d. Analog ADC / linearization scaling constants in math or SCP/SCALE
        if (!foundMagicLiteral) {
          for (const am of sanitizedForMagic.matchAll(
            /(?:[*\/+-]|\b(?:MUL|DIV|ADD|SUB|SCP|SCALE)\s*\([^)]*)\s*(\d+(?:\.\d+)?)\b/gi
          )) {
            const lit = am[1];
            const intPart = lit.split(".")[0];
            if (
              ADC_SCALING_LITERALS.has(intPart) ||
              (lit.includes(".") && !TRIVIAL_MAGIC_NUMBERS.has(lit))
            ) {
              foundMagicLiteral = lit;
              break;
            }
          }
        }

        if (foundMagicLiteral) {
          magicLiteralHits.push({
            lineNumber: lineObj.lineNumber,
            literal: foundMagicLiteral,
            snippet: codeOnly,
          });
        }
      }
    }

    if (magicLiteralHits.length > 0) {
      const uniqueLits = [...new Set(magicLiteralHits.map((h) => h.literal))];
      findings.push({
        id: nextId(),
        ruleId: "PLC-MNT-005",
        source: "static",
        severity: "medium",
        category: "maintainability",
        title: `Magic Numeric Literals in "${routine.name}" (${magicLiteralHits.length} line${magicLiteralHits.length > 1 ? "s" : ""}: ${uniqueLits.slice(0, 4).join(", ")})`,
        description: `Routine "${routine.name}" embeds hardcoded numeric literals (${uniqueLits.slice(0, 5).join(", ")}) directly in comparisons, setpoints, or analog scaling at lines ${magicLiteralHits
          .slice(0, 4)
          .map((h) => h.lineNumber)
          .join(", ")}.`,
        impact:
          "Embedded magic numbers hide engineering units and scaling intent, force online PLC edits during plant commissioning, and cause silent drift when duplicated across routines.",
        recommendation:
          "Replace numeric literals with named CONSTANT declarations or retentive HMI/recipe parameter tags (including engineering units in the tag name and comment).",
        routineName: routine.name,
        programName: routine.program,
        lineNumber: magicLiteralHits[0].lineNumber,
        symbol: uniqueLits[0],
        codeSnippet: magicLiteralHits[0].snippet,
        suggestedFixCode: `// Use named constants or HMI-tunable recipe parameters:\nVAR CONSTANT\n    c_rMaxSetpoint_Eng : REAL := ${uniqueLits[0]};\nEND_VAR`,
        standardRef: "ISA-88 / IEC 61131-3 Named Parameterization",
        estimatedFixMinutes: 20,
        status: "open",
      });
    }

    if (siemensStyleHits.length > 0) {
      const uniqueTokens = [...new Set(siemensStyleHits.map((h) => h.token))];
      const hasMarkers = siemensStyleHits.some((h) => h.kind === "m-marker");
      const hasPeriph = siemensStyleHits.some((h) => h.kind === "peripheral");
      const kindLabel =
        hasMarkers && hasPeriph
          ? "Global M-Markers & Immediate Peripheral I/O"
          : hasMarkers
            ? "Legacy Global M-Markers"
            : "Immediate Peripheral I/O";
      findings.push({
        id: nextId(),
        ruleId: "PLC-SIE-001",
        source: "static",
        severity: "medium",
        category: "standards",
        title: `Siemens TIA Portal Styleguide Violation: ${kindLabel} in ${routine.name}`,
        description: `Reusable Siemens ${routine.blockType} "${routine.name}" directly accesses ${uniqueTokens.slice(0, 6).join(", ")} (lines ${[...new Set(siemensStyleHits.map((h) => h.lineNumber))].slice(0, 5).join(", ")}), breaking multi-instance encapsulation.`,
        impact:
          "Global bit memory (%M/%MW/%MD) and direct peripheral I/O (:P, %IW, %QW) inside FBs/FCs cause hidden cross-instance collisions when instantiating multiple skids/zones and violate Siemens S7-1200/S7-1500 Programming Styleguide.",
        recommendation:
          "Replace global %M markers with FB static/temp variables or Data Block tags, and pass process image inputs/outputs through formal VAR_INPUT / VAR_OUTPUT block parameters.",
        routineName: routine.name,
        programName: routine.program,
        lineNumber: siemensStyleHits[0].lineNumber,
        symbol: uniqueTokens[0],
        codeSnippet: siemensStyleHits[0].snippet,
        suggestedFixCode: `// Pass external signals through FB interface instead of global %M or :P:\nVAR_INPUT\n    i_bClockPulse : Bool;\n    i_nRawAnalog  : Int;\nEND_VAR`,
        standardRef: "Siemens Programming Styleguide for S7-1200/S7-1500 (Entry ID 81318674)",
        estimatedFixMinutes: 25,
        status: "open",
      });
    }

    if (project.platform === "rockwell" && jmpCalls.length > 0) {
      for (const jmp of jmpCalls) {
        const lbl = lblPositions.get(jmp.label.toLowerCase());
        if (lbl && jmp.lineNumber >= lbl.lineNumber) {
          findings.push({
            id: nextId(),
            ruleId: "PLC-RWK-001",
            source: "static",
            severity: "high",
            category: "scan-runtime",
            title: `Rockwell Backward JMP/LBL Loop ("${jmp.label}") Risks Scan Watchdog Fault`,
            description: `Routine "${routine.name}" jumps backward from JMP(${jmp.label}) at line ${jmp.lineNumber} to LBL(${lbl.label}) at line ${lbl.lineNumber}, creating an unbounded intra-scan ladder loop.`,
            impact:
              "If the loop exit condition stalls or encounters unexpected field data, the backward JMP/LBL loop will spin until the Logix Task Watchdog expires (Major Fault Type 06 Code 01), halting the entire controller.",
            recommendation:
              "Eliminate backward JMP/LBL loops in favor of a bounded FAL/FSC/FOR instruction with explicit iteration limits or a non-blocking multi-scan state machine.",
            routineName: routine.name,
            programName: routine.program,
            lineNumber: jmp.lineNumber,
            rungNumber: jmp.rungNumber,
            symbol: jmp.label,
            codeSnippet: jmp.snippet,
            suggestedFixCode: `// Replace backward JMP/LBL with bounded state step or FOR/FSC:\nLES(Loop_Idx,Max_Items)ADD(Loop_Idx,1,Loop_Idx);`,
            standardRef: "Rockwell Logix 5000 Scan Determinism & Watchdog Protection",
            estimatedFixMinutes: 35,
            status: "open",
          });
        }
      }
    }

    if (directIoLines.length > 0) {
      findings.push({
        id: nextId(),
        ruleId: "PLC-STD-001",
        source: "static",
        severity: "medium",
        category: "standards",
        title: `Direct Physical I/O Referenced Inside Logic (${directIoLines.length} lines)`,
        description: `Routine "${routine.name}" directly accesses hardware I/O addresses (e.g., lines ${directIoLines.slice(0, 4).join(", ")}) instead of buffered internal mapping tags.`,
        impact:
          "Coupling raw I/O channels into machine logic prevents offline simulation/dry-run FAT testing, exposes logic to asynchronous I/O scan races (ControlLogix), and complicates field card rewiring.",
        recommendation:
          "Isolate all physical inputs and outputs in dedicated I/O mapping routines (e.g., R00_InputMap / R99_OutputMap) and reference buffered device tags in machine sequences.",
        routineName: routine.name,
        programName: routine.program,
        lineNumber: directIoLines[0],
        codeSnippet: routine.lines[directIoLines[0] - 1]?.text.trim(),
        standardRef: "Rockwell Buffered I/O / Siemens FB Encapsulation",
        estimatedFixMinutes: 45,
        status: "open",
      });
    }
  }

  // Post-pass 1: Duplicate Destructive Outputs (Double Coils / Multi-write)
  for (const [symbol, occs] of writesBySymbol.entries()) {
    const uniqueLines = new Set(occs.map((o) => `${o.routineName}:${o.lineNumber}`));
    if (uniqueLines.size >= 2) {
      const first = occs[0];
      const second = occs[occs.length - 1];
      // For ST/SCL ASSIGN, require writes in different blocks/routines or >= 3 writes (or explicit bypass override)
      const isLadderDoubleCoil = occs.filter((o) => o.kind === "OTE").length >= 2;
      const isCrossRoutine = new Set(occs.map((o) => o.routineName)).size > 1;
      const hasOverrideOrMultipleWrites =
        isLadderDoubleCoil ||
        isCrossRoutine ||
        occs.length >= 3 ||
        Boolean(second.overrideContext) ||
        /bypass|override|debug/i.test(second.snippet);

      if (hasOverrideOrMultipleWrites) {
        findings.push({
          id: nextId(),
          ruleId: "PLC-LOG-001",
          source: "static",
          severity: "critical",
          category: "logic-safety",
          title: `Duplicate Destructive Output Write on "${symbol}"`,
          description: `Output/coil "${symbol}" is destructively written in ${occs.length} places (e.g., ${first.routineName} line ${first.lineNumber} and ${second.routineName} line ${second.lineNumber}).`,
          impact:
            "Last-rung-wins execution means the second write silently overwrites the first on every PLC scan—defeating interlocks, causing unpredictable actuator chatter, and turning field troubleshooting into a nightmare.",
          recommendation: `Consolidate all drive conditions for "${symbol}" into a single output rung/assignment using intermediate command bits (e.g., Auto_Cmd, Manual_Jog_Cmd) gated by mode and safety interlocks.`,
          routineName: second.routineName,
          programName: second.programName,
          lineNumber: second.lineNumber,
          rungNumber: second.rungNumber,
          symbol,
          codeSnippet: `${first.snippet}\n  ...\n${second.snippet}`,
          suggestedFixCode: `// Single consolidated output coil:\nXIC(Sys_EStop_OK)[XIC(Auto_Run_Cmd),XIC(Manual_Jog_Cmd)]OTE(${symbol});`,
          standardRef: "IEC 61131-3 Single-Point Output Control",
          estimatedFixMinutes: 30,
          status: "open",
        });
      }
    }
  }

  // Post-pass 2: Unmatched OTL without OTU
  for (const [symbol, occ] of otlSymbols.entries()) {
    if (!otuSymbols.has(symbol)) {
      findings.push({
        id: nextId(),
        ruleId: "PLC-LOG-002",
        source: "static",
        severity: "high",
        category: "logic-safety",
        title: `Latched Bit "${symbol}" Has No Matching Unlatch (OTU)`,
        description: `Tag "${symbol}" is latched via OTL() in "${occ.routineName}" (line ${occ.lineNumber}), but no corresponding OTU() reset exists anywhere in the project.`,
        impact:
          "Once triggered, the alarm or state latch remains permanently stuck ON even across power cycles until an engineer connects a laptop to manually clear it.",
        recommendation: `Add an explicit operator Fault Reset / Alarm Acknowledge rung calling OTU(${symbol}) once the underlying fault condition has cleared.`,
        routineName: occ.routineName,
        programName: occ.programName,
        lineNumber: occ.lineNumber,
        rungNumber: occ.rungNumber,
        symbol,
        codeSnippet: occ.snippet,
        suggestedFixCode: `XIC(HMI_FaultReset_PB)XIO(FaultCondition_Active)OTU(${symbol});`,
        standardRef: "Rockwell Fault Recovery Standard",
        estimatedFixMinutes: 15,
        status: "open",
      });
    }
  }

  // Post-pass 2b: Duplicate / Reused Timer or Counter Instance (PLC-LOG-005)
  for (const [, calls] of timerCounterCalls.entries()) {
    if (calls.length >= 2) {
      const first = calls[0];
      const second = calls[calls.length - 1];
      const locations = calls
        .slice(0, 4)
        .map((c) => `${c.routineName}:L${c.lineNumber}`)
        .join(", ");
      findings.push({
        id: nextId(),
        ruleId: "PLC-LOG-005",
        source: "static",
        severity: "high",
        category: "logic-safety",
        title: `Duplicate ${first.kind} Instance "${first.instance}" Invoked ${calls.length} Times`,
        description: `Timer/counter instance "${first.instance}" (${first.kind}) is invoked in multiple rungs/calls (${locations}).`,
        impact:
          "Reusing one timer or counter backing instance across multiple rungs corrupts accumulated time/count (.ACC/.ET/.CV), breaks rising-edge detection, and causes erratic intermittent faults during production.",
        recommendation: `Allocate a unique ${first.kind} instance tag for each independent timing/counting function, or consolidate enable logic into one boolean feeding a single ${first.kind} call per scan.`,
        routineName: second.routineName,
        programName: second.programName,
        lineNumber: second.lineNumber,
        rungNumber: second.rungNumber,
        symbol: first.instance,
        codeSnippet: `${first.snippet}\n  ...\n${second.snippet}`,
        suggestedFixCode: `// Invoke each timer/counter instance exactly once per scan:\nbEnable_${first.instance} := bConditionA OR bConditionB;\n${first.instance}(IN := bEnable_${first.instance}, PT := tPresetParam);`,
        standardRef: "IEC 61131-3 Single-Instance FB Rule",
        estimatedFixMinutes: 25,
        status: "open",
      });
    }
  }

  // Post-pass 3: Hardcoded Credentials / Sensitive OT Network Secrets
  const secretRegex =
    /(?:password|passwd|admin_?pass|secret|api_?key|service_?token)(?:\s+default)?\s*(?::=|=|:)\s*['"]?([^\s'"]{4,})|(?:192\.168\.|10\.\d+\.|172\.(?:1[6-9]|2\d|3[01])\.)\d+\.\d+(?::\d+)?.*(?:pass|admin|secret)/i;

  for (const tag of project.tags) {
    const combined = `${tag.name} := ${tag.initialValue || ""} // ${tag.description}`;
    if (secretRegex.test(combined)) {
      findings.push({
        id: nextId(),
        ruleId: "PLC-SEC-001",
        source: "static",
        severity: "critical",
        category: "ot-security",
        title: `Hardcoded Credential / OT Secret in Tag "${tag.name}"`,
        description: `Tag "${tag.name}" (${tag.scope}) embeds plaintext password/token/network credential metadata inside controller tags or comments.`,
        impact:
          "Anyone with read-only PLC upload access or a copy of the project backup gains administrative credentials to the PLC, HMI, or plant OT network.",
        recommendation:
          "Remove plaintext passwords, tokens, and default credentials from tag initial values and comments immediately. Use controller/HMI role-based authentication (RBAC) per IEC 62443.",
        routineName: tag.scope,
        symbol: tag.name,
        codeSnippet: `${tag.name} (${tag.dataType}): ${tag.initialValue || tag.description}`,
        standardRef: "IEC 62443-4-2 OT Security Hygiene",
        estimatedFixMinutes: 20,
        status: "open",
      });
    }
  }

  // Post-pass 4: Missing First-Scan Initialization
  if (!hasFirstScanCheck && project.routines.length > 0) {
    findings.push({
      id: nextId(),
      ruleId: "PLC-COM-002",
      source: "static",
      severity: "medium",
      category: "commissioning",
      title: "No First-Scan Initialization Routine or Power-Up Reset Detected",
      description:
        "Project logic does not reference a first-scan bit (S:FS, FirstScan) or startup block (OB100) to initialize sequence steps, latches, and mode states after power cycle.",
      impact:
        "Following an unexpected power outage or CPU download, retentive step numbers or stale command bits can cause unintended motion immediately upon switching back to RUN.",
      recommendation:
        "Add a dedicated First-Scan initialization rung/block to force AutoMode OFF, reset transient sequence latches, and verify safe startup defaults.",
      routineName: project.routines[0].name,
      lineNumber: 1,
      standardRef: "ISA-88 / Safe Restart Architecture",
      estimatedFixMinutes: 30,
      status: "open",
    });
  }

  // Post-pass 5: Tag Documentation Coverage
  if (project.metrics.totalTags >= 4) {
    const undocPct = Math.round(
      (project.metrics.undocumentedTagsCount / project.metrics.totalTags) * 100
    );
    if (undocPct > 30) {
      findings.push({
        id: nextId(),
        ruleId: "PLC-MNT-002",
        source: "static",
        severity: "medium",
        category: "maintainability",
        title: `Low Tag Description Coverage (${100 - undocPct}% Documented)`,
        description: `${project.metrics.undocumentedTagsCount} of ${project.metrics.totalTags} declared tags are missing descriptions.`,
        impact:
          "Missing tag comments force plant controls engineers to reverse-engineer electrical drawings and HMI bindings during live line stops.",
        recommendation:
          "Populate engineering descriptions (including device ID, electrical schematic page, and engineering units) for all controller, I/O, and HMI-facing tags before handover.",
        routineName: "Controller Tags",
        standardRef: "Customer Handover Documentation Standard",
        estimatedFixMinutes: Math.min(90, project.metrics.undocumentedTagsCount * 3),
        status: "open",
      });
    }
  }

  // Post-pass 6: Unused / Dead Tags
  const unusedTags = project.tags.filter((t) => t.usageCount === 0);
  if (unusedTags.length > 0) {
    findings.push({
      id: nextId(),
      ruleId: "PLC-STD-002",
      source: "static",
      severity: "low",
      category: "standards",
      title: `${unusedTags.length} Unused / Orphaned Tag${unusedTags.length > 1 ? "s" : ""} Found`,
      description: `Declared tag(s) never referenced in program logic: ${unusedTags
        .slice(0, 8)
        .map((t) => t.name)
        .join(", ")}${unusedTags.length > 8 ? ` (+${unusedTags.length - 8} more)` : ""}.`,
      impact:
        "Orphaned tags from legacy revisions clutter tag browsers, waste controller memory, and mislead technicians searching for active logic.",
      recommendation:
        "Verify whether these tags are referenced externally by HMI/SCADA; delete unused internal tags prior to final project archive.",
      routineName: unusedTags[0].scope,
      symbol: unusedTags[0].name,
      standardRef: "Clean Code / Tag Hygiene",
      estimatedFixMinutes: 15,
      status: "open",
    });
  }

  // Post-pass 6b: Cryptic Short Tag Names (<3 chars) & Analog REAL Tags Missing Engineering Units (PLC-STD-004)
  const crypticShortTags = project.tags.filter((t) => t.name.length < 3);
  const unitlessRealTags = project.tags.filter((t) => {
    if (!/^(?:L?REAL|FLOAT)$/i.test(t.dataType.trim())) return false;
    if (ENG_UNIT_NAME_RE.test(t.name)) return false;
    if (t.description && ENG_UNIT_DESC_RE.test(t.description)) return false;
    return true;
  });

  if (crypticShortTags.length > 0 || unitlessRealTags.length > 0) {
    const parts: string[] = [];
    if (crypticShortTags.length > 0) {
      parts.push(
        `${crypticShortTags.length} cryptic short tag${crypticShortTags.length > 1 ? "s" : ""} (<3 chars): ${crypticShortTags
          .slice(0, 6)
          .map((t) => t.name)
          .join(", ")}`
      );
    }
    if (unitlessRealTags.length > 0) {
      parts.push(
        `${unitlessRealTags.length} analog REAL tag${unitlessRealTags.length > 1 ? "s" : ""} missing engineering unit suffix/description: ${unitlessRealTags
          .slice(0, 6)
          .map((t) => t.name)
          .join(", ")}`
      );
    }
    const primaryTag = crypticShortTags[0] || unitlessRealTags[0];
    findings.push({
      id: nextId(),
      ruleId: "PLC-STD-004",
      source: "static",
      severity: "low",
      category: "standards",
      title: `Tag Naming & Engineering Unit Hygiene Issues (${crypticShortTags.length + unitlessRealTags.length} tags)`,
      description: `Detected ${parts.join("; ")}.`,
      impact:
        "Cryptic 1–2 character tags obscure machine intent during breakdowns, and analog REAL values without explicit engineering units (PSI vs bar, °C vs °F, Hz vs %) lead to costly scaling/setpoint errors during FAT/SAT.",
      recommendation:
        "Use descriptive PascalCase/snake_case tag names (>=3 chars) and append explicit engineering unit suffixes (e.g., _PSI, _DegC, _Hz, _LPM, _Pct) plus tag descriptions on all analog REAL signals.",
      routineName: primaryTag.scope,
      symbol: primaryTag.name,
      standardRef: "ISA-88 / Siemens & Rockwell Tag Naming Standard",
      estimatedFixMinutes: 20,
      status: "open",
    });
  }

  // Post-pass 7: Uncalled Routines (Rockwell)
  if (project.platform === "rockwell" && project.routines.length > 1) {
    const routineCountByProgram = new Map<string, number>();
    for (const r of project.routines) {
      routineCountByProgram.set(
        r.program,
        (routineCountByProgram.get(r.program) || 0) + 1
      );
    }
    for (const r of project.routines) {
      const isAoiRoutine = /\bAOI\b/i.test(r.blockType);
      const isProgramEntry =
        /^main|mainroutine|safetymain/i.test(r.name) ||
        (routineCountByProgram.get(r.program) || 0) <= 1;
      if (
        !isAoiRoutine &&
        !isProgramEntry &&
        calledRoutines.size > 0 &&
        !calledRoutines.has(r.name)
      ) {
        findings.push({
          id: nextId(),
          ruleId: "PLC-STD-003",
          source: "static",
          severity: "medium",
          category: "standards",
          title: `Unreferenced Routine "${r.name}" Never Called via JSR`,
          description: `Routine "${r.name}" in program "${r.program}" is not invoked by any JSR instruction in the inspected code.`,
          impact:
            "Dead routines create confusion during audits and troubleshooting, or indicate an accidentally disconnected subroutine.",
          recommendation:
            "Confirm whether this routine should be invoked from MainRoutine or removed from the deliverable.",
          routineName: r.name,
          programName: r.program,
          lineNumber: 1,
          standardRef: "Rockwell Program Structure",
          estimatedFixMinutes: 15,
          status: "open",
        });
      }
    }
  }

  // Post-pass 8: Continuous Task Architecture Warning
  for (const task of project.tasks) {
    if (task.type === "CONTINUOUS") {
      findings.push({
        id: nextId(),
        ruleId: "PLC-SCN-002",
        source: "static",
        severity: "low",
        category: "scan-runtime",
        title: `Continuous Task "${task.name}" Used Instead of Periodic Task`,
        description: `Task "${task.name}" runs as CONTINUOUS (Watchdog: ${task.watchdogMs ?? "default"} ms). Modern Logix architectures favor Periodic Tasks for deterministic scan intervals and predictable communications bandwidth.`,
        impact:
          "Continuous tasks consume 100% of available CPU time slice, increasing scan jitter for timers/PIDs and starving HMI/EtherNet/IP communications under load.",
        recommendation:
          "Consider converting to a Periodic Task (e.g., 10–25 ms) with appropriate priority tiers for motion, process, and diagnostic programs.",
        routineName: task.programs[0] || "Controller Tasks",
        standardRef: "Rockwell Logix 5000 Task Design Guide",
        estimatedFixMinutes: 30,
        status: "open",
      });
    }
  }

  // Sort findings by severity
  const sevOrder: Record<FindingSeverity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  findings.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

  const { healthScore, grade, categoryScores } = computeAuditScores(findings);

  return {
    findings,
    healthScore,
    grade,
    categoryScores,
  };
}

export function computeAuditScores(findings: AuditFinding[]): {
  healthScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  categoryScores: Record<FindingCategory, number>;
} {
  const active = findings.filter((f) => f.status !== "dismissed" && f.status !== "fixed");
  const categories: FindingCategory[] = [
    "logic-safety",
    "scan-runtime",
    "maintainability",
    "standards",
    "commissioning",
    "ot-security",
  ];

  const categoryScores = {} as Record<FindingCategory, number>;
  let totalPenalty = 0;

  for (const cat of categories) {
    const catFindings = active.filter((f) => f.category === cat);
    const catPenalty = catFindings.reduce(
      (sum, f) => sum + SEVERITY_WEIGHT[f.severity] * 1.4,
      0
    );
    categoryScores[cat] = Math.max(12, Math.round(100 - Math.min(88, catPenalty)));
  }

  for (const f of active) {
    totalPenalty += SEVERITY_WEIGHT[f.severity];
  }

  const healthScore = Math.max(8, Math.round(100 - Math.min(92, totalPenalty)));
  const grade: "A" | "B" | "C" | "D" | "F" =
    healthScore >= 90
      ? "A"
      : healthScore >= 80
        ? "B"
        : healthScore >= 65
          ? "C"
          : healthScore >= 50
            ? "D"
            : "F";

  return { healthScore, grade, categoryScores };
}
