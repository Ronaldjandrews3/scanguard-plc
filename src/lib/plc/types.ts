export type PlcPlatform =
  | "rockwell"
  | "siemens"
  | "beckhoff"
  | "codesys"
  | "schneider"
  | "omron"
  | "mitsubishi"
  | "generic-iec";

export type PlcLanguage = "LD" | "ST" | "SCL" | "FBD" | "SFC" | "IL" | "AWL" | "MIXED";

export type FindingSeverity = "critical" | "high" | "medium" | "low" | "info";

export type FindingCategory =
  | "logic-safety"
  | "scan-runtime"
  | "maintainability"
  | "standards"
  | "commissioning"
  | "ot-security";

export type FindingStatus = "open" | "confirmed" | "fixed" | "dismissed";

export type AuditStage =
  | "pre-fat"
  | "pre-sat"
  | "retrofit"
  | "troubleshooting"
  | "handover";

export interface CodeLine {
  lineNumber: number;
  text: string;
  rungNumber?: number;
  comment?: string;
}

export interface ParsedRung {
  number: number;
  comment?: string;
  text: string;
  lineNumber: number;
}

export interface ParsedRoutine {
  id: string;
  name: string;
  program: string;
  blockType: string; // e.g., Routine, OB, FB, FC, POU, Program
  language: PlcLanguage;
  rawCode: string;
  lines: CodeLine[];
  rungs: ParsedRung[];
  commentLineCount: number;
  codeLineCount: number;
  complexity: number;
}

export interface ParsedTag {
  name: string;
  dataType: string;
  scope: string;
  description: string;
  direction?: "INPUT" | "OUTPUT" | "INOUT" | "LOCAL" | "GLOBAL" | "TEMP";
  initialValue?: string;
  isSafety?: boolean;
  usageCount: number;
  writeCount: number;
  readCount: number;
}

export interface ParsedTask {
  name: string;
  type: "CONTINUOUS" | "PERIODIC" | "EVENT" | "CYCLIC" | "UNKNOWN";
  rateMs?: number;
  priority?: number;
  watchdogMs?: number;
  programs: string[];
}

export interface ProjectMetrics {
  totalRoutines: number;
  totalLines: number;
  totalRungs: number;
  totalTags: number;
  undocumentedTagsCount: number;
  unusedTagsCount: number;
  commentCoveragePct: number;
  avgComplexity: number;
  ioPointsCount: number;
  safetyTagsCount: number;
}

export interface ParsedPlcProject {
  platform: PlcPlatform;
  platformLabel: string;
  fileName: string;
  fileSizeBytes: number;
  projectName: string;
  controllerType?: string;
  firmwareVersion?: string;
  routines: ParsedRoutine[];
  tags: ParsedTag[];
  tasks: ParsedTask[];
  ioModules: string[];
  metrics: ProjectMetrics;
}

export interface AuditFinding {
  id: string;
  ruleId: string;
  source: "static" | "ai";
  severity: FindingSeverity;
  category: FindingCategory;
  title: string;
  description: string;
  impact: string;
  recommendation: string;
  routineName: string;
  programName?: string;
  lineNumber?: number;
  rungNumber?: number;
  symbol?: string;
  codeSnippet?: string;
  suggestedFixCode?: string;
  standardRef?: string;
  estimatedFixMinutes: number;
  status: FindingStatus;
  auditorNotes?: string;
}

export interface FatChecklistItem {
  item: string;
  routine: string;
  priority: "must-test" | "recommended";
  rationale: string;
}

export interface AiAuditResult {
  mode: "live" | "preview";
  provider: string;
  model: string;
  latencyMs: number;
  tokensUsed?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  executiveSummary: string;
  integratorReadinessVerdict:
    | "READY_FOR_FAT"
    | "NEEDS_MINOR_REWORK"
    | "HOLD_FOR_REMEDIATION"
    | "CRITICAL_DO_NOT_COMMISSION";
  downtimeRiskLevel: "low" | "moderate" | "high" | "severe";
  estimatedRemediationHours: number;
  architectureObservations: string[];
  fatChecklist: FatChecklistItem[];
  aiFindings: AuditFinding[];
  notice?: string;
}

export interface CompanyBranding {
  companyName: string;
  tagline: string;
  auditorName: string;
  auditorCredentials: string;
  contactEmail: string;
  website: string;
}

