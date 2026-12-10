import {
  DEFAULT_BRANDING,
  PLATFORM_CATALOG,
  type AuditRecord,
  type CompanyBranding,
  type PlcPlatform,
} from "@/lib/plc/types";

export type MajorPlcPlatform = Exclude<PlcPlatform, "generic-iec">;

export const MAJOR_PLC_PLATFORMS: MajorPlcPlatform[] = [
  "rockwell",
  "siemens",
  "beckhoff",
  "codesys",
  "schneider",
  "omron",
  "mitsubishi",
];

// ============================================================================
// 1. SAFE CLIENT PLC EXPORT CHECKLISTS (ALL 7 MAJOR PLATFORMS)
// ============================================================================

export interface PlcExportStep {
  stepNumber: number;
  title: string;
  instruction: string;
  tip?: string;
}

export interface PlcExportGuide {
  platform: MajorPlcPlatform;
  name: string;
  shortName: string;
  vendor: string;
  ide: string;
  controllerFamilies: string;
  preferredFormat: string;
  acceptedExtensions: string[];
  estimatedMinutes: number;
  safetyBoundary: string;
  steps: PlcExportStep[];
  verificationChecks: string[];
  doNotInclude: string[];
}

export const PLC_EXPORT_GUIDES: Record<MajorPlcPlatform, PlcExportGuide> = {
  rockwell: {
    platform: "rockwell",
    name: "Rockwell Studio 5000",
    shortName: "Rockwell / AB",
    vendor: "Rockwell Automation / Allen-Bradley",
    ide: "Studio 5000 Logix Designer / RSLogix 5000",
    controllerFamilies: "ControlLogix 5570/5580, CompactLogix 5370/5380, GuardLogix",
    preferredFormat: "Logix Designer XML (.L5X) or ASCII Export (.L5K)",
    acceptedExtensions: [".L5X", ".L5K"],
    estimatedMinutes: 4,
    safetyBoundary:
      "Always work from an OFFLINE copy of the .ACD archive. Never upload from or go online with an energized production controller solely for audit export.",
    steps: [
      {
        stepNumber: 1,
        title: "Create an Offline Working Copy",
        instruction:
          "Copy your latest verified .ACD project file to a local working folder and open it OFFLINE in Studio 5000 Logix Designer (confirm the controller status banner reads OFFLINE).",
      },
      {
        stepNumber: 2,
        title: "Verify Documentation Is Embedded",
        instruction:
          "Open Controller Properties -> Project and verify rung comments, tag descriptions, and engineering units are saved inside the project so maintainability scores are accurate.",
      },
      {
        stepNumber: 3,
        title: "Export Full Controller as .L5X (Preferred) or .L5K",
        instruction:
          "Click File -> Save As..., change 'Save as type' to 'Logix Designer XML File (*.L5X)' (or 'Logix Designer Import/Export File (*.L5K)'), and save the full controller export.",
        tip: "If auditing only a single machine cell inside a larger plant PLC, right-click the specific Program -> Export Program... (*.L5X) instead.",
      },
      {
        stepNumber: 4,
        title: "Sanitize Sensitive Strings (Optional)",
        instruction:
          "Open the exported .L5X/.L5K in a plain text editor (Notepad++ or VS Code) to confirm it is readable text and optionally redact any hardcoded SQL/MES credentials.",
      },
    ],
    verificationChecks: [
      "File opens as readable XML (.L5X) or ASCII text (.L5K) rather than a binary .ACD.",
      "Controller tags, Task configuration (Continuous/Periodic rates), and Routine rungs are present.",
      "Safety Task routines (GuardLogix) are clearly labeled if included for read-only review.",
    ],
    doNotInclude: [
      "Do not send live force tables or online controller backups pulled during active production.",
      "Do not include HMI runtime binaries (.MER/.APA) unless specifically scoped.",
      "Remove vendor-locked Source-Protected AOIs if covered by third-party OEM restrictions.",
    ],
  },

  siemens: {
    platform: "siemens",
    name: "Siemens TIA Portal",
    shortName: "Siemens TIA",
    vendor: "Siemens AG",
    ide: "TIA Portal V16–V19 (STEP 7 Professional)",
    controllerFamilies: "SIMATIC S7-1200, S7-1500, S7-1500F, ET 200SP CPU",
    preferredFormat: "External SCL Source (.scl) or TIA Openness XML (.xml)",
    acceptedExtensions: [".scl", ".xml", ".awl", ".db"],
    estimatedMinutes: 6,
    safetyBoundary:
      "Generate sources strictly from an OFFLINE archived project (.zap17/.zap18/.ap18). Do not go online with production CPUs or modify F-Safety signatures.",
    steps: [
      {
        stepNumber: 1,
        title: "Open Offline TIA Portal Project Archive",
        instruction:
          "Unarchive your project (.zap*) locally and verify you are completely offline with no PG/PC online connection active.",
      },
      {
        stepNumber: 2,
        title: "Generate External SCL Sources for Blocks",
        instruction:
          "In Project Tree -> PLC -> Program blocks, select your key OBs, FBs, FCs, and DBs. Right-click -> Generate source from blocks -> 'Selected blocks only' or 'Including all dependent blocks' and save as *.scl.",
        tip: "For Ladder (LAD) or FBD blocks that cannot export as .scl, use TIA Openness Scripter or Version Control Interface (VCI) to export SimaticML *.xml.",
      },
      {
        stepNumber: 3,
        title: "Export PLC Tag Table (Recommended)",
        instruction:
          "Open PLC tags -> Show all tags -> click the Export icon to save tag symbols, addresses (%I/%Q/%M), and comments, or include Global DB .db/.scl files.",
      },
      {
        stepNumber: 4,
        title: "Bundle Source Files for Upload",
        instruction:
          "Place all exported .scl, .db, and .xml block files into one folder (ScanGuard supports multi-file batch upload directly).",
      },
    ],
    verificationChecks: [
      "Each .scl or .xml file opens in plain text and contains FUNCTION_BLOCK / ORGANIZATION_BLOCK / <SW.Blocks.*> definitions.",
      "OB1 (Main) and any cyclic interrupt OBs (OB30–OB35) are included so scan-time budgets can be reviewed.",
      "Know-how protected blocks are noted so the auditor excludes locked Siemens standard libraries.",
    ],
    doNotInclude: [
      "Do not export WinCC HMI project folders or full compiled .ap18 archives unless requested.",
      "Do not modify F-Blocks or trigger re-compilation of Safety F-Signatures before exporting.",
      "Strip hardcoded OPC UA certificates, private keys, or plant SMTP passwords.",
    ],
  },

  beckhoff: {
    platform: "beckhoff",
    name: "Beckhoff TwinCAT 3",
    shortName: "TwinCAT 3",
    vendor: "Beckhoff Automation",
    ide: "TwinCAT 3 XAE Shell / Visual Studio",
    controllerFamilies: "CX5100/CX5200/CX2000 IPCs, TwinCAT PLC Runtime",
    preferredFormat: "Native TwinCAT XML Source (.TcPOU, .TcGVL) or PLCopen XML",
    acceptedExtensions: [".TcPOU", ".TcGVL", ".st", ".xml"],
    estimatedMinutes: 3,
    safetyBoundary:
      "Copy source files directly from your local Git repository or offline TwinCAT solution folder. Never copy live boot projects from a running IPC without maintenance approval.",
    steps: [
      {
        stepNumber: 1,
        title: "Locate the Offline TwinCAT Solution Directory",
        instruction:
          "Navigate on disk to your local TwinCAT 3 solution folder (or Git working tree): <Solution>/<PlcProject>/POUs and <Solution>/<PlcProject>/GVLs.",
      },
      {
        stepNumber: 2,
        title: "Select POU, GVL, and Task Source Files",
        instruction:
          "Collect the *.TcPOU (Programs, Function Blocks, Functions) and *.TcGVL (Global Variable Lists) files directly—TwinCAT 3 stores them natively as clean XML!",
        tip: "Alternatively, inside TwinCAT XAE, right-click the PLC Project -> Export PLCopenXML... to generate a single consolidated .xml file.",
      },
      {
        stepNumber: 3,
        title: "Include Task Cycle Configuration (Optional)",
        instruction:
          "Note your PlcTask cycle time (e.g., 10ms / 2ms) or include the *.TcTTO task file so ScanGuard can assess loop bounds against your actual real-time cycle budget.",
      },
      {
        stepNumber: 4,
        title: "Verify Plain-Text XML Integrity",
        instruction:
          "Confirm your selected .TcPOU/.TcGVL files contain <Declaration> and <Implementation><ST> sections and upload them together via batch upload.",
      },
    ],
    verificationChecks: [
      "Both POUs (.TcPOU) and Global Variable Lists (.TcGVL) are included for cross-reference analysis.",
      "EtherCAT I/O mapping variables (%I* / %Q*) are visible in declarations.",
      "Third-party compiled libraries (.compiled-library) are excluded to keep upload lightweight.",
    ],
    doNotInclude: [
      "Do not upload the _Boot, _CompileInfo, or .vs build cache directories.",
      "Do not include TwinCAT license files (.tclrs) or AMS NetID routing tables with plant IPs.",
    ],
  },

  codesys: {
    platform: "codesys",
    name: "CODESYS / PLCopen XML",
    shortName: "CODESYS V3.5",
    vendor: "CODESYS Group (WAGO, Turck, Eaton, Festo, Opto 22)",
    ide: "CODESYS Development System V3.5",
    controllerFamilies: "WAGO PFC200, Turck TX/TBEN, Festo CPX-E, Eaton XC, SoftPLC",
    preferredFormat: "PLCopen XML Export (.xml) or Plain Text Export (.exp/.st)",
    acceptedExtensions: [".xml", ".exp", ".st"],
    estimatedMinutes: 4,
    safetyBoundary:
      "Perform the export strictly from an OFFLINE .project file in CODESYS V3.5. Ensure the IDE is logged out of all target runtimes.",
    steps: [
      {
        stepNumber: 1,
        title: "Open Project Offline in CODESYS V3.5",
        instruction:
          "Open your .project or .projectarchive file locally and verify Online -> Logout is grayed out (completely offline).",
      },
      {
        stepNumber: 2,
        title: "Export via PLCopen XML",
        instruction:
          "Select the Application node in the Devices tree, then click Project -> Export PLCopenXML....",
      },
      {
        stepNumber: 3,
        title: "Select Application Logic Objects",
        instruction:
          "In the export tree dialog, check all POUs (PLC_PRG, FBs, Functions), Global Variable Lists (GVLs), DUTs, and Task Configuration. Uncheck Visualization / WebVisu screens to keep the audit focused on control logic.",
        tip: "If using CODESYS V2.3 legacy controllers, use Project -> Export... to produce a plain-text .EXP file.",
      },
      {
        stepNumber: 4,
        title: "Save and Validate Export",
        instruction:
          "Save the resulting .xml file and verify its size is reasonable (< 2 MB) and opens as clean XML.",
      },
    ],
    verificationChecks: [
      "Export includes PLC_PRG, custom Function Blocks, GVLs, and Task Configuration.",
      "Watchdog timers and cyclic task intervals are visible in the exported XML.",
      "File does not contain binary boot-application blobs.",
    ],
    doNotInclude: [
      "Do not send compiled .app / .crc runtime binaries or Target Visualization image assets.",
      "Remove any hardcoded MQTT/OPC UA broker passwords from GVLs before transmission.",
    ],
  },

  schneider: {
    platform: "schneider",
    name: "Schneider EcoStruxure",
    shortName: "Schneider",
    vendor: "Schneider Electric",
    ide: "EcoStruxure Control Expert (Unity Pro) / Machine Expert",
    controllerFamilies: "Modicon M340, M580, M241, M251, M262",
    preferredFormat: "Control Expert Application Exchange (.XEF) or PLCopen XML (.xml)",
    acceptedExtensions: [".xef", ".xbd", ".st", ".xml"],
    estimatedMinutes: 5,
    safetyBoundary:
      "Export exclusively from an offline .STU / .STA archive. Never initiate an online transfer or Build Changes against an active Modicon controller.",
    steps: [
      {
        stepNumber: 1,
        title: "Open Offline Archive (.STA / .STU)",
        instruction:
          "Open your archived .STA (preferred) or .STU project in EcoStruxure Control Expert while disconnected from the PLC.",
      },
      {
        stepNumber: 2,
        title: "Export Full Application as .XEF",
        instruction:
          "Click File -> Export Application..., choose 'Control Expert Exchange File (*.XEF)', and save to your audit folder.",
        tip: "For Modicon M241/M251/M262 in EcoStruxure Machine Expert (CODESYS-based), use Project -> Export PLCopenXML (*.xml) instead.",
      },
      {
        stepNumber: 3,
        title: "Export Derived Function Blocks (Optional)",
        instruction:
          "If critical custom DFBs reside in a separate library, right-click the DFB -> Export (*.XDB / *.XBD) so internal logic can be audited alongside the main MAST/FAST tasks.",
      },
      {
        stepNumber: 4,
        title: "Confirm Readable XML Output",
        instruction:
          "Verify the .XEF file begins with <FEFExchangeFile> in a text editor before transmitting.",
      },
    ],
    verificationChecks: [
      "MAST and FAST task sections plus ST/LD routines are included inside the .XEF XML.",
      "Variable declarations (dataBlock / variables) and comments are present.",
      "No unbuilt edits exist in the offline archive compared to the target FAT release.",
    ],
    doNotInclude: [
      "Do not include binary .STU files if your client prefers pure-text auditable exports.",
      "Strip Modbus TCP / Ethernet IP routing passwords or web-server credentials from DTM configs.",
    ],
  },

  omron: {
    platform: "omron",
    name: "Omron Sysmac Studio",
    shortName: "Omron Sysmac",
    vendor: "Omron Automation",
    ide: "Sysmac Studio (NJ / NX Series)",
    controllerFamilies: "NJ101, NJ301, NJ501, NX1P2, NX102, NX701",
    preferredFormat: "Structured Text Export (.st) or PLCopen XML (.xml)",
    acceptedExtensions: [".st", ".xml"],
    estimatedMinutes: 5,
    safetyBoundary:
      "Work strictly from an offline .smc2 project archive. Ensure Sysmac Studio is offline before exporting POUs or variable tables.",
    steps: [
      {
        stepNumber: 1,
        title: "Open Offline .smc2 Project",
        instruction:
          "Open your local .smc2 project file in Sysmac Studio and verify Controller -> Online is NOT active.",
      },
      {
        stepNumber: 2,
        title: "Export Programs & Function Blocks",
        instruction:
          "Under Multiview Explorer -> Programming -> POUs -> Programs / Functions / Function Blocks, export ST routines via File -> Export (or copy ST sections into named *.st files) or use PLCopen XML export where licensed.",
        tip: "For projects containing multiple ST programs/FBs, save each POU as <ProgramName>.st and batch-upload all files together in ScanGuard.",
      },
      {
        stepNumber: 3,
        title: "Include Global Variables & Task Assignments",
        instruction:
          "Under Programming -> Data -> Global Variables, copy or export the variable table (Name, Data Type, AT Hardware Address, Retain flag, Comment) into a GlobalVars.st VAR_GLOBAL block.",
      },
      {
        stepNumber: 4,
        title: "Review Exported Files",
        instruction:
          "Confirm your .st/.xml files contain readable IEC 61131-3 ST code and variable declarations.",
      },
    ],
    verificationChecks: [
      "PrimaryTask (periodic cycle) programs and Motion/EtherCAT control FBs are included.",
      "Retain attributes and AT hardware I/O mappings are visible for power-cycle safety review.",
      "NX-Safety (SL-series) programs are kept separate unless explicitly scoped for documentation review.",
    ],
    doNotInclude: [
      "Do not send NA-Series HMI binary project files or EtherCAT ESI device description dumps.",
      "Exclude Sysmac vision/FH camera calibration binaries.",
    ],
  },

  mitsubishi: {
    platform: "mitsubishi",
    name: "Mitsubishi GX Works",
    shortName: "Mitsubishi GX",
    vendor: "Mitsubishi Electric",
    ide: "GX Works3 / GX Works2 (MELSEC iQ-R / iQ-F / Q Series)",
    controllerFamilies: "MELSEC iQ-R, iQ-F (FX5U), Q-Series, L-Series",
    preferredFormat: "Structured Text Export (.st) or Instruction List CSV (.csv / .il)",
    acceptedExtensions: [".st", ".il", ".csv"],
    estimatedMinutes: 5,
    safetyBoundary:
      "Export strictly from an offline .gx3 / .gxw project file. Never read from or write to an active MELSEC CPU during plant production.",
    steps: [
      {
        stepNumber: 1,
        title: "Open Offline Project in GX Works3 / GX Works2",
        instruction:
          "Open your local .gx3 (iQ-R / iQ-F) or .gxw (Q/L Series) project file offline.",
      },
      {
        stepNumber: 2,
        title: "Export ST Programs or Ladder Mnemonics",
        instruction:
          "For Structured Text programs/FBs, open each POU and use Edit -> Export to File (or Project -> Export) to save as *.st. For Ladder programs, click Edit -> Write to CSV File (*.csv) to export readable IL/rung mnemonics with device comments.",
        tip: "Include Global Label CSV exports (Global Label -> Write to CSV File) so X/Y/M/D device comments are preserved during static analysis.",
      },
      {
        stepNumber: 3,
        title: "Note Scan / Fixed-Scan Execution Types",
        instruction:
          "Include a quick note of which programs run in Scan vs Fixed-Scan (e.g., 10ms) execution classes.",
      },
      {
        stepNumber: 4,
        title: "Verify Readable Text Export",
        instruction:
          "Open exported .st / .csv files in a text editor to confirm UTF-8/ASCII readability before uploading.",
      },
    ],
    verificationChecks: [
      "Program files (.st/.csv) include both local/global labels and device comments.",
      "Safety CPU (R08SFCPU) logic is clearly separated from standard control logic.",
      "Special relays/registers (SM400, SM402 First Scan) are clearly exported.",
    ],
    doNotInclude: [
      "Do not send GOT2000 HMI binary archives (.GTX3) unless specifically requested.",
      "Remove any CC-Link IE / SLMP remote access passwords from Ethernet parameter notes.",
    ],
  },
};

