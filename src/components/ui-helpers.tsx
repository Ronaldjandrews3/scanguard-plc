"use client";

import type {
  AiAuditResult,
  FindingCategory,
  FindingSeverity,
  FindingStatus,
} from "@/lib/plc/types";

export const CATEGORY_META: Record<
  FindingCategory,
  { label: string; shortLabel: string; color: string }
> = {
  "logic-safety": {
    label: "Logic & Safety Interlocks",
    shortLabel: "Logic & Safety",
    color: "text-[#990000]",
  },
  "scan-runtime": {
    label: "Scan Time & Runtime",
    shortLabel: "Scan & Runtime",
    color: "text-[#b34700]",
  },
  commissioning: {
    label: "Commissioning & FAT",
    shortLabel: "Commissioning",
    color: "text-[#805500]",
  },
  maintainability: {
    label: "Maintainability & Docs",
    shortLabel: "Maintainability",
    color: "text-[#000080]",
  },
  standards: {
    label: "Standards & Tag Hygiene",
    shortLabel: "Standards",
    color: "text-[#4b0082]",
  },
  "ot-security": {
    label: "OT Security & Secrets",
    shortLabel: "OT Security",
    color: "text-[#800080]",
  },
};

export function SeverityBadge({
  severity,
  light = false,
}: {
  severity: FindingSeverity;
  light?: boolean;
}) {
  const styles: Record<FindingSeverity, { box: string; led: string }> = light
    ? {
        critical: {
          box: "bg-[#ffe5e5] text-[#800000] border-[#aa0000]",
          led: "bg-[#cc0000] border-[#660000]",
        },
        high: {
          box: "bg-[#fff0dc] text-[#803300] border-[#b34700]",
          led: "bg-[#e65c00] border-[#803300]",
        },
        medium: {
          box: "bg-[#ffffcc] text-[#664400] border-[#997700]",
          led: "bg-[#cc9900] border-[#664400]",
        },
        low: {
          box: "bg-[#e0ebff] text-[#000080] border-[#000080]",
          led: "bg-[#0044cc] border-[#000066]",
        },
        info: {
          box: "bg-[#efefef] text-[#222222] border-[#666666]",
          led: "bg-[#666666] border-[#333333]",
        },
      }
    : {
        critical: {
          box: "bg-[#ffd8d8] text-[#800000] border-[#800000] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#dd0000] border-[#660000]",
        },
        high: {
          box: "bg-[#ffe8cc] text-[#803300] border-[#994000] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#e65c00] border-[#662900]",
        },
        medium: {
          box: "bg-[#ffffc2] text-[#5c4000] border-[#806000] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#cc9900] border-[#664d00]",
        },
        low: {
          box: "bg-[#d8e6ff] text-[#000080] border-[#000080] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#0044cc] border-[#000066]",
        },
        info: {
          box: "bg-[#e4e4e4] text-[#222222] border-[#666666] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#666666] border-[#333333]",
        },
      };

  const config = styles[severity];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-none border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider leading-none ${config.box}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-none border ${config.led}`} />
      {severity}
    </span>
  );
}

export function StatusBadge({
  status,
  light = false,
}: {
  status: FindingStatus;
  light?: boolean;
}) {
  const map: Record<FindingStatus, { box: string; led: string }> = light
    ? {
        open: {
          box: "bg-[#f2f2f2] text-[#222222] border-[#666666]",
          led: "bg-[#666666] border-[#333333]",
        },
        confirmed: {
          box: "bg-[#ffffcc] text-[#664400] border-[#996600]",
          led: "bg-[#cc8800] border-[#664400]",
        },
        fixed: {
          box: "bg-[#d8f5d8] text-[#005500] border-[#008000]",
          led: "bg-[#009900] border-[#004d00]",
        },
        dismissed: {
          box: "bg-[#e8e8e8] text-[#666666] border-[#808080] line-through",
          led: "bg-[#808080] border-[#404040]",
        },
      }
    : {
        open: {
          box: "bg-[#dfdfdf] text-[#000000] border-[#666666] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#666666] border-[#333333]",
        },
        confirmed: {
          box: "bg-[#ffffc2] text-[#5c3d00] border-[#805500] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#cc8800] border-[#664400]",
        },
        fixed: {
          box: "bg-[#d4f4d4] text-[#004d00] border-[#006600] shadow-[inset_1px_1px_0_#ffffff]",
          led: "bg-[#009900] border-[#004d00]",
        },
        dismissed: {
          box: "bg-[#d4d4d4] text-[#666666] border-[#808080] line-through",
          led: "bg-[#808080] border-[#404040]",
        },
      };

  const config = map[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-none border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider leading-none ${config.box}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-none border ${config.led}`} />
      {status}
    </span>
  );
}