export interface AuditRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  clientName: string;
  integratorName: string;
  projectCode: string;
  machineType: string;
  auditStage: AuditStage;
  healthScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  categoryScores: Record<FindingCategory, number>;
  project: ParsedPlcProject;
  findings: AuditFinding[];
  aiReview?: AiAuditResult;
  branding: CompanyBranding;
}

export type AiProviderId =
  | "gateway"
  | "openai"
  | "anthropic"
  | "google"
  | "openai-compatible";

export interface AiClientConfig {
  enabled: boolean;
  provider: AiProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  allowPreviewFallback?: boolean;
}

export interface AuditRequestPayload {
  fileName: string;
  content: string;
  platform?: PlcPlatform | "auto";
  clientName?: string;
  integratorName?: string;
  projectCode?: string;
  machineType?: string;
  auditStage?: AuditStage;
  ai?: AiClientConfig;
  branding?: Partial<CompanyBranding>;
}

export const PLATFORM_CATALOG: Record<
  PlcPlatform,
  {
    label: string;
    vendor: string;
    extensions: string[];
    ide: string;
    exportHint: string;
  }
> = {
  rockwell: {
    label: "Rockwell Studio 5000",
    vendor: "Rockwell Automation / Allen-Bradley",
    extensions: [".L5X", ".L5K"],
    ide: "Studio 5000 Logix Designer / RSLogix 5000",
    exportHint: "File → Save As → Logix Designer XML File (*.L5X) or Import/Export (*.L5K)",
  },
  siemens: {
    label: "Siemens TIA Portal",
    vendor: "Siemens",
    extensions: [".scl", ".awl", ".db", ".xml"],
    ide: "TIA Portal (S7-1200 / S7-1500) / STEP 7",
    exportHint: "Right-click block → Generate source from blocks (*.scl) or TIA Openness XML",
  },
  beckhoff: {
    label: "Beckhoff TwinCAT 3",
    vendor: "Beckhoff Automation",
    extensions: [".TcPOU", ".TcGVL", ".st"],
    ide: "TwinCAT 3 XAE Shell",
    exportHint: "Upload .TcPOU / .TcGVL files directly from your PLC project folder or PLCopen XML",
  },
  codesys: {
    label: "CODESYS / PLCopen XML",
    vendor: "CODESYS Group (WAGO, Turck, Eaton, Festo)",
    extensions: [".xml", ".exp", ".st"],
    ide: "CODESYS V3.5",
    exportHint: "Project → Export PLCopenXML (*.xml) or Export Structured Text (*.exp/*.st)",
  },
  schneider: {
    label: "Schneider EcoStruxure",
    vendor: "Schneider Electric",
    extensions: [".xef", ".xbd", ".st"],
    ide: "EcoStruxure Control Expert / Machine Expert",
    exportHint: "File → Export Application (*.XEF) or PLCopen XML",
  },
  omron: {
    label: "Omron Sysmac Studio",
    vendor: "Omron Automation",
    extensions: [".st", ".xml"],
    ide: "Sysmac Studio (NJ / NX Series)",
    exportHint: "Export POU Structured Text (*.st) or PLCopen XML export",
  },
  mitsubishi: {
    label: "Mitsubishi GX Works",
    vendor: "Mitsubishi Electric",
    extensions: [".st", ".il", ".csv"],
    ide: "GX Works2 / GX Works3 (iQ-R / iQ-F)",
    exportHint: "Export Structured Text (*.st) or Instruction List CSV export",
  },
  "generic-iec": {
    label: "IEC 61131-3 Generic",
    vendor: "Multi-Vendor IEC 61131-3",
    extensions: [".st", ".il", ".txt"],
    ide: "Any IEC 61131-3 / Ladder ASCII Export",
    exportHint: "Upload Structured Text (.st), Instruction List (.il), or Ladder mnemonics (.txt)",
  },
};

export const DEFAULT_BRANDING: CompanyBranding = {
  companyName: "ScanGuard Industrial Audits",
  tagline: "Independent PLC Code Quality, Safety & Commissioning Reviews",
  auditorName: "Lead Controls Auditor",
  auditorCredentials: "PE, CAP • IEC 61131-3 / ISA-88",
  contactEmail: "audits@scanguard-plc.io",
  website: "https://scanguard-plc.io",
};