export function generateClientExportEmail(
  platform: MajorPlcPlatform,
  options?: {
    integratorName?: string;
    clientName?: string;
    projectCode?: string;
    machineType?: string;
    branding?: Partial<CompanyBranding>;
  }
): { subject: string; body: string } {
  const guide = PLC_EXPORT_GUIDES[platform];
  const brand: CompanyBranding = { ...DEFAULT_BRANDING, ...(options?.branding || {}) };
  const integrator = options?.integratorName?.trim() || "[Integrator Team]";
  const projectRef = options?.projectCode?.trim() || "[Project Code]";
  const machine = options?.machineType?.trim() || "your upcoming machine build";

  const subject = `Safe Offline PLC Export Instructions (${guide.name}) — ${projectRef} Code Audit`;

  const stepsText = guide.steps
    .map(
      (s) =>
        `${s.stepNumber}. ${s.title}\n   ${s.instruction}${s.tip ? `\n   Tip: ${s.tip}` : ""}`
    )
    .join("\n\n");

  const checksText = guide.verificationChecks.map((c) => `  - [ ] ${c}`).join("\n");
  const excludeText = guide.doNotInclude.map((d) => `  - ${d}`).join("\n");

  const body = `Hi ${integrator} Team,

To kick off the independent PLC code audit for ${machine} (Ref: ${projectRef}), please send us a read-only offline text/XML export from ${guide.ide}.

IMPORTANT SAFETY & NDA BOUNDARY:
${guide.safetyBoundary}
We never connect to live equipment or modify production hardware—our audit is 100% offline and covered under strict confidentiality.

STEP-BY-STEP EXPORT (${guide.name} — ~${guide.estimatedMinutes} min):
Preferred format: ${guide.preferredFormat}
Accepted extensions: ${guide.acceptedExtensions.join(", ")}

${stepsText}

QUICK PRE-SEND CHECKLIST:
${checksText}

PLEASE EXCLUDE:
${excludeText}

Once exported, reply to this email with the file(s) attached (or upload to our shared secure folder). As soon as we confirm receipt, we will begin the static + engineering review and deliver your scored findings report and Pre-FAT remediation checklist on schedule.

Best regards,
${brand.auditorName}
${brand.auditorCredentials}
${brand.companyName}
${brand.contactEmail}${brand.website ? ` | ${brand.website}` : ""}`;

  return { subject, body };
}