export function VerdictBadge({
  verdict,
  light = false,
}: {
  verdict: AiAuditResult["integratorReadinessVerdict"];
  light?: boolean;
}) {
  const labels: Record<AiAuditResult["integratorReadinessVerdict"], string> = {
    READY_FOR_FAT: "Ready for FAT",
    NEEDS_MINOR_REWORK: "Minor Rework Before FAT",
    HOLD_FOR_REMEDIATION: "Hold — Remediate First",
    CRITICAL_DO_NOT_COMMISSION: "Critical — Do Not Commission",
  };

  const styles: Record<
    AiAuditResult["integratorReadinessVerdict"],
    { box: string; led: string }
  > = {
    READY_FOR_FAT: {
      box: light
        ? "bg-[#d8f5d8] text-[#004d00] border-[#008000]"
        : "bg-[#d4f4d4] text-[#004d00] border-[#006600] shadow-[inset_1px_1px_0_#ffffff]",
      led: "bg-[#00a000] border-[#004d00]",
    },
    NEEDS_MINOR_REWORK: {
      box: light
        ? "bg-[#dde8ff] text-[#000080] border-[#000080]"
        : "bg-[#d8e6ff] text-[#000080] border-[#000080] shadow-[inset_1px_1px_0_#ffffff]",
      led: "bg-[#1084d0] border-[#000066]",
    },
    HOLD_FOR_REMEDIATION: {
      box: light
        ? "bg-[#fff3c4] text-[#663d00] border-[#996600]"
        : "bg-[#ffefba] text-[#663d00] border-[#805000] shadow-[inset_1px_1px_0_#ffffff]",
      led: "bg-[#cc7a00] border-[#663d00]",
    },
    CRITICAL_DO_NOT_COMMISSION: {
      box: light
        ? "bg-[#ffd8d8] text-[#800000] border-[#aa0000]"
        : "bg-[#ffd4d4] text-[#800000] border-[#800000] shadow-[inset_1px_1px_0_#ffffff]",
      led: "bg-[#dd0000] border-[#660000]",
    },
  };

  const config = styles[verdict];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-none border px-2 py-1 font-sans text-[11px] font-bold uppercase tracking-tight leading-none ${config.box}`}
    >
      <span className={`h-2.5 w-2.5 shrink-0 rounded-none border ${config.led}`} />
      {labels[verdict]}
    </span>
  );
}

export function ScoreRing({
  score,
  grade,
  size = 76,
  light = false,
}: {
  score: number;
  grade: string;
  size?: number;
  light?: boolean;
}) {
  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const totalSegments = 10;
  const filledSegments = Math.round((clampedScore / 100) * totalSegments);

  const palette =
    clampedScore >= 85
      ? {
          barHex: "#008000",
          stampBg: "bg-[#008000] text-[#ffffff] border-[#004d00]",
          scoreText: "text-[#006600]",
        }
      : clampedScore >= 70
        ? {
            barHex: "#000080",
            stampBg: "bg-[#000080] text-[#ffffff] border-[#00004d]",
            scoreText: "text-[#000080]",
          }
        : clampedScore >= 50
          ? {
              barHex: "#cc6600",
              stampBg: "bg-[#cc6600] text-[#ffffff] border-[#804000]",
              scoreText: "text-[#994d00]",
            }
          : {
              barHex: "#cc0000",
              stampBg: "bg-[#cc0000] text-[#ffffff] border-[#660000]",
              scoreText: "text-[#aa0000]",
            };

  const scoreTextClass =
    size >= 92 ? "text-2xl" : size >= 72 ? "text-xl" : "text-base";
  const barHeightClass = size >= 92 ? "h-2.5" : size >= 72 ? "h-2" : "h-1.5";
  const gradeTextClass =
    size >= 92 ? "text-[10px]" : size >= 72 ? "text-[9px]" : "text-[8px]";

  return (
    <div
      className={`inline-flex shrink-0 flex-col justify-between rounded-none p-1.5 text-center ${
        light
          ? "border-2 border-[#404040] bg-[#ffffff]"
          : "win98-sunken bg-[#ffffff]"
      }`}
      style={{ width: size, height: size }}
      aria-label={`Health score ${clampedScore} out of 100, Grade ${grade}`}
    >
      {/* Numeric Digital Readout */}
      <div className="flex flex-1 items-center justify-center">
        <span
          className={`font-mono font-bold leading-none tabular-nums tracking-tight ${scoreTextClass} ${palette.scoreText}`}
        >
          {clampedScore}
        </span>
      </div>

      {/* Classic 10-Segment Industrial Bar Graph */}
      <div
        className={`my-1 grid grid-cols-10 gap-[1px] border border-[#808080] bg-[#dfdfdf] p-[1px] ${barHeightClass}`}
        aria-hidden="true"
      >
        {Array.from({ length: totalSegments }).map((_, idx) => (
          <span
            key={idx}
            className="block h-full w-full"
            style={{
              backgroundColor: idx < filledSegments ? palette.barHex : "#c0c0c0",
            }}
          />
        ))}
      </div>

      {/* Classic GRADE Stamp */}
      <div
        className={`w-full border px-0.5 py-[1px] font-mono font-bold uppercase leading-tight tracking-wider ${gradeTextClass} ${palette.stampBg}`}
      >
        {size >= 64 ? `GRADE ${grade}` : grade}
      </div>
    </div>
  );
}
