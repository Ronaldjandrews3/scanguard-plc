"use client";

import { useId } from "react";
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
    color: "text-rose-400",
  },
  "scan-runtime": {
    label: "Scan Time & Runtime",
    shortLabel: "Scan & Runtime",
    color: "text-orange-400",
  },
  commissioning: {
    label: "Commissioning & FAT",
    shortLabel: "Commissioning",
    color: "text-amber-400",
  },
  maintainability: {
    label: "Maintainability & Docs",
    shortLabel: "Maintainability",
    color: "text-sky-400",
  },
  standards: {
    label: "Standards & Tag Hygiene",
    shortLabel: "Standards",
    color: "text-indigo-400",
  },
  "ot-security": {
    label: "OT Security & Secrets",
    shortLabel: "OT Security",
    color: "text-fuchsia-400",
  },
};

export function SeverityBadge({
  severity,
  light = false,
}: {
  severity: FindingSeverity;
  light?: boolean;
}) {
  const styles: Record<FindingSeverity, { pill: string; dot: string }> = light
    ? {
        critical: {
          pill: "bg-red-50 text-red-800 border-red-200/90",
          dot: "bg-red-600",
        },
        high: {
          pill: "bg-orange-50 text-orange-800 border-orange-200/90",
          dot: "bg-orange-500",
        },
        medium: {
          pill: "bg-amber-50 text-amber-900 border-amber-200/90",
          dot: "bg-amber-500",
        },
        low: {
          pill: "bg-sky-50 text-sky-800 border-sky-200/90",
          dot: "bg-sky-500",
        },
        info: {
          pill: "bg-slate-100 text-slate-700 border-slate-200/90",
          dot: "bg-slate-500",
        },
      }
    : {
        critical: {
          pill: "bg-red-500/12 text-red-200 border-red-500/35 shadow-[inset_0_1px_0_rgba(248,113,113,0.16)]",
          dot: "bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.9)]",
        },
        high: {
          pill: "bg-orange-500/12 text-orange-200 border-orange-500/35 shadow-[inset_0_1px_0_rgba(251,146,60,0.16)]",
          dot: "bg-orange-400 shadow-[0_0_7px_rgba(251,146,60,0.8)]",
        },
        medium: {
          pill: "bg-amber-500/12 text-amber-200 border-amber-500/35 shadow-[inset_0_1px_0_rgba(251,191,36,0.16)]",
          dot: "bg-amber-400 shadow-[0_0_7px_rgba(251,191,36,0.75)]",
        },
        low: {
          pill: "bg-sky-500/12 text-sky-200 border-sky-500/35 shadow-[inset_0_1px_0_rgba(56,189,248,0.16)]",
          dot: "bg-sky-400",
        },
        info: {
          pill: "bg-zinc-500/12 text-zinc-300 border-white/[0.12]",
          dot: "bg-zinc-400",
        },
      };

  const config = styles[severity];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${config.pill}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${config.dot}`} />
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
  const map: Record<FindingStatus, { pill: string; dot: string }> = light
    ? {
        open: {
          pill: "bg-slate-100 text-slate-700 border-slate-200",
          dot: "bg-slate-400",
        },
        confirmed: {
          pill: "bg-amber-50 text-amber-900 border-amber-200",
          dot: "bg-amber-500",
        },
        fixed: {
          pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
          dot: "bg-emerald-500",
        },
        dismissed: {
          pill: "bg-slate-100 text-slate-500 border-slate-200 line-through",
          dot: "bg-slate-400",
        },
      }
    : {
        open: {
          pill: "bg-white/[0.04] text-zinc-300 border-white/[0.1]",
          dot: "bg-zinc-400",
        },
        confirmed: {
          pill: "bg-amber-500/12 text-amber-200 border-amber-500/30 shadow-[inset_0_1px_0_rgba(251,191,36,0.14)]",
          dot: "bg-amber-400",
        },
        fixed: {
          pill: "bg-emerald-500/12 text-emerald-200 border-emerald-500/30 shadow-[inset_0_1px_0_rgba(52,211,153,0.14)]",
          dot: "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]",
        },
        dismissed: {
          pill: "bg-zinc-900/80 text-zinc-500 border-white/[0.06] line-through",
          dot: "bg-zinc-600",
        },
      };

  const config = map[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider ${config.pill}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${config.dot}`} />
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
    { pill: string; dot: string; ring: string }
  > = light
    ? {
        READY_FOR_FAT: {
          pill: "bg-emerald-50 text-emerald-900 border-emerald-300/90",
          dot: "bg-emerald-600",
          ring: "bg-emerald-400/35",
        },
        NEEDS_MINOR_REWORK: {
          pill: "bg-sky-50 text-sky-900 border-sky-300/90",
          dot: "bg-sky-600",
          ring: "bg-sky-400/35",
        },
        HOLD_FOR_REMEDIATION: {
          pill: "bg-amber-50 text-amber-950 border-amber-300/90",
          dot: "bg-amber-600",
          ring: "bg-amber-400/35",
        },
        CRITICAL_DO_NOT_COMMISSION: {
          pill: "bg-red-50 text-red-950 border-red-300/90",
          dot: "bg-red-600",
          ring: "bg-red-400/35",
        },
      }
    : {
        READY_FOR_FAT: {
          pill: "bg-emerald-500/12 text-emerald-200 border-emerald-500/35 shadow-[inset_0_1px_0_rgba(52,211,153,0.18)]",
          dot: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]",
          ring: "bg-emerald-400/25",
        },
        NEEDS_MINOR_REWORK: {
          pill: "bg-sky-500/12 text-sky-200 border-sky-500/35 shadow-[inset_0_1px_0_rgba(56,189,248,0.18)]",
          dot: "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]",
          ring: "bg-sky-400/25",
        },
        HOLD_FOR_REMEDIATION: {
          pill: "bg-amber-500/12 text-amber-200 border-amber-500/35 shadow-[inset_0_1px_0_rgba(251,191,36,0.18)]",
          dot: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]",
          ring: "bg-amber-400/25",
        },
        CRITICAL_DO_NOT_COMMISSION: {
          pill: "bg-red-500/14 text-red-200 border-red-500/40 shadow-[inset_0_1px_0_rgba(248,113,113,0.2)]",
          dot: "bg-red-400 shadow-[0_0_9px_rgba(248,113,113,0.95)]",
          ring: "bg-red-400/30",
        },
      };

  const config = styles[verdict];

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold tracking-tight ${config.pill}`}
    >
      <span className="relative flex h-2 w-2 shrink-0 items-center justify-center">
        <span className={`absolute inline-flex h-full w-full rounded-full ${config.ring}`} />
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${config.dot}`} />
      </span>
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
  const rawId = useId();
  const gradientId = `score-ring-${rawId.replace(/:/g, "")}`;

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const strokeWidth = Math.max(5, Math.round(size * 0.082));
  const outerPadding = 3;
  const radius = Math.max(10, (size - strokeWidth) / 2 - outerPadding);
  const innerRadius = Math.max(6, radius - strokeWidth * 0.92);
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clampedScore / 100) * circumference;

  const palette =
    clampedScore >= 85
      ? {
          start: "#34d399",
          end: "#10b981",
          glow: "rgba(16, 185, 129, 0.5)",
          gradeColor: light ? "text-emerald-700" : "text-emerald-400",
        }
      : clampedScore >= 70
        ? {
            start: "#38bdf8",
            end: "#06b6d4",
            glow: "rgba(6, 182, 212, 0.5)",
            gradeColor: light ? "text-cyan-700" : "text-cyan-400",
          }
        : clampedScore >= 50
          ? {
              start: "#fbbf24",
              end: "#f59e0b",
              glow: "rgba(245, 158, 11, 0.52)",
              gradeColor: light ? "text-amber-700" : "text-amber-400",
            }
          : {
              start: "#fb7185",
              end: "#ef4444",
              glow: "rgba(239, 68, 68, 0.55)",
              gradeColor: light ? "text-red-700" : "text-red-400",
            };

  const scoreTextClass =
    size >= 92 ? "text-2xl" : size >= 70 ? "text-lg" : "text-base";
  const gradeTextClass = size >= 92 ? "text-[11px]" : "text-[9.5px]";

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`Health score ${clampedScore} out of 100, Grade ${grade}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 overflow-visible"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.start} />
            <stop offset="100%" stopColor={palette.end} />
          </linearGradient>
        </defs>

        {/* Outer subtle concentric hairline */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius + strokeWidth / 2 + 1.5}
          fill="none"
          stroke={light ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.05)"}
          strokeWidth={1}
        />

        {/* Primary recessed track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={light ? "rgba(15, 23, 42, 0.1)" : "rgba(255, 255, 255, 0.08)"}
          strokeWidth={strokeWidth}
        />

        {/* Inner concentric instrument ring */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={innerRadius}
          fill="none"
          stroke={light ? "rgba(15, 23, 42, 0.06)" : "rgba(255, 255, 255, 0.05)"}
          strokeWidth={1}
          strokeDasharray="2 3"
        />

        {/* Active score progress arc with ambient glow */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{
            filter: light ? undefined : `drop-shadow(0 0 6px ${palette.glow})`,
          }}
          className="transition-all duration-700 ease-out"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`font-display font-bold leading-none tabular-nums tracking-tight ${scoreTextClass} ${
            light ? "text-slate-950" : "text-zinc-50"
          }`}
        >
          {clampedScore}
        </span>
        <span
          className={`mt-0.5 font-mono font-semibold uppercase tracking-wider ${gradeTextClass} ${palette.gradeColor}`}
        >
          {size >= 68 ? `Grade ${grade}` : grade}
        </span>
      </div>
    </div>
  );
}