// ============================================================================
// 2. AUDIT PRICING & ROI CALCULATOR
// ============================================================================

export type AuditServiceTierId =
  | "pre-fat-health-check"
  | "full-audit-remediation"
  | "quarterly-retainer";

export type AuditUrgency = "standard" | "expedited" | "emergency-fat";

export interface AuditServiceTierDefinition {
  id: AuditServiceTierId;
  name: string;
  tagline: string;
  billingCadence: "one-time" | "quarterly";
  baseFeeUsd: number;
  baseRoutinesIncluded: number;
  baseIoIncluded: number;
  perExtraRoutineUsd: number;
  per100ExtraIoUsd: number;
  hoursSavedMultiplier: number;
  downtimeAvoidedHoursBase: number;
  idealFor: string;
  deliverables: string[];
}

export const AUDIT_SERVICE_TIERS: Record<
  AuditServiceTierId,
  AuditServiceTierDefinition
> = {
  "pre-fat-health-check": {
    id: "pre-fat-health-check",
    name: "Pre-FAT Health Check",
    tagline: "Fast independent code gate before powering up or inviting the end-client to FAT.",
    billingCadence: "one-time",
    baseFeeUsd: 1450,
    baseRoutinesIncluded: 12,
    baseIoIncluded: 120,
    perExtraRoutineUsd: 45,
    per100ExtraIoUsd: 110,
    hoursSavedMultiplier: 1.0,
    downtimeAvoidedHoursBase: 2.5,
    idealFor: "Single skid, packaging cell, or pre-shipment sanity check before FAT witness.",
    deliverables: [
      "Deterministic static + AI semantic audit across all uploaded PLC routines & tags",
      "White-label Executive Health Score (0–100, Grade A–F) & Readiness Verdict PDF",
      "Prioritized defect list with exact routine/rung/line coordinates and fix guidance",
      "Targeted Pre-FAT dry-run verification sign-off checklist",
    ],
  },
  "full-audit-remediation": {
    id: "full-audit-remediation",
    name: "Full Audit + Remediation Pairing",
    tagline: "End-to-end logic review plus live engineer pairing and post-fix re-audit certification.",
    billingCadence: "one-time",
    baseFeeUsd: 3200,
    baseRoutinesIncluded: 20,
    baseIoIncluded: 250,
    perExtraRoutineUsd: 65,
    per100ExtraIoUsd: 150,
    hoursSavedMultiplier: 1.55,
    downtimeAvoidedHoursBase: 5.0,
    idealFor: "Multi-zone lines, retrofits, tight SAT windows, or complex state machines.",
    deliverables: [
      "Everything in Pre-FAT Health Check (full multi-routine static + deep semantic audit)",
      "Copy-pasteable native-dialect remediation snippets (Ladder / ST / SCL)",
      "Two 60-minute live remediation pairing sessions with your controls lead",
      "Post-fix verification re-audit & Clean Handover Compliance Certificate for the plant",
    ],
  },
  "quarterly-retainer": {
    id: "quarterly-retainer",
    name: "Quarterly Integrator Retainer",
    tagline: "Ongoing QA partner covering up to 4 machine builds/quarter with priority 48h SLA.",
    billingCadence: "quarterly",
    baseFeeUsd: 4800,
    baseRoutinesIncluded: 35,
    baseIoIncluded: 400,
    perExtraRoutineUsd: 40,
    per100ExtraIoUsd: 95,
    hoursSavedMultiplier: 2.3,
    downtimeAvoidedHoursBase: 8.5,
    idealFor: "Growing 3–25 person system integrators standardizing code quality across multiple clients.",
    deliverables: [
      "Up to 4 full PLC project audits per quarter + unlimited post-fix re-checks",
      "Custom house-standards rule calibration (naming, PackML/ISA-88, alarm templates)",
      "Priority 48-hour Pre-FAT turnaround queue & direct senior controls engineer Slack/email access",
      "Quarterly Integrator Quality Scorecard to win repeat enterprise plant RFQs",
    ],
  },
};

export const URGENCY_OPTIONS: Record<
  AuditUrgency,
  {
    id: AuditUrgency;
    label: string;
    turnaround: string;
    multiplier: number;
    description: string;
  }
> = {
  standard: {
    id: "standard",
    label: "Standard (4–5 Business Days)",
    turnaround: "4–5 business days",
    multiplier: 1.0,
    description: "Scheduled review during normal engineering build phase.",
  },
  expedited: {
    id: "expedited",
    label: "Expedited (48 Hours)",
    turnaround: "48 hours",
    multiplier: 1.25,
    description: "Priority queue ahead of imminent FAT witness testing.",
  },
  "emergency-fat": {
    id: "emergency-fat",
    label: "Pre-FAT Emergency (24 Hours)",
    turnaround: "24 hours (next-day sprint)",
    multiplier: 1.5,
    description: "Same-day / overnight controls triage for active commissioning blockers.",
  },
};

const PLATFORM_COMPLEXITY_FACTOR: Record<PlcPlatform, number> = {
  rockwell: 1.05,
  siemens: 1.12,
  beckhoff: 1.08,
  codesys: 1.0,
  schneider: 1.08,
  omron: 1.05,
  mitsubishi: 1.1,
  "generic-iec": 0.95,
};

export interface PricingCalculatorInput {
  platform: PlcPlatform;
  tier: AuditServiceTierId;
  routineCount: number;
  ioCount: number;
  urgency: AuditUrgency;
  integratorHourlyRate?: number;
  plantDowntimeCostPerHour?: number;
}

export interface PricingLineItem {
  label: string;
  amountUsd: number;
  detail: string;
}

export interface PricingRoiEstimate {
  tierId: AuditServiceTierId;
  tierName: string;
  billingCadence: "one-time" | "quarterly";
  platform: PlcPlatform;
  platformLabel: string;
  routineCount: number;
  ioCount: number;
  urgency: AuditUrgency;
  turnaroundBusinessDays: string;
  scopeComplexityLabel:
    | "Compact Machine Cell"
    | "Mid-Size Production Line"
    | "Complex Multi-Zone System"
    | "Enterprise Plant Controller";
  platformComplexityMultiplier: number;
  urgencyMultiplier: number;
  suggestedFlatFee: number;
  feeRangeLow: number;
  feeRangeHigh: number;
  estimatedIntegratorHoursSaved: number;
  integratorHourlyRate: number;
  integratorLaborSavingsUsd: number;
  typicalDowntimeHoursAvoided: number;
  plantDowntimeCostPerHour: number;
  typicalDowntimeRiskAvoidedUsd: number;
  directLaborRoiMultiple: number;
  totalRiskAdjustedRoiMultiple: number;
  lineItemBreakdown: PricingLineItem[];
  includedDeliverables: string[];
}

function roundToNearest50(value: number): number {
  return Math.max(500, Math.round(value / 50) * 50);
}

export function calculateAuditPricingAndRoi(
  input: PricingCalculatorInput
): PricingRoiEstimate {
  const tierDef = AUDIT_SERVICE_TIERS[input.tier] || AUDIT_SERVICE_TIERS["pre-fat-health-check"];
  const urgencyDef = URGENCY_OPTIONS[input.urgency] || URGENCY_OPTIONS.standard;

  const routineCount = Math.max(1, Math.min(300, Math.round(input.routineCount || 1)));
  const ioCount = Math.max(8, Math.min(5000, Math.round(input.ioCount || 16)));
  const integratorHourlyRate = Math.max(85, Math.min(350, input.integratorHourlyRate ?? 165));
  const plantDowntimeCostPerHour = Math.max(
    500,
    Math.min(50000, input.plantDowntimeCostPerHour ?? 4500)
  );

  const extraRoutines = Math.max(0, routineCount - tierDef.baseRoutinesIncluded);
  const routineAdder = extraRoutines * tierDef.perExtraRoutineUsd;

  const extraIoBlocks = Math.max(0, (ioCount - tierDef.baseIoIncluded) / 100);
  const ioAdder = Math.round(extraIoBlocks * tierDef.per100ExtraIoUsd);

  const subtotalBeforeMultipliers = tierDef.baseFeeUsd + routineAdder + ioAdder;

  const platformMult = PLATFORM_COMPLEXITY_FACTOR[input.platform] ?? 1.0;
  const platformAdjustment = Math.round(subtotalBeforeMultipliers * (platformMult - 1));
  const afterPlatform = subtotalBeforeMultipliers + platformAdjustment;

  const urgencyAdder = Math.round(afterPlatform * (urgencyDef.multiplier - 1));
  const suggestedFlatFee = roundToNearest50(afterPlatform + urgencyAdder);

  const feeRangeLow = roundToNearest50(suggestedFlatFee * 0.9);
  const feeRangeHigh = roundToNearest50(suggestedFlatFee * 1.15);

  const scopeScore = routineCount * 2 + ioCount / 15;
  const scopeComplexityLabel: PricingRoiEstimate["scopeComplexityLabel"] =
    scopeScore >= 140
      ? "Enterprise Plant Controller"
      : scopeScore >= 75
        ? "Complex Multi-Zone System"
        : scopeScore >= 32
          ? "Mid-Size Production Line"
          : "Compact Machine Cell";

  // Realistic integrator commissioning/debug hours saved:
  // catching duplicate coils, unsafe E-stop recovery, unguarded divide-by-zero, and leftover AFI bypasses
  // before FAT/SAT typically saves 12–65+ hours of shop-floor debug & travel callbacks.
  const baseHoursSaved =
    8 + Math.min(38, routineCount * 0.55) + Math.min(24, (ioCount / 100) * 1.8);
  const estimatedIntegratorHoursSaved = Math.round(
    baseHoursSaved * tierDef.hoursSavedMultiplier
  );
  const integratorLaborSavingsUsd = estimatedIntegratorHoursSaved * integratorHourlyRate;

  // Conservative unplanned plant downtime hours avoided during SAT/first 90 days of production
  const typicalDowntimeHoursAvoided =
    Math.round(
      (tierDef.downtimeAvoidedHoursBase +
        Math.min(6, routineCount * 0.08) +
        Math.min(4, ioCount / 350)) *
        10
    ) / 10;
  const typicalDowntimeRiskAvoidedUsd = Math.round(
    typicalDowntimeHoursAvoided * plantDowntimeCostPerHour
  );

  const directLaborRoiMultiple =
    Math.round((integratorLaborSavingsUsd / suggestedFlatFee) * 10) / 10;
  const totalRiskAdjustedRoiMultiple =
    Math.round(
      ((integratorLaborSavingsUsd + typicalDowntimeRiskAvoidedUsd) / suggestedFlatFee) * 10
    ) / 10;

  const lineItemBreakdown: PricingLineItem[] = [
    {
      label: `${tierDef.name} Base Scope`,
      amountUsd: tierDef.baseFeeUsd,
      detail: `Includes up to ${tierDef.baseRoutinesIncluded} routines & ${tierDef.baseIoIncluded} I/O points`,
    },
  ];

  if (routineAdder > 0) {
    lineItemBreakdown.push({
      label: `Additional Logic Routines (+${extraRoutines})`,
      amountUsd: routineAdder,
      detail: `$${tierDef.perExtraRoutineUsd}/routine above base allowance`,
    });
  }

  if (ioAdder > 0) {
    lineItemBreakdown.push({
      label: `High I/O & Interlock Density (${ioCount} pts)`,
      amountUsd: ioAdder,
      detail: `+$${tierDef.per100ExtraIoUsd} per 100 I/O points above ${tierDef.baseIoIncluded}`,
    });
  }

  if (platformAdjustment !== 0) {
    lineItemBreakdown.push({
      label: `${PLATFORM_CATALOG[input.platform].label} Tooling Factor`,
      amountUsd: platformAdjustment,
      detail: `${platformMult.toFixed(2)}x multi-vendor parser & standards calibration`,
    });
  }

  if (urgencyAdder > 0) {
    lineItemBreakdown.push({
      label: `${urgencyDef.label} Priority Allocation`,
      amountUsd: urgencyAdder,
      detail: `${Math.round((urgencyDef.multiplier - 1) * 100)}% expedite reserve for ${urgencyDef.turnaround} SLA`,
    });
  }

  return {
    tierId: tierDef.id,
    tierName: tierDef.name,
    billingCadence: tierDef.billingCadence,
    platform: input.platform,
    platformLabel: PLATFORM_CATALOG[input.platform].label,
    routineCount,
    ioCount,
    urgency: input.urgency,
    turnaroundBusinessDays: urgencyDef.turnaround,
    scopeComplexityLabel,
    platformComplexityMultiplier: platformMult,
    urgencyMultiplier: urgencyDef.multiplier,
    suggestedFlatFee,
    feeRangeLow,
    feeRangeHigh,
    estimatedIntegratorHoursSaved,
    integratorHourlyRate,
    integratorLaborSavingsUsd,
    typicalDowntimeHoursAvoided,
    plantDowntimeCostPerHour,
    typicalDowntimeRiskAvoidedUsd,
    directLaborRoiMultiple,
    totalRiskAdjustedRoiMultiple,
    lineItemBreakdown,
    includedDeliverables: tierDef.deliverables,
  };
}

// ============================================================================
// 3. AUDIT SUMMARY HELPER + DETERMINISTIC SOW & PROPOSAL MARKDOWN GENERATOR
// ============================================================================

export function summarizeAuditForProposal(audit: AuditRecord): string {
  const activeFindings = audit.findings.filter((f) => f.status !== "dismissed");
  const critical = activeFindings.filter((f) => f.severity === "critical").length;
  const high = activeFindings.filter((f) => f.severity === "high").length;
  const medium = activeFindings.filter((f) => f.severity === "medium").length;
  const topTitles = activeFindings
    .slice(0, 4)
    .map((f) => `${f.ruleId} (${f.severity.toUpperCase()}): ${f.title} [${f.routineName}]`)
    .join("; ");

  const verdict = audit.aiReview?.integratorReadinessVerdict
    ? ` | Readiness Verdict: ${audit.aiReview.integratorReadinessVerdict.replace(/_/g, " ")}`
    : "";

  return `Preliminary ScanGuard baseline on "${audit.project.projectName}" (${audit.project.platformLabel}): Health Score ${audit.healthScore}/100 (Grade ${audit.grade})${verdict}. Flagged ${critical} critical, ${high} high, and ${medium} medium findings across ${audit.project.metrics.totalRoutines} routines (${audit.project.metrics.totalLines} lines, ${audit.project.metrics.totalTags} tags). Top items: ${topTitles || "None"}.`;
}

export interface ProposalPriceSummary {
  suggestedFlatFee: number;
  feeRangeLow?: number;
  feeRangeHigh?: number;
  estimatedIntegratorHoursSaved?: number;
  integratorLaborSavingsUsd?: number;
  typicalDowntimeHoursAvoided?: number;
  typicalDowntimeRiskAvoidedUsd?: number;
  turnaroundBusinessDays?: string;
  billingCadence?: "one-time" | "quarterly";
}

export interface ProposalGeneratorInput {
  clientName: string;
  integratorName: string;
  projectCode: string;
  machineType: string;
  platform: PlcPlatform;
  tier: AuditServiceTierId | string;
  routineCount: number;
  ioCount: number;
  urgency?: AuditUrgency;
  priceEstimate?: ProposalPriceSummary;
  findingsSummary?: string;
  branding?: Partial<CompanyBranding>;
}

function resolveTierId(tier: string): AuditServiceTierId {
  const normalized = tier.toLowerCase();
  if (normalized.includes("retainer") || normalized.includes("quarterly")) {
    return "quarterly-retainer";
  }
  if (normalized.includes("full") || normalized.includes("remediation") || normalized.includes("pairing")) {
    return "full-audit-remediation";
  }
  return "pre-fat-health-check";
}

export function formatCurrencyUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function generateDeterministicProposalMarkdown(
  input: ProposalGeneratorInput
): string {
  const brand: CompanyBranding = { ...DEFAULT_BRANDING, ...(input.branding || {}) };
  const tierId = resolveTierId(input.tier);
  const tierDef = AUDIT_SERVICE_TIERS[tierId];
  const urgency: AuditUrgency = input.urgency || "standard";
  const platformMeta = PLATFORM_CATALOG[input.platform] || PLATFORM_CATALOG["generic-iec"];

  const computed = calculateAuditPricingAndRoi({
    platform: input.platform,
    tier: tierId,
    routineCount: input.routineCount,
    ioCount: input.ioCount,
    urgency,
  });

  const fee = input.priceEstimate?.suggestedFlatFee ?? computed.suggestedFlatFee;
  const hoursSaved =
    input.priceEstimate?.estimatedIntegratorHoursSaved ??
    computed.estimatedIntegratorHoursSaved;
  const laborSavings =
    input.priceEstimate?.integratorLaborSavingsUsd ?? hoursSaved * 165;
  const downtimeAvoided =
    input.priceEstimate?.typicalDowntimeRiskAvoidedUsd ??
    computed.typicalDowntimeRiskAvoidedUsd;
  const turnaround =
    input.priceEstimate?.turnaroundBusinessDays ?? computed.turnaroundBusinessDays;
  const cadence = input.priceEstimate?.billingCadence ?? tierDef.billingCadence;

  const issueDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(
    "en-US",
    { year: "numeric", month: "long", day: "numeric" }
  );

  const exportHint = platformMeta.exportHint;

  const timelineRows =
    tierId === "quarterly-retainer"
      ? `| Phase 1 | Onboarding & Standards Calibration | Days 1–3 | Confirm house naming rules, NDA, and export templates for ${platformMeta.label}. |
| Phase 2 | On-Demand Pre-FAT Audits (Up to 4/Qtr) | 48h SLA / Build | Rapid static + semantic code audit per machine export with scored remediation plan. |
| Phase 3 | Post-Fix Re-Verification | Within 24h | Verify all Critical/High defects are cleanly resolved before shipment. |
| Phase 4 | Quarterly Quality Review | End of Quarter | Executive summary of recurring defect trends & standards scorecard for client RFQs. |`
      : tierId === "full-audit-remediation"
        ? `| Phase 1 | Safe Offline Export Intake & Verification | Day 1 | Integrator exports offline ${platformMeta.extensions.join("/")} files; completeness verified. |
| Phase 2 | Deep Static & Semantic Controls Audit | ${urgency === "emergency-fat" ? "Day 1" : "Days 1–2"} | Rule-based + senior engineer semantic review across ${input.routineCount} routines and ${input.ioCount} I/O points. |
| Phase 3 | Live Remediation Pairing Sessions (2 x 60m) | ${urgency === "emergency-fat" ? "Day 2" : "Days 3–4"} | Collaborative walkthrough of native-dialect fixes with your lead controls engineer. |
| Phase 4 | Post-Fix Re-Audit & Final Handover PDF | ${turnaround} | Re-verification of corrected logic + white-label Client Handover Report & FAT Sign-Off sheet. |`
        : `| Phase 1 | Safe Offline Export Intake | Day 1 | Integrator provides offline ${platformMeta.extensions.join("/")} export (${exportHint}). |
| Phase 2 | Automated Static + Engineering Review | ${urgency === "emergency-fat" ? "Hours 2–16" : "Days 1–3"} | Full inspection of ${input.routineCount} routines, interlocks, timers, scan-time risks, and tag hygiene. |
| Phase 3 | Deliverable Issuance & Q&A Debrief | ${turnaround} | Delivery of scored Executive PDF/Markdown report, prioritized fix list, and Pre-FAT test checklist. |`;

  const preliminaryBlock = input.findingsSummary?.trim()
    ? `\n### Preliminary Baseline Snapshot\n> ${input.findingsSummary.trim()}\n`
    : "";

  const paymentTerms =
    cadence === "quarterly"
      ? `- **Billing Schedule:** ${formatCurrencyUsd(fee)} per quarter, invoiced net-15 at the start of each quarter (auto-renews quarterly unless canceled with 15 days notice).`
      : `- **Payment Schedule:** 50% mobilization retainer (${formatCurrencyUsd(Math.round(fee / 2))}) upon SOW signature; remaining 50% (${formatCurrencyUsd(fee - Math.round(fee / 2))}) due net-15 upon delivery of the final Audit Report.`;

  return `# Statement of Work & Independent PLC Code Audit Proposal

**Prepared By:** ${brand.companyName} (${brand.auditorName}, ${brand.auditorCredentials})  
**Prepared For (System Integrator):** ${input.integratorName}  
**End-User Plant / Facility:** ${input.clientName}  
**Project Reference:** \`${input.projectCode}\` — ${input.machineType}  
**Date Issued:** ${issueDate} | **Valid Through:** ${validUntil}

---

## 1. Executive Summary & Value Proposition

${brand.companyName} is pleased to submit this fixed-fee Statement of Work to provide an independent **${tierDef.name}** for **${input.integratorName}** on the **${input.machineType}** project (\`${input.projectCode}\`) built for **${input.clientName}**.

Small and mid-sized system integrators routinely lose days of margin during Factory Acceptance Testing (FAT), Site Acceptance Testing (SAT), and post-handover support calls due to subtle PLC defects—such as duplicate output coils, leftover commissioning bypasses (\`AFI\` / debug latches), unsafe E-Stop restart recovery, unguarded math faults, or undocumented hardware I/O mappings. An independent pre-shipment code gate protects both your engineering margin and your reputation with the plant.

| Commercial & ROI Metric | Projected Value |
| :--- | :--- |
| **Selected Service Tier** | ${tierDef.name} (${cadence === "quarterly" ? "Quarterly Retainer" : "Fixed Flat Fee"}) |
| **Target PLC Platform** | ${platformMeta.label} (${platformMeta.ide}) |
| **Scoped Program Footprint** | ~${input.routineCount} routines / blocks • ~${input.ioCount} physical I/O points |
| **Target Turnaround SLA** | ${turnaround} |
| **Fixed Investment** | **${formatCurrencyUsd(fee)}**${cadence === "quarterly" ? " / quarter" : ""} |
| **Est. Integrator Commissioning Hours Saved** | **~${hoursSaved} engineering hours** (~${formatCurrencyUsd(laborSavings)} direct labor value) |
| **Typical Unplanned Plant Downtime Risk Avoided** | **~${formatCurrencyUsd(downtimeAvoided)}** (first-90-day startup protection) |
${preliminaryBlock}
---

## 2. Technical Scope of Audit

This engagement covers an independent, read-only code quality, logic reliability, and commissioning-readiness review of the offline **${platformMeta.label}** project export (${platformMeta.extensions.join(", ")}) for \`${input.projectCode}\`:

1. **Logic Safety & Interlock Integrity:** Duplicate destructive output writes (OTE/coil conflicts), reused timer/counter instances, unguarded latch/unlatch asymmetry, unsafe E-Stop / mode recovery sequences, and non-safety bypasses on interlocks.
2. **Scan-Time & Controller Runtime Stability:** Unbounded \`WHILE\`/\`FOR\` loops, backward jump hazards, unguarded division-by-zero / array bounds risks, and watchdog margin concerns.
3. **Commissioning & Pre-FAT Readiness:** Leftover \`AFI()\` / always-false traps, temporary debug force tags, first-scan initialization gaps, and retentive step-state hazards across power cycles.
4. **Architecture & Maintainability (IEC 61131-3 / ISA-88 / PackML):** Scattered physical I/O vs. mapped I/O buffers, routine cyclomatic complexity, magic numeric constants, tag description coverage, and unused dead code.
5. **OT Security & Hygiene:** Hardcoded credentials, default passwords, or unmasked IP/MES secrets embedded in PLC source comments or string constants.

---

## 3. Strict Read-Only & Operational Safety Boundaries

To eliminate all plant operational risk and protect both parties' intellectual property:

- **100% Offline Source Review:** All auditing is performed exclusively on offline text/XML source exports provided by ${input.integratorName} (${exportHint}).
- **Zero Live Controller Access:** ${brand.companyName} will **never** connect to, upload from, download to, force I/O on, or modify any energized or production PLC, safety controller, or HMI hardware.
- **No Production Code Changes By Auditor:** Any code modifications, compilation, downloading, and physical machine testing are executed solely by ${input.integratorName}'s qualified engineers.
- **Confidentiality & IP Protection:** All PLC source exports, tag tables, and P&IDs remain the strict property of ${input.integratorName} / ${input.clientName} under mutual NDA and are permanently purged within 30 days of engagement completion upon written request.

---

## 4. Engagement Deliverables

Upon completion, ${brand.companyName} will deliver:

${tierDef.deliverables.map((d, i) => `${i + 1}. **${d}**`).join("\n")}

---

## 5. Delivery Timeline & Milestones

| Phase | Milestone | Target Window | Key Output |
| :--- | :--- | :--- | :--- |
${timelineRows}

---

## 6. Commercial Investment & Terms

- **Engagement Fee:** **${formatCurrencyUsd(fee)} USD** (${cadence === "quarterly" ? "Quarterly Retainer" : "Fixed Flat Fee"} — zero surprise hourly overages within +/- 20% of the scoped ${input.routineCount} routines / ${input.ioCount} I/O footprint).
${paymentTerms}
- **Change Orders:** Major scope expansions (e.g., additional PLC CPUs, HMI screen audits, or on-site FAT attendance) will be quoted separately in writing prior to work.
- **Client Responsibilities:** ${input.integratorName} will supply clean offline PLC exports with tag/rung comments intact and designate a technical point of contact for clarification questions.

---

## 7. Engineering Liability, Safety Validation & PE Sign-Off Disclaimer

> **IMPORTANT ENGINEERING & LEGAL NOTICE:**  
> This independent PLC code audit is an advisory software quality, reliability, and maintainability review intended to assist ${input.integratorName} in identifying logic defects prior to testing. **It does NOT constitute a formal Machine Safety Risk Assessment (ISO 12100 / ANSI B11.0), Safety Instrumented System (SIS) / Functional Safety Validation (ISO 13849-1, IEC 62061, IEC 61511), or a Professional Engineer (PE) stamped safety certification.**  
>  
> All physical machinery safeguarding, hardwired safety circuits, safety-PLC validation, lockout/tagout (LOTO) verification, energized commissioning, and final regulatory / licensed PE sign-off remain the sole engineering and legal responsibility of **${input.integratorName}** and **${input.clientName}**. ${brand.companyName}'s aggregate liability under this Statement of Work is strictly limited to the total fees paid under this engagement.

---

## 8. Authorization & Acceptance

To authorize this Statement of Work, please sign below or reply via email confirming acceptance of Proposal Ref \`${input.projectCode}\`.

| Party | Authorized Name & Title | Signature | Date |
| :--- | :--- | :--- | :--- |
| **${input.integratorName}** | _______________________________ | _______________________ | ____/____/20__ |
| **${brand.companyName}** | ${brand.auditorName} (${brand.auditorCredentials}) | _______________________ | ____/____/20__ |

---
*Contact: ${brand.contactEmail}${brand.website ? ` • ${brand.website}` : ""}*
`;
}
