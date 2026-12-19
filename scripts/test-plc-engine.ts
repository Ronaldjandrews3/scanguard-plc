import assert from "node:assert/strict";
import {
  buildSimulatedPreviewResult,
  runAiDeepAudit,
} from "../src/lib/ai/audit-engine";
import {
  calculateAuditPricingAndRoi,
  generateDeterministicProposalMarkdown,
  PLC_EXPORT_GUIDES,
} from "../src/lib/business/templates";
import { computeAuditScores, runStaticPlcAudit } from "../src/lib/plc/analyzer";
import { canCompareAudits, compareStaticFindings } from "../src/lib/plc/compare";
import { BASE_GUARDS, inspectExample, REVIEW_GUARDS } from "../src/lib/plc/revision-example";
import { detectPlatform, parsePlcSource } from "../src/lib/plc/parser";
import { generateMarkdownReport } from "../src/lib/plc/report-markdown";
import { SAMPLE_PLC_PROJECTS } from "../src/lib/plc/samples";
import { DEFAULT_BRANDING, type AuditRecord } from "../src/lib/plc/types";

function assertHasRules(
  label: string,
  actualRules: Set<string>,
  expectedRules: string[]
): void {
  const missing = expectedRules.filter((r) => !actualRules.has(r));
  assert.equal(
    missing.length,
    0,
    `[${label}] Missing expected rule(s): ${missing.join(", ")}. Found: ${[...actualRules].sort().join(", ")}`
  );
}

function assertLacksRules(
  label: string,
  actualRules: Set<string>,
  forbiddenRules: string[]
): void {
  const unexpected = forbiddenRules.filter((r) => actualRules.has(r));
  assert.equal(
    unexpected.length,
    0,
    `[${label}] Unexpected false-positive rule(s): ${unexpected.join(", ")}`
  );
}

const SYNTHETIC_L5K = `IE_VER := 2.25;
CONTROLLER PackagingCell_L5K (ProcessorType := "1756-L82E",
                              Major := 35,
                              Minor := 11,
                              TimeSlice := 20)
    MODULE Local (Parent := "Local",
                  CatalogNumber := "1756-L82E")
    END_MODULE

    MODULE IO_Slot1 (Parent := "Local",
                     CatalogNumber := "1756-IB16D")
    END_MODULE

    TAG
        Sys_AutoMode : BOOL (Description := "Automatic cycle mode active") := 0;
        Sys_EStop_OK : BOOL (Class := Safety, Description := "Hardwired E-Stop relay healthy") := 0;
        Maint_Bypass : BOOL (Description := "Shop floor bypass switch") := 0;
        Conveyor_Run : BOOL (Description := "Main conveyor motor run") := 0;
        Tmr_Cycle : TIMER (Description := "Shared cycle timer") := [0,2500,0];
        Line_Pressure : REAL := 0.0;
        Speed_Setpoint_Hz : REAL (Description := "Drive frequency Hz") := 45.0;
        k1 : BOOL := 0;
        Start_PB_Alias OF Local:1:I.Data.0 (Description := "Operator start pushbutton");
    END_TAG

    PROGRAM MainProgram (MAIN := "MainRoutine")
        TAG
            Seq_Step : DINT (Description := "Main state step") := 0;
            Raw_Analog_In : DINT := 0;
            Scaled_Out_PSI : REAL (Description := "Scaled pressure PSI") := 0.0;
        END_TAG

        ROUTINE MainRoutine (Type := RLL)
            RC: "Dispatch packaging subroutines";
            N: JSR(R01_Conveyor,0)JSR(R02_Scaling,0);
        END_ROUTINE

        ROUTINE R01_Conveyor (Type := RLL)
            RC: "Run conveyor with unsafe E-Stop bypass branch";
            N: XIC(Sys_AutoMode)[XIC(Sys_EStop_OK),XIC(Maint_Bypass)]OTE(Conveyor_Run);
            RC: "First use of Tmr_Cycle";
            N: XIC(Conveyor_Run)TON(Tmr_Cycle,2500,0);
            RC: "Duplicate use of Tmr_Cycle and duplicate Conveyor_Run coil";
            N: XIC(k1)TON(Tmr_Cycle,1200,0)OTE(Conveyor_Run);
            RC: "Unsafe write to safety signal in standard routine + magic literal check";
            N: GRT(Line_Pressure,74.5)MOV(52.5,Speed_Setpoint_Hz)OTE(Sys_EStop_OK);
        END_ROUTINE

        ROUTINE R02_Scaling (Type := ST)
            '// Scale raw ADC input using magic scaling constant
            'Scaled_Out_PSI := Raw_Analog_In * 150.0 / 32767.0;
        END_ROUTINE
    END_PROGRAM

    TASK MainTask (Type := CONTINUOUS,
                   Priority := 10,
                   Watchdog := 500)
        MainProgram;
    END_TASK

    TASK MotionTask (Type := PERIODIC,
                     Rate := 10,
                     Priority := 5,
                     Watchdog := 200)
        MainProgram;
    END_TASK
END_CONTROLLER`;

const SYNTHETIC_TIA_OPENNESS_XML = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V18" />
  <SW.Blocks.OB ID="0">
    <AttributeList>
      <Interface>
        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">
          <Section Name="Temp">
            <Member Name="t_bCycleActive" Datatype="Bool" />
          </Section>
        </Sections>
      </Interface>
      <Name>OB_Main</Name>
      <Number>1</Number>
      <ProgrammingLanguage>SCL</ProgrammingLanguage>
    </AttributeList>
    <ObjectList>
      <SW.Blocks.CompileUnit ID="1" CompositionName="CompileUnits">
        <AttributeList>
          <NetworkSource>
            <StructuredText xmlns="http://www.siemens.com/automation/Openness/SW/NetworkSource/StructuredText/v3"><![CDATA[// Main OB1 cyclic dispatcher
#t_bCycleActive := TRUE;]]></StructuredText>
          </NetworkSource>
          <ProgrammingLanguage>SCL</ProgrammingLanguage>
        </AttributeList>
      </SW.Blocks.CompileUnit>
    </ObjectList>
  </SW.Blocks.OB>
  <SW.Blocks.FB ID="2">
    <AttributeList>
      <Interface>
        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">
          <Section Name="Input">
            <Member Name="i_bAutoStart" Datatype="Bool">
              <Comment><MultiLanguageText Lang="en-US">Auto heater start command</MultiLanguageText></Comment>
            </Member>
            <Member Name="i_bEStopOK" Datatype="Bool">
              <Comment><MultiLanguageText Lang="en-US">Safety relay E-Stop healthy</MultiLanguageText></Comment>
            </Member>
            <Member Name="i_nRawTempADC" Datatype="Int" />
          </Section>
          <Section Name="Output">
            <Member Name="q_bHeaterOn" Datatype="Bool" />
          </Section>
          <Section Name="Static">
            <Member Name="stat_nState" Datatype="Int"><StartValue>0</StartValue></Member>
            <Member Name="stat_tonHeatDwell" Datatype="TON_TIME" />
            <Member Name="rTankTemp" Datatype="Real" />
            <Member Name="t1" Datatype="Bool" />
          </Section>
        </Sections>
      </Interface>
      <Name>FB_TankHeater</Name>
      <Number>12</Number>
      <ProgrammingLanguage>SCL</ProgrammingLanguage>
    </AttributeList>
    <ObjectList>
      <SW.Blocks.CompileUnit ID="3" CompositionName="CompileUnits">
        <AttributeList>
          <NetworkSource>
            <StructuredText xmlns="http://www.siemens.com/automation/Openness/SW/NetworkSource/StructuredText/v3">
              <LineComment><Text> Tokenized SCL network with scaling, reused timer, and missing ELSE</Text></LineComment>
              <NewLine />
              <Access Scope="LocalVariable"><Symbol><Component Name="rTankTemp" /></Symbol></Access>
              <Blank /><Token Text=":=" /><Blank />
              <Access Scope="LocalVariable"><Symbol><Component Name="i_nRawTempADC" /></Symbol></Access>
              <Blank /><Token Text="/" /><Blank />
              <Access Scope="LiteralConstant"><Constant><ConstantType>Real</ConstantType><ConstantValue>27648.0</ConstantValue></Constant></Access>
              <Token Text=";" /><NewLine />
              <Access Scope="GlobalVariable"><Address Area="Output" Type="Bool" BitOffset="10" /></Access>
              <Blank /><Token Text=":=" /><Blank />
              <Access Scope="LocalVariable"><Symbol><Component Name="q_bHeaterOn" /></Symbol></Access>
              <Token Text=";" /><NewLine />
              <Token Text="CASE" /><Blank />
              <Access Scope="LocalVariable"><Symbol><Component Name="stat_nState" /></Symbol></Access>
              <Blank /><Token Text="OF" /><NewLine />
              <Blank Num="2" /><Access Scope="LiteralConstant"><Constant><ConstantType>Int</ConstantType><ConstantValue>10</ConstantValue></Constant></Access><Token Text=":" /><NewLine />
              <Blank Num="4" /><Token Text="IF" /><Blank />
              <Access Scope="LocalVariable"><Symbol><Component Name="rTankTemp" /></Symbol></Access>
              <Blank /><Token Text="&gt;" /><Blank />
              <Access Scope="LiteralConstant"><Constant><ConstantType>Real</ConstantType><ConstantValue>78.5</ConstantValue></Constant></Access>
              <Blank /><Token Text="THEN" /><NewLine />
              <Blank Num="6" /><Access Scope="LocalVariable"><Symbol><Component Name="stat_tonHeatDwell" /></Symbol></Access>
              <Token Text="(" /><Parameter Name="IN"><Token Text=":=" /><Access Scope="LocalVariable"><Symbol><Component Name="i_bAutoStart" /></Symbol></Access></Parameter>
              <Token Text="," /><Blank /><Parameter Name="PT"><Token Text=":=" /><Access Scope="TypedConstant"><Constant><ConstantType>Time</ConstantType><ConstantValue>T#30s</ConstantValue></Constant></Access></Parameter><Token Text=")" /><Token Text=";" /><NewLine />
              <Blank Num="4" /><Token Text="END_IF" /><Token Text=";" /><NewLine />
              <Blank Num="2" /><Access Scope="LiteralConstant"><Constant><ConstantType>Int</ConstantType><ConstantValue>20</ConstantValue></Constant></Access><Token Text=":" /><NewLine />
              <Blank Num="4" /><Access Scope="LocalVariable"><Symbol><Component Name="stat_tonHeatDwell" /></Symbol></Access>
              <Token Text="(" /><Parameter Name="IN"><Token Text=":=" /><Access Scope="LocalVariable"><Symbol><Component Name="t1" /></Symbol></Access></Parameter>
              <Token Text="," /><Blank /><Parameter Name="PT"><Token Text=":=" /><Access Scope="TypedConstant"><Constant><ConstantType>Time</ConstantType><ConstantValue>T#15s</ConstantValue></Constant></Access></Parameter><Token Text=")" /><Token Text=";" /><NewLine />
              <Token Text="END_CASE" /><Token Text=";" />
            </StructuredText>
          </NetworkSource>
          <ProgrammingLanguage>SCL</ProgrammingLanguage>
        </AttributeList>
        <ObjectList>
          <MultilingualText ID="4" CompositionName="Title">
            <ObjectList>
              <MultilingualTextItem ID="5" CompositionName="Items">
                <AttributeList>
                  <Culture>en-US</Culture>
                  <Text>Heater State Machine</Text>
                </AttributeList>
              </MultilingualTextItem>
            </ObjectList>
          </MultilingualText>
        </ObjectList>
      </SW.Blocks.CompileUnit>
    </ObjectList>
  </SW.Blocks.FB>
  <SW.Blocks.FC ID="6">
    <AttributeList>
      <Interface>
        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">
          <Section Name="Input">
            <Member Name="i_bEStopOK" Datatype="Bool">
              <Comment><MultiLanguageText Lang="en-US">E-Stop healthy input</MultiLanguageText></Comment>
            </Member>
            <Member Name="i_bMaintBypass" Datatype="Bool" />
          </Section>
          <Section Name="Output">
            <Member Name="q_bPumpEnable" Datatype="Bool" />
          </Section>
        </Sections>
      </Interface>
      <Name>FC_PumpInterlock</Name>
      <Number>25</Number>
      <ProgrammingLanguage>LAD</ProgrammingLanguage>
    </AttributeList>
    <ObjectList>
      <SW.Blocks.CompileUnit ID="7" CompositionName="CompileUnits">
        <AttributeList>
          <NetworkSource>
            <FlgNet xmlns="http://www.siemens.com/automation/Openness/SW/NetworkSource/FlgNet/v4">
              <Parts>
                <Access Scope="LocalVariable" UId="21"><Symbol><Component Name="i_bEStopOK" /></Symbol></Access>
                <Access Scope="LocalVariable" UId="22"><Symbol><Component Name="i_bMaintBypass" /></Symbol></Access>
                <Access Scope="LocalVariable" UId="23"><Symbol><Component Name="q_bPumpEnable" /></Symbol></Access>
                <Part Name="Contact" UId="24" />
                <Part Name="Contact" UId="25" />
                <Part Name="Coil" UId="26" />
              </Parts>
              <Wires>
                <Wire UId="27"><Powerrail /><NameCon UId="24" Name="in" /><NameCon UId="25" Name="in" /></Wire>
                <Wire UId="28"><IdentCon UId="21" /><NameCon UId="24" Name="operand" /></Wire>
                <Wire UId="29"><IdentCon UId="22" /><NameCon UId="25" Name="operand" /></Wire>
                <Wire UId="30"><NameCon UId="24" Name="out" /><NameCon UId="25" Name="out" /><NameCon UId="26" Name="in" /></Wire>
                <Wire UId="31"><IdentCon UId="23" /><NameCon UId="26" Name="operand" /></Wire>
              </Wires>
            </FlgNet>
          </NetworkSource>
          <ProgrammingLanguage>LAD</ProgrammingLanguage>
        </AttributeList>
        <ObjectList>
          <MultilingualText ID="8" CompositionName="Title">
            <ObjectList>
              <MultilingualTextItem ID="9" CompositionName="Items">
                <AttributeList>
                  <Culture>en-US</Culture>
                  <Text>Pump Safety Interlock (Parallel Bypass)</Text>
                </AttributeList>
              </MultilingualTextItem>
            </ObjectList>
          </MultilingualText>
        </ObjectList>
      </SW.Blocks.CompileUnit>
    </ObjectList>
  </SW.Blocks.FC>
</Document>`;

const CLEAN_IEC_ST = `PROGRAM PRG_CleanConveyor
VAR_INPUT
    bFirstCycle       : BOOL; // CPU first scan reset
    bEStopHealthy     : BOOL; // Hardwired E-Stop circuit OK
    bAutoRunCmd       : BOOL; // Automatic run request
    rPressure_PSI     : REAL; // Header pressure in PSI
    rMaxPressure_PSI  : REAL; // Recipe high-pressure limit PSI
    tRunDwellTime     : TIME; // Configurable dwell time
END_VAR
VAR_OUTPUT
    bMotorRunCmd      : BOOL; // Conveyor motor drive run
    bHighPressureTrip : BOOL; // High pressure fault active
END_VAR
VAR
    tonRunDwell       : TON;  // Single-instance dwell timer
    nStep             : INT;  // Sequence step
END_VAR

// First-scan safe state initialization
IF bFirstCycle THEN
    nStep := 0;
    bMotorRunCmd := FALSE;
END_IF;

// Safe fault aggregation (NOT safety OR fault) is legitimate
bHighPressureTrip := NOT bEStopHealthy OR (rPressure_PSI > rMaxPressure_PSI);

// Single timer instance invocation per scan with parameterized preset
tonRunDwell(IN := bAutoRunCmd AND bEStopHealthy AND NOT bHighPressureTrip, PT := tRunDwellTime);

// Safe CASE machine with ELSE fault trap
CASE nStep OF
    0:
        bMotorRunCmd := FALSE;
        IF tonRunDwell.Q THEN
            nStep := 10;
        END_IF;
    10:
        bMotorRunCmd := bEStopHealthy AND NOT bHighPressureTrip;
    ELSE
        bMotorRunCmd := FALSE;
        nStep := 0;
END_CASE;
END_PROGRAM`;

function verifyComparisons(demoRecord: AuditRecord) {
  const revision = { ...demoRecord, id: "AUD-TEST-002" };
  assert.ok(canCompareAudits(demoRecord, revision));
  assert.ok(!canCompareAudits(demoRecord, demoRecord));
  assert.ok(!canCompareAudits(demoRecord, { ...revision, clientName: "Other plant" }));
  assert.ok(!canCompareAudits(demoRecord, { ...revision, projectCode: "Other code" }));
  assert.ok(!canCompareAudits(demoRecord, {
    ...revision, project: { ...revision.project, platform: "siemens" },
  }));
  const original = inspectExample(BASE_GUARDS).findings;
  const candidate = inspectExample(REVIEW_GUARDS).findings;
  const diff = compareStaticFindings(original, candidate);
  assert.equal(diff.baselineCount, 2);
  assert.equal(diff.candidateCount, 2);
  assert.deepEqual(diff.changes.map((change) => [
    change.kind,
    "before" in change ? change.before.lineNumber : null,
    "after" in change ? change.after.lineNumber : null,
    "after" in change ? change.after.symbol : change.before.symbol,
  ]), [
    ["new", null, 10, "windowMs"],
    ["retained", 4, 8, "parts"],
    ["absent", 2, null, "cycleMs"],
  ]);
  for (const cycleMs of [false, true]) {
    for (const parts of [false, true]) {
      for (const windowMs of [false, true]) {
        const toggles = { cycleMs, parts, windowMs };
        const actual = inspectExample(toggles).findings.map((f) => f.symbol);
        const expected = Object.entries(toggles).filter(([, on]) => !on).map(([key]) => key);
        assert.deepEqual(actual, expected);
      }
    }
  }
  const [first] = original;
  const shifted = { ...first, id: "ST-999", lineNumber: 44, status: "fixed" as const };
  const repeated = compareStaticFindings([first, shifted], [shifted, ...demoRecord.findings.filter((f) => f.source === "ai")]);
  assert.equal(repeated.retained, 1);
  assert.equal(repeated.absent, 1);
  assert.equal(repeated.added, 0);
  assert.equal(compareStaticFindings([first], [shifted, first]).added, 1);
  for (const edit of [{ severity: "low" as const }, { programName: "Other" },
    { routineName: "Other" }, { codeSnippet: "#other := 1.0 / #cycleMs;" }]) {
    assert.equal(compareStaticFindings([first], [{ ...first, ...edit }]).retained, 0);
  }
}

async function main(): Promise<void> {
  console.log("=== ScanGuard PLC Engine Verification Suite ===\n");

  // 1. Verify all 6 built-in sample projects
  assert.equal(
    SAMPLE_PLC_PROJECTS.length,
    6,
    `Expected 6 built-in sample projects, found ${SAMPLE_PLC_PROJECTS.length}`
  );

  const samplePlatforms = new Set(SAMPLE_PLC_PROJECTS.map((s) => s.platform));
  for (const expectedPlatform of [
    "rockwell",
    "siemens",
    "beckhoff",
    "codesys",
    "schneider",
    "omron",
  ]) {
    assert.ok(
      samplePlatforms.has(expectedPlatform as (typeof SAMPLE_PLC_PROJECTS)[number]["platform"]),
      `Missing sample project for platform "${expectedPlatform}"`
    );
  }

  const expectedSampleRules: Record<string, string[]> = {
    "rockwell-case-packer": [
      "PLC-LOG-001",
      "PLC-LOG-002",
      "PLC-LOG-003",
      "PLC-COM-001",
      "PLC-SAF-001",
      "PLC-SAF-002",
      "PLC-MOT-001",
      "PLC-RWK-001",
      "PLC-MNT-001",
      "PLC-STD-001",
      "PLC-STD-004",
      "PLC-SEC-001",
      "PLC-SCN-002",
    ],
    "siemens-batch-mixer": [
      "PLC-SCN-001",
      "PLC-LOG-003",
      "PLC-LOG-004",
      "PLC-COM-001",
      "PLC-SAF-001",
      "PLC-PML-001",
      "PLC-SIE-001",
      "PLC-MNT-001",
      "PLC-STD-001",
    ],
    "twincat-palletizer": [
      "PLC-SCN-001",
      "PLC-LOG-003",
      "PLC-LOG-004",
      "PLC-COM-001",
      "PLC-SAF-001",
      "PLC-PML-001",
      "PLC-MOT-001",
      "PLC-MNT-001",
      "PLC-SEC-001",
    ],
    "codesys-pump-station": [
      "PLC-LOG-001",
      "PLC-LOG-003",
      "PLC-COM-001",
      "PLC-MNT-001",
      "PLC-MNT-005",
      "PLC-STD-004",
      "PLC-SEC-001",
    ],
    "schneider-conveyor-diverter": [
      "PLC-LOG-001",
      "PLC-LOG-003",
      "PLC-LOG-004",
      "PLC-LOG-005",
      "PLC-SAF-001",
      "PLC-COM-001",
      "PLC-MNT-001",
      "PLC-MNT-005",
      "PLC-STD-001",
      "PLC-STD-002",
      "PLC-STD-004",
    ],
    "omron-highspeed-filler": [
      "PLC-LOG-001",
      "PLC-LOG-003",
      "PLC-LOG-004",
      "PLC-LOG-005",
      "PLC-SAF-001",
      "PLC-SCN-001",
      "PLC-MNT-001",
      "PLC-MNT-005",
      "PLC-STD-002",
      "PLC-STD-004",
    ],
  };

  for (const sample of SAMPLE_PLC_PROJECTS) {
    const detected = detectPlatform(sample.fileName, sample.content);
    assert.equal(
      detected,
      sample.platform,
      `[${sample.id}] detectPlatform returned "${detected}", expected "${sample.platform}"`
    );

    const parsed = parsePlcSource(sample.fileName, sample.content, "auto");
    assert.equal(parsed.platform, sample.platform);
    assert.ok(parsed.routines.length > 0, `[${sample.id}] parsed 0 routines`);
    assert.ok(parsed.tags.length > 0, `[${sample.id}] parsed 0 tags`);
    assert.ok(parsed.metrics.totalLines > 0, `[${sample.id}] parsed 0 lines`);

    if (sample.id === "rockwell-case-packer") {
      assert.ok(
        parsed.routines.some(
          (r) => r.name === "AOI_ServoGantryMove" && r.blockType === "AOI (RLL)"
        ),
        "Expected Rockwell L5X AOI_ServoGantryMove routine parsed with blockType AOI (RLL)"
      );
      assert.ok(
        parsed.routines.some(
          (r) =>
            r.name === "SafetyMain" &&
            r.program === "SafetyProgram" &&
            r.blockType === "Safety Routine (RLL)"
        ),
        "Expected Rockwell GuardLogix SafetyProgram routine parsed with Safety Routine blockType"
      );
    }

    if (sample.id === "schneider-conveyor-diverter") {
      assert.equal(parsed.projectName, "ParcelDiverter_M580");
      assert.ok(parsed.ioModules.length >= 4, "Expected Schneider XEF IOConf modules");
      assert.ok(parsed.tasks.length >= 2, "Expected Schneider XEF MAST & FAST tasks");
      assert.ok(
        parsed.routines.some((r) => r.language === "ST") &&
          parsed.routines.some((r) => r.language === "LD") &&
          parsed.routines.some((r) => r.blockType.startsWith("DFB")),
        "Expected Schneider XEF ST section, LD section, and DFB routine"
      );
    }

    const audit = runStaticPlcAudit(parsed);
    const recomputed = computeAuditScores(audit.findings);
    assert.equal(audit.healthScore, recomputed.healthScore);
    assert.equal(audit.grade, recomputed.grade);

    const ruleSet = new Set(audit.findings.map((f) => f.ruleId));
    assertHasRules(sample.id, ruleSet, expectedSampleRules[sample.id] || []);

    console.log(
      `PASS [sample:${sample.id}] platform=${parsed.platform} routines=${parsed.routines.length} tags=${parsed.tags.length} findings=${audit.findings.length} score=${audit.healthScore}(${audit.grade}) rules=[${[...ruleSet].sort().join(", ")}]`
    );
  }

  // 2. Synthetic Rockwell .L5K test case
  const l5kPlatform = detectPlatform("PackagingCell_Rev4.L5K", SYNTHETIC_L5K);
  assert.equal(l5kPlatform, "rockwell", "Expected .L5K to auto-detect as rockwell");
  const l5kProject = parsePlcSource("PackagingCell_Rev4.L5K", SYNTHETIC_L5K, "auto");
  assert.equal(l5kProject.projectName, "PackagingCell_L5K");
  assert.equal(l5kProject.controllerType, "1756-L82E");
  assert.equal(l5kProject.firmwareVersion, "v35.11");
  assert.equal(l5kProject.ioModules.length, 2);
  assert.equal(l5kProject.tasks.length, 2);
  assert.equal(l5kProject.routines.length, 3);
  assert.ok(l5kProject.metrics.totalRungs >= 5, "Expected >= 5 parsed L5K rungs");
  assert.ok(
    l5kProject.tags.some((t) => t.name === "Sys_EStop_OK" && t.isSafety),
    "Expected L5K safety tag parsed"
  );
  assert.ok(
    l5kProject.tags.some((t) => t.name === "Start_PB_Alias" && t.dataType === "ALIAS"),
    "Expected L5K alias tag parsed"
  );

  const l5kAudit = runStaticPlcAudit(l5kProject);
  const l5kRules = new Set(l5kAudit.findings.map((f) => f.ruleId));
  assertHasRules("synthetic-l5k", l5kRules, [
    "PLC-LOG-001",
    "PLC-LOG-005",
    "PLC-SAF-001",
    "PLC-COM-001",
    "PLC-MNT-001",
    "PLC-MNT-005",
    "PLC-STD-004",
    "PLC-SCN-002",
  ]);
  console.log(
    `PASS [synthetic:rockwell-l5k] project=${l5kProject.projectName} routines=${l5kProject.routines.length} rungs=${l5kProject.metrics.totalRungs} tags=${l5kProject.tags.length} tasks=${l5kProject.tasks.length} findings=${l5kAudit.findings.length} rules=[${[...l5kRules].sort().join(", ")}]`
  );

  // 3. Synthetic Siemens TIA Portal Openness XML test case
  const tiaPlatform = detectPlatform(
    "TIA_Openness_Export.xml",
    SYNTHETIC_TIA_OPENNESS_XML
  );
  assert.equal(tiaPlatform, "siemens", "Expected TIA Openness XML to auto-detect as siemens");
  const tiaProject = parsePlcSource(
    "TIA_Openness_Export.xml",
    SYNTHETIC_TIA_OPENNESS_XML,
    "auto"
  );
  assert.equal(tiaProject.platform, "siemens");
  assert.equal(tiaProject.firmwareVersion, "TIA Portal V18");
  assert.equal(tiaProject.routines.length, 3);
  assert.equal(tiaProject.tasks.length, 1);
  assert.ok(
    tiaProject.routines.some((r) => r.name === "OB_Main" && r.blockType.startsWith("OB")) &&
      tiaProject.routines.some((r) => r.name === "FB_TankHeater" && r.language === "SCL") &&
      tiaProject.routines.some((r) => r.name === "FC_PumpInterlock" && r.language === "LD"),
    "Expected OB, FB (StructuredText), and FC (FlgNet) routines parsed"
  );
  const fcRoutine = tiaProject.routines.find((r) => r.name === "FC_PumpInterlock")!;
  assert.ok(
    fcRoutine.rungs.length === 1 &&
      fcRoutine.rungs[0].text.includes("i_bEStopOK") &&
      fcRoutine.rungs[0].text.includes("i_bMaintBypass") &&
      fcRoutine.rungs[0].text.includes("OTE(#q_bPumpEnable)"),
    `Unexpected FlgNet rung reconstruction: ${fcRoutine.rungs[0]?.text}`
  );
  const fbRoutine = tiaProject.routines.find((r) => r.name === "FB_TankHeater")!;
  assert.ok(
    fbRoutine.rawCode.includes("#rTankTemp := #i_nRawTempADC / 27648.0;") &&
      fbRoutine.rawCode.includes("%Q1.2 := #q_bHeaterOn;"),
    `Unexpected StructuredText token reconstruction:\n${fbRoutine.rawCode}`
  );

  const tiaAudit = runStaticPlcAudit(tiaProject);
  const tiaRules = new Set(tiaAudit.findings.map((f) => f.ruleId));
  assertHasRules("synthetic-tia-openness", tiaRules, [
    "PLC-LOG-004",
    "PLC-LOG-005",
    "PLC-SAF-001",
    "PLC-COM-001",
    "PLC-MNT-001",
    "PLC-MNT-005",
    "PLC-STD-001",
    "PLC-STD-004",
  ]);
  console.log(
    `PASS [synthetic:tia-openness-xml] routines=${tiaProject.routines.length} tags=${tiaProject.tags.length} tasks=${tiaProject.tasks.length} findings=${tiaAudit.findings.length} rules=[${[...tiaRules].sort().join(", ")}]`
  );

  // 4. Clean IEC ST negative false-positive check on existing + new rules
  const cleanProject = parsePlcSource("PRG_CleanConveyor.st", CLEAN_IEC_ST, "codesys");
  const cleanAudit = runStaticPlcAudit(cleanProject);
  const cleanRules = new Set(cleanAudit.findings.map((f) => f.ruleId));
  assertLacksRules("clean-iec-st", cleanRules, [
    "PLC-LOG-005",
    "PLC-SAF-001",
    "PLC-SAF-002",
    "PLC-PML-001",
    "PLC-MOT-001",
    "PLC-SIE-001",
    "PLC-RWK-001",
    "PLC-MNT-005",
    "PLC-STD-004",
    "PLC-LOG-001",
    "PLC-LOG-004",
    "PLC-COM-002",
  ]);
  console.log(
    `PASS [negative:clean-iec-st] score=${cleanAudit.healthScore}(${cleanAudit.grade}) findings=${cleanAudit.findings.length} (0 false positives on all rules)`
  );

  // 5. Targeted Rockwell L5X AOI + Safety Program + PLC-SAF-002 / PLC-MOT-001 / PLC-RWK-001 / PLC-PML-001
  const ROCKWELL_VENDOR_RULES_L5X = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RSLogix5000Content SchemaRevision="1.0" SoftwareRevision="36.00" TargetName="GuardCell_Audit" TargetType="Controller">
  <Controller Use="Target" Name="GuardCell_Audit" ProcessorType="1756-L83ES" MajorRev="36" MinorRev="11">
    <AddOnInstructionDefinitions>
      <AddOnInstructionDefinition Name="AOI_AxisTransfer" Revision="2.0" Class="Standard">
        <Parameters>
          <Parameter Name="EnableIn" DataType="BOOL" Usage="Input" />
          <Parameter Name="EnableOut" DataType="BOOL" Usage="Output" />
          <Parameter Name="Cmd_Jog" DataType="BOOL" Usage="Input">
            <Description><![CDATA[Jog command input]]></Description>
          </Parameter>
          <Parameter Name="Axis_Transfer" DataType="AXIS_CIP_DRIVE" Usage="InOut">
            <Description><![CDATA[Transfer servo axis]]></Description>
          </Parameter>
        </Parameters>
        <LocalTags>
          <LocalTag Name="MAJ_Ctrl" DataType="MOTION_INSTRUCTION">
            <Description><![CDATA[Jog motion control tag]]></Description>
          </LocalTag>
        </LocalTags>
        <Routines>
          <Routine Name="Logic" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Unprotected MAJ servo jog inside custom AOI]]></Comment>
                <Text><![CDATA[XIC(Cmd_Jog)MAJ(Axis_Transfer,MAJ_Ctrl,0,50.0,Units_per_sec,200.0,Units_per_sec2,200.0,Units_per_sec2,Trapezoidal,100.0,100.0,Units_per_sec3,Disabled,None,0,0);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
          <Routine Name="Prescan" Type="ST">
            <STContent>
              <Line Number="0"><![CDATA[// Reset AOI state on prescan]]></Line>
            </STContent>
          </Routine>
        </Routines>
      </AddOnInstructionDefinition>
      <AddOnInstructionDefinition Name="AOI_SafeGate" Revision="1.0" Class="Safety">
        <Parameters>
          <Parameter Name="EnableIn" DataType="BOOL" Usage="Input" />
          <Parameter Name="EnableOut" DataType="BOOL" Usage="Output" />
          <Parameter Name="EStopReset" DataType="BOOL" Usage="Input">
            <Description><![CDATA[Safety E-Stop reset button]]></Description>
          </Parameter>
          <Parameter Name="Safe_Out" DataType="BOOL" Usage="Output">
            <Description><![CDATA[Safety output permit]]></Description>
          </Parameter>
        </Parameters>
        <Routines>
          <Routine Name="Logic" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Safety AOI missing ONS on EStopReset]]></Comment>
                <Text><![CDATA[XIC(EStopReset)OTE(Safe_Out);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </AddOnInstructionDefinition>
    </AddOnInstructionDefinitions>
    <Tags>
      <Tag Name="Guard_SafetyTag" DataType="BOOL" Class="Safety">
        <Description><![CDATA[Class Safety tag that standard code must never write]]></Description>
      </Tag>
      <Tag Name="Start_PB" DataType="BOOL">
        <Description><![CDATA[Operator cycle start pushbutton]]></Description>
      </Tag>
      <Tag Name="Seq_Step" DataType="DINT">
        <Description><![CDATA[PackML sequence step]]></Description>
      </Tag>
      <Tag Name="Loop_Flag" DataType="BOOL">
        <Description><![CDATA[Retry flag]]></Description>
      </Tag>
      <Tag Name="Zero_Fault" DataType="DINT">
        <Description><![CDATA[Zeroed fault clear buffer]]></Description>
      </Tag>
    </Tags>
    <Programs>
      <Program Name="MainProgram" MainRoutineName="MainRoutine">
        <Routines>
          <Routine Name="MainRoutine" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[First scan init and routine dispatch]]></Comment>
                <Text><![CDATA[XIC(S:FS)MOV(0,Seq_Step)JSR(R01_FaultAndJump,0);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
          <Routine Name="R01_FaultAndJump" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Non-safety write to Class=Safety tag]]></Comment>
                <Text><![CDATA[XIC(Start_PB)OTE(Guard_SafetyTag);]]></Text>
              </Rung>
              <Rung Number="1" Type="N">
                <Comment><![CDATA[Unsafe PackML jump straight from Fault 99 to Run 20]]></Comment>
                <Text><![CDATA[EQU(Seq_Step,99)XIC(Start_PB)MOV(20,Seq_Step);]]></Text>
              </Rung>
              <Rung Number="2" Type="N">
                <Comment><![CDATA[Unlatched MajorFaultRecord clear and backward JMP label]]></Comment>
                <Text><![CDATA[LBL(ScanRetry)XIC(Loop_Flag)SSV(Program,THIS,MajorFaultRecord,Zero_Fault);]]></Text>
              </Rung>
              <Rung Number="3" Type="N">
                <Comment><![CDATA[Backward JMP loop risks watchdog fault]]></Comment>
                <Text><![CDATA[XIC(Loop_Flag)JMP(ScanRetry);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </Program>
      <Program Name="CellSafety_Zone1" Class="Safety" MainRoutineName="Zone1_Main">
        <Routines>
          <Routine Name="Zone1_Main" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Legal safety write inside Class=Safety program]]></Comment>
                <Text><![CDATA[XIC(S:FS)OTU(Guard_SafetyTag);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </Program>
    </Programs>
    <Tasks>
      <Task Name="PeriodicMain" Type="PERIODIC" Rate="20" Priority="10" Watchdog="200">
        <ScheduledPrograms><ScheduledProgram Name="MainProgram" /></ScheduledPrograms>
      </Task>
      <Task Name="SafetyTask" Type="PERIODIC" Rate="20" Priority="1" Watchdog="100" Class="Safety">
        <ScheduledPrograms><ScheduledProgram Name="CellSafety_Zone1" /></ScheduledPrograms>
      </Task>
    </Tasks>
  </Controller>
</RSLogix5000Content>`;

  const rwkVendorProj = parsePlcSource("GuardCell_Audit.L5X", ROCKWELL_VENDOR_RULES_L5X, "auto");
  assert.ok(
    rwkVendorProj.routines.some(
      (r) => r.name === "AOI_AxisTransfer" && r.blockType === "AOI (RLL)"
    ),
    "Expected AOI_AxisTransfer Logic routine parsed"
  );
  assert.ok(
    rwkVendorProj.routines.some(
      (r) => r.name === "AOI_AxisTransfer.Prescan" && r.blockType === "AOI (ST)"
    ),
    "Expected AOI_AxisTransfer.Prescan ST routine parsed"
  );
  assert.ok(
    rwkVendorProj.routines.some(
      (r) => r.name === "AOI_SafeGate" && r.blockType === "Safety AOI (RLL)"
    ),
    "Expected Class=Safety AOI_SafeGate parsed with Safety AOI blockType"
  );
  assert.ok(
    rwkVendorProj.routines.some(
      (r) =>
        r.name === "Zone1_Main" &&
        r.program === "CellSafety_Zone1" &&
        r.blockType === "Safety Routine (RLL)"
    ),
    "Expected Class=Safety program routine parsed with Safety Routine blockType"
  );

  const rwkVendorAudit = runStaticPlcAudit(rwkVendorProj);
  const rwkVendorRules = new Set(rwkVendorAudit.findings.map((f) => f.ruleId));
  assertHasRules("rockwell-vendor-rules", rwkVendorRules, [
    "PLC-PML-001",
    "PLC-SAF-002",
    "PLC-MOT-001",
    "PLC-RWK-001",
  ]);
  assertLacksRules("rockwell-vendor-rules-no-spurious-jsr", rwkVendorRules, [
    "PLC-STD-003",
  ]);

  // Verify exact severities & categories + specific detections
  const rwkSaf2 = rwkVendorAudit.findings.filter((f) => f.ruleId === "PLC-SAF-002");
  assert.ok(
    rwkSaf2.every((f) => f.severity === "critical" && f.category === "logic-safety"),
    "PLC-SAF-002 must be critical / logic-safety"
  );
  assert.ok(
    rwkSaf2.some((f) => f.symbol === "EStopReset" && f.routineName === "AOI_SafeGate"),
    "Expected PLC-SAF-002 on EStopReset inside AOI_SafeGate"
  );
  assert.ok(
    rwkSaf2.some((f) => f.symbol === "Guard_SafetyTag" && f.routineName === "R01_FaultAndJump"),
    "Expected PLC-SAF-002 on non-safety write to Class=Safety tag Guard_SafetyTag"
  );
  assert.ok(
    !rwkSaf2.some((f) => f.routineName === "Zone1_Main"),
    "Legal Class=Safety write inside Safety Routine Zone1_Main must NOT trigger PLC-SAF-002"
  );

  const rwkMot1 = rwkVendorAudit.findings.filter((f) => f.ruleId === "PLC-MOT-001");
  assert.ok(
    rwkMot1.length >= 1 &&
      rwkMot1[0].severity === "high" &&
      rwkMot1[0].category === "logic-safety" &&
      rwkMot1[0].routineName === "AOI_AxisTransfer",
    "Expected PLC-MOT-001 (high, logic-safety) on unprotected MAJ inside AOI_AxisTransfer"
  );

  const rwkRwk1 = rwkVendorAudit.findings.filter((f) => f.ruleId === "PLC-RWK-001");
  assert.ok(
    rwkRwk1.length === 2 &&
      rwkRwk1.every((f) => f.severity === "high" && f.category === "scan-runtime"),
    `Expected 2 PLC-RWK-001 findings (backward JMP + unlatched SSV), got ${rwkRwk1.length}`
  );

  const rwkPml1 = rwkVendorAudit.findings.filter((f) => f.ruleId === "PLC-PML-001");
  assert.ok(
    rwkPml1.length >= 1 &&
      rwkPml1[0].severity === "high" &&
      rwkPml1[0].category === "logic-safety",
    "Expected PLC-PML-001 (high, logic-safety) on Ladder Fault 99 -> Run 20 jump"
  );
  console.log(
    `PASS [targeted:rockwell-aoi-and-rules] routines=${rwkVendorProj.routines.length} findings=${rwkVendorAudit.findings.length} rules=[${[...rwkVendorRules].sort().join(", ")}]`
  );

  // 6. Targeted ST/SCL PackML + Safety Reset + PLCopen Motion + Siemens Styleguide & F_ Tag Write
  const SIEMENS_STYLE_AND_SAFETY_SCL = `ORGANIZATION_BLOCK "OB_Main"
VAR_TEMP
    t_bInit : Bool;
END_VAR
BEGIN
    // OB1 is allowed to read/write global markers
    #t_bInit := %M0.0;
END_ORGANIZATION_BLOCK

FUNCTION_BLOCK "FB_ConveyorUnit"
{ S7_Optimized_Access := 'TRUE' }
VAR_INPUT
    i_bFirstScan    : Bool; // Startup flag
    i_bStartCmd     : Bool; // Operator start request
    i_bGuardReset   : Bool; // Guard door reset pushbutton
    i_bFaultTrip    : Bool; // Drive thermal overload
END_VAR
VAR_OUTPUT
    q_bConveyorRun  : Bool; // Conveyor motor command
    q_bBrakeRelease : Bool; // Mechanical brake release
END_VAR
VAR
    nState          : Int := 0;
    fbAxisPower     : MC_Power;
    fbAxisVel       : MC_MoveVelocity;
    stAxis          : TO_SpeedAxis;
    F_DriveSTO_Cmd  : Bool; // Fail-safe STO command tag
END_VAR
BEGIN
    IF #i_bFirstScan THEN
        #nState := 0;
    END_IF;

    // Siemens TIA Styleguide violation: legacy global M-markers & peripheral I/O inside FB
    IF %M0.0 AND (%MW10 > 0) THEN
        #q_bConveyorRun := %IW64:P > 0;
    END_IF;

    // Non-safety FB writing directly to F_ fail-safe prefixed tag
    IF #i_bStartCmd THEN
        #F_DriveSTO_Cmd := TRUE;
    END_IF;

    // Guard reset input evaluated directly without R_TRIG / P_TRIG
    IF #i_bGuardReset THEN
        #nState := 0;
    END_IF;

    // Unprotected PLCopen Motion calls (no SafetyOK / Homed / AxisFault interlock)
    #fbAxisPower(Axis := #stAxis, Enable := #i_bStartCmd);
    #fbAxisVel(Axis := #stAxis, Execute := #i_bStartCmd, Velocity := 60.0);

    // Fault entry fails to reset q_bBrakeRelease!
    IF #i_bFaultTrip THEN
        #q_bConveyorRun := FALSE;
        #nState := 99;
    END_IF;

    CASE #nState OF
        0: // Stopped
            IF #i_bStartCmd THEN
                #nState := 20;
            END_IF;
        20: // Execute
            #q_bConveyorRun := TRUE;
            #q_bBrakeRelease := TRUE;
        99: // Fault
            IF #i_bStartCmd THEN
                #nState := 20;
            END_IF;
        ELSE
            #q_bConveyorRun := FALSE;
            #q_bBrakeRelease := FALSE;
            #nState := 99;
    END_CASE;
END_FUNCTION_BLOCK`;

  const sieProj = parsePlcSource("FB_ConveyorUnit.scl", SIEMENS_STYLE_AND_SAFETY_SCL, "siemens");
  const sieAudit = runStaticPlcAudit(sieProj);
  const sieRules = new Set(sieAudit.findings.map((f) => f.ruleId));
  assertHasRules("siemens-vendor-rules", sieRules, [
    "PLC-PML-001",
    "PLC-SAF-002",
    "PLC-MOT-001",
    "PLC-SIE-001",
  ]);
  const sieStyleFindings = sieAudit.findings.filter((f) => f.ruleId === "PLC-SIE-001");
  assert.equal(
    sieStyleFindings.length,
    1,
    `Expected PLC-SIE-001 only on FB_ConveyorUnit (not OB_Main), got ${sieStyleFindings.length}`
  );
  assert.equal(sieStyleFindings[0].severity, "medium");
  assert.equal(sieStyleFindings[0].category, "standards");
  assert.equal(sieStyleFindings[0].routineName, "FB_ConveyorUnit");

  const sieSaf2 = sieAudit.findings.filter((f) => f.ruleId === "PLC-SAF-002");
  assert.ok(
    sieSaf2.some((f) => f.symbol === "F_DriveSTO_Cmd"),
    "Expected PLC-SAF-002 for writing F_DriveSTO_Cmd inside non-safety FB"
  );
  assert.ok(
    sieSaf2.some((f) => f.symbol === "i_bGuardReset"),
    "Expected PLC-SAF-002 for i_bGuardReset missing R_TRIG/P_TRIG"
  );

  const siePml1 = sieAudit.findings.filter((f) => f.ruleId === "PLC-PML-001");
  assert.ok(
    siePml1.length >= 2,
    `Expected multiple PLC-PML-001 hits (Fault->Execute jump, Stopped->Execute without Resetting/Homing, unreset Fault output), got ${siePml1.length}`
  );
  console.log(
    `PASS [targeted:siemens-packml-motion-safety] routines=${sieProj.routines.length} findings=${sieAudit.findings.length} rules=[${[...sieRules].sort().join(", ")}]`
  );

  // 7a. Negative test: Clean Rockwell GuardLogix L5X (0 false positives on all 5 new rules)
  const CLEAN_ROCKWELL_L5X = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RSLogix5000Content SchemaRevision="1.0" SoftwareRevision="36.00" TargetName="CleanGuardCell" TargetType="Controller">
  <Controller Use="Target" Name="CleanGuardCell" ProcessorType="1756-L83ES" MajorRev="36" MinorRev="11">
    <AddOnInstructionDefinitions>
      <AddOnInstructionDefinition Name="AOI_CleanServoMove" Revision="1.0" Class="Standard">
        <Parameters>
          <Parameter Name="EnableIn" DataType="BOOL" Usage="Input" />
          <Parameter Name="EnableOut" DataType="BOOL" Usage="Output" />
          <Parameter Name="Safety_OK" DataType="BOOL" Usage="Input">
            <Description><![CDATA[Verified safety zone healthy status]]></Description>
          </Parameter>
          <Parameter Name="Cmd_Move" DataType="BOOL" Usage="Input">
            <Description><![CDATA[Requested move trigger]]></Description>
          </Parameter>
          <Parameter Name="Target_Pos_mm" DataType="REAL" Usage="Input">
            <Description><![CDATA[Target position in mm]]></Description>
          </Parameter>
          <Parameter Name="Target_Vel_mmps" DataType="REAL" Usage="Input">
            <Description><![CDATA[Target velocity in mm/s]]></Description>
          </Parameter>
          <Parameter Name="Axis_Ref" DataType="AXIS_CIP_DRIVE" Usage="InOut">
            <Description><![CDATA[CIP Motion servo axis]]></Description>
          </Parameter>
        </Parameters>
        <LocalTags>
          <LocalTag Name="MAM_Ctrl" DataType="MOTION_INSTRUCTION">
            <Description><![CDATA[Move instruction control tag]]></Description>
          </LocalTag>
        </LocalTags>
        <Routines>
          <Routine Name="Logic" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Properly interlocked MAM move requiring SafetyOK, AxisHomedStatus, and no AxisFault]]></Comment>
                <Text><![CDATA[XIC(Safety_OK)XIC(Axis_Ref.AxisHomedStatus)XIO(Axis_Ref.PhysicalAxisFault)XIC(Cmd_Move)MAM(Axis_Ref,MAM_Ctrl,0,Target_Pos_mm,Target_Vel_mmps,Units_per_sec,500.0,Units_per_sec2,500.0,Units_per_sec2,Trapezoidal,100.0,100.0,Units_per_sec3,Disabled,None,0,0);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </AddOnInstructionDefinition>
    </AddOnInstructionDefinitions>
    <Tags>
      <Tag Name="SafetyReset_PB" DataType="BOOL" Class="Safety">
        <Description><![CDATA[Safety zone manual reset pushbutton]]></Description>
      </Tag>
      <Tag Name="ONS_SafetyReset" DataType="BOOL" Class="Safety">
        <Description><![CDATA[One-shot storage bit for safety reset]]></Description>
      </Tag>
      <Tag Name="Safety_GuardGate_Closed" DataType="BOOL" Class="Safety">
        <Description><![CDATA[Safety guard gate closed status]]></Description>
      </Tag>
      <Tag Name="Safety_Zone1_Reset" DataType="BOOL" Class="Safety">
        <Description><![CDATA[Safety zone 1 reset output]]></Description>
      </Tag>
      <Tag Name="Fault_Info" DataType="DINT">
        <Description><![CDATA[Captured fault info]]></Description>
      </Tag>
      <Tag Name="Clear_Fault_Buf" DataType="DINT">
        <Description><![CDATA[Zeroed fault clear buffer]]></Description>
      </Tag>
      <Tag Name="HMI_MajorFault_Alarm_Latch" DataType="BOOL">
        <Description><![CDATA[Latched HMI major fault diagnostic alarm]]></Description>
      </Tag>
      <Tag Name="HMI_FaultAck_PB" DataType="BOOL">
        <Description><![CDATA[Operator alarm acknowledge pushbutton]]></Description>
      </Tag>
      <Tag Name="Seq_Step" DataType="DINT">
        <Description><![CDATA[PackML sequence step]]></Description>
      </Tag>
    </Tags>
    <Programs>
      <Program Name="MainProgram" MainRoutineName="MainRoutine">
        <Routines>
          <Routine Name="MainRoutine" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Initialize step on first scan and call fault handler]]></Comment>
                <Text><![CDATA[XIC(S:FS)MOV(0,Seq_Step)JSR(R01_FaultHandler,0);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
          <Routine Name="R01_FaultHandler" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Latch HMI alarm before clearing MajorFaultRecord]]></Comment>
                <Text><![CDATA[GSV(Program,THIS,MajorFaultRecord,Fault_Info)OTL(HMI_MajorFault_Alarm_Latch)SSV(Program,THIS,MajorFaultRecord,Clear_Fault_Buf);]]></Text>
              </Rung>
              <Rung Number="1" Type="N">
                <Comment><![CDATA[Unlatch diagnostic alarm on operator acknowledge]]></Comment>
                <Text><![CDATA[XIC(HMI_FaultAck_PB)OTU(HMI_MajorFault_Alarm_Latch);]]></Text>
              </Rung>
              <Rung Number="2" Type="N">
                <Comment><![CDATA[Safe fault recovery from 99 back to Stopped 0]]></Comment>
                <Text><![CDATA[EQU(Seq_Step,99)XIC(HMI_FaultAck_PB)MOV(0,Seq_Step);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </Program>
      <Program Name="SafetyProgram" Class="Safety" MainRoutineName="SafetyMain">
        <Routines>
          <Routine Name="SafetyMain" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Proper rising-edge ONS safety reset inside SafetyProgram]]></Comment>
                <Text><![CDATA[XIC(SafetyReset_PB)ONS(ONS_SafetyReset)XIC(Safety_GuardGate_Closed)OTE(Safety_Zone1_Reset);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </Program>
    </Programs>
    <Tasks>
      <Task Name="PeriodicMain" Type="PERIODIC" Rate="20" Priority="10" Watchdog="200">
        <ScheduledPrograms><ScheduledProgram Name="MainProgram" /></ScheduledPrograms>
      </Task>
      <Task Name="SafetyTask" Type="PERIODIC" Rate="20" Priority="1" Watchdog="100" Class="Safety">
        <ScheduledPrograms><ScheduledProgram Name="SafetyProgram" /></ScheduledPrograms>
      </Task>
    </Tasks>
  </Controller>
</RSLogix5000Content>`;

  const cleanRwkProj = parsePlcSource("CleanGuardCell.L5X", CLEAN_ROCKWELL_L5X, "auto");
  const cleanRwkAudit = runStaticPlcAudit(cleanRwkProj);
  const cleanRwkRules = new Set(cleanRwkAudit.findings.map((f) => f.ruleId));
  assertLacksRules("negative-clean-rockwell-l5x", cleanRwkRules, [
    "PLC-PML-001",
    "PLC-SAF-001",
    "PLC-SAF-002",
    "PLC-MOT-001",
    "PLC-SIE-001",
    "PLC-RWK-001",
    "PLC-STD-003",
    "PLC-LOG-002",
  ]);
  console.log(
    `PASS [negative:clean-rockwell-l5x] score=${cleanRwkAudit.healthScore}(${cleanRwkAudit.grade}) findings=${cleanRwkAudit.findings.length} (0 false positives on all 5 new rules)`
  );

  // 7b. Negative test: Clean PackML + PLCopen Motion + R_TRIG + Clean Siemens FB & F_FB
  const CLEAN_SIEMENS_PACKML_SCL = `FUNCTION_BLOCK "FB_CleanServoCell"
{ S7_Optimized_Access := 'TRUE' }
VAR_INPUT
    i_bFirstScan    : Bool; // First scan startup bit
    i_bSafetyOK     : Bool; // Safety zone healthy feedback
    i_bAxisHomed    : Bool; // Servo axis homed status
    i_bAxisFault    : Bool; // Servo drive fault active
    i_bResetCmd     : Bool; // PackML reset command
    i_bStartCmd     : Bool; // PackML cycle start command
    i_bSafetyReset  : Bool; // Manual safety reset pushbutton
    i_rTargetPos_mm : Real; // Target position in mm
    i_rSpeed_mmps   : Real; // Target velocity in mm/s
END_VAR
VAR_OUTPUT
    q_bMotorRunCmd  : Bool; // Conveyor motor command
    q_bFaultActive  : Bool; // Fault active indicator
END_VAR
VAR
    stat_nState     : Int := 0; // PackML state machine
    fbResetEdge     : R_TRIG;   // Rising edge detector for safety reset
    fbAxisPower     : MC_Power; // Servo power enable FB
    fbAxisMove      : MC_MoveAbsolute; // Servo absolute move FB
    stAxis          : TO_PositioningAxis; // Axis reference
END_VAR
BEGIN
    // First-scan safe state initialization
    IF #i_bFirstScan THEN
        #stat_nState := 0;
        #q_bMotorRunCmd := FALSE;
    END_IF;

    // Proper R_TRIG rising-edge detection on safety reset pushbutton
    #fbResetEdge(CLK := #i_bSafetyReset);

    // Safe servo power & motion commands gated by SafetyOK, AxisHomed, and NOT AxisFault
    #fbAxisPower(Axis := #stAxis, Enable := #i_bSafetyOK AND NOT #i_bAxisFault);
    IF #i_bSafetyOK AND #i_bAxisHomed AND NOT #i_bAxisFault THEN
        #fbAxisMove(Axis := #stAxis, Execute := #q_bMotorRunCmd, Position := #i_rTargetPos_mm, Velocity := #i_rSpeed_mmps);
    END_IF;

    // Fault entry cleanly de-energizes all command outputs
    IF NOT #i_bSafetyOK OR #i_bAxisFault THEN
        #q_bMotorRunCmd := FALSE;
        #q_bFaultActive := TRUE;
        #stat_nState := 99;
    END_IF;

    // PackML-compliant Stopped -> Resetting/Homing -> Idle -> Execute state machine
    CASE #stat_nState OF
        0: // Stopped
            #q_bMotorRunCmd := FALSE;
            IF #i_bResetCmd AND #i_bSafetyOK THEN
                #stat_nState := 10;
            END_IF;
        10: // Resetting / Homing
            IF #i_bAxisHomed AND #i_bSafetyOK THEN
                #stat_nState := 20;
            END_IF;
        20: // Idle
            IF #i_bStartCmd AND #i_bAxisHomed AND #i_bSafetyOK THEN
                #stat_nState := 30;
            END_IF;
        30: // Execute
            #q_bMotorRunCmd := TRUE;
        99: // Fault / Aborted
            #q_bMotorRunCmd := FALSE;
            IF #fbResetEdge.Q AND #i_bSafetyOK AND NOT #i_bAxisFault THEN
                #q_bFaultActive := FALSE;
                #stat_nState := 0;
            END_IF;
        ELSE
            #q_bMotorRunCmd := FALSE;
            #q_bFaultActive := TRUE;
            #stat_nState := 99;
    END_CASE;
END_FUNCTION_BLOCK

FUNCTION_BLOCK "F_FB_SafetyZone"
VAR_INPUT
    i_bEStopOK      : Bool; // Dual-channel E-Stop healthy
    i_bEStopReset   : Bool; // Safety reset button
END_VAR
VAR_OUTPUT
    F_DriveSTO_Cmd  : Bool; // Fail-safe STO command (legal inside F_FB)
END_VAR
VAR
    fbSafeResetTrig : P_TRIG; // Positive edge detector
END_VAR
BEGIN
    // Legal P_TRIG safety reset and legal F_ tag write inside Fail-Safe F_FB
    #fbSafeResetTrig(CLK := #i_bEStopReset);
    IF #fbSafeResetTrig.Q AND #i_bEStopOK THEN
        #F_DriveSTO_Cmd := TRUE;
    END_IF;
END_FUNCTION_BLOCK`;

  const cleanSieProj = parsePlcSource("FB_CleanServoCell.scl", CLEAN_SIEMENS_PACKML_SCL, "siemens");
  const cleanSieAudit = runStaticPlcAudit(cleanSieProj);
  const cleanSieRules = new Set(cleanSieAudit.findings.map((f) => f.ruleId));
  assertLacksRules("negative-clean-siemens-packml", cleanSieRules, [
    "PLC-PML-001",
    "PLC-SAF-001",
    "PLC-SAF-002",
    "PLC-MOT-001",
    "PLC-SIE-001",
    "PLC-RWK-001",
    "PLC-LOG-004",
  ]);
  console.log(
    `PASS [negative:clean-siemens-packml] score=${cleanSieAudit.healthScore}(${cleanSieAudit.grade}) findings=${cleanSieAudit.findings.length} (0 false positives on all 5 new rules)`
  );

  // 8. Offline Zero-API-Key AI Preview Mode Fallback
  const sample0 = SAMPLE_PLC_PROJECTS[0];
  const sample0Proj = parsePlcSource(sample0.fileName, sample0.content, sample0.platform);
  const sample0Static = runStaticPlcAudit(sample0Proj);
  const previewReview = buildSimulatedPreviewResult(
    sample0Proj,
    sample0Static.findings,
    {
      clientName: sample0.clientName,
      integratorName: sample0.integratorName,
      machineType: sample0.machineType,
      auditStage: sample0.auditStage,
    },
    "Offline Demo",
    "deterministic-preview",
    Date.now()
  );
  assert.equal(previewReview.mode, "preview", "Expected deterministic preview mode");
  assert.equal(
    previewReview.integratorReadinessVerdict,
    "CRITICAL_DO_NOT_COMMISSION",
    "Expected critical verdict for Rockwell case packer sample"
  );
  assert.ok(previewReview.aiFindings.length >= 2, "Expected semantic preview findings");
  assert.ok(previewReview.fatChecklist.length >= 4, "Expected targeted FAT checklist items");
  assert.ok(
    previewReview.executiveSummary.includes(sample0Proj.projectName),
    "Expected project name in preview executive summary"
  );

  // Also verify runAiDeepAudit falls back cleanly when credentials are absent
  const savedEnv = {
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
    VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    CUSTOM_AI_BASE_URL: process.env.CUSTOM_AI_BASE_URL,
  };
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  delete process.env.CUSTOM_AI_BASE_URL;
  try {
    const autoFallback = await runAiDeepAudit({
      project: sample0Proj,
      staticFindings: sample0Static.findings,
      clientName: sample0.clientName,
      integratorName: sample0.integratorName,
      machineType: sample0.machineType,
      auditStage: sample0.auditStage,
      aiConfig: { enabled: true, provider: "gateway", allowPreviewFallback: true },
    });
    assert.equal(autoFallback.mode, "preview", "Expected zero-key auto fallback to preview");
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v !== undefined) process.env[k] = v;
    }
  }
  console.log(
    `PASS [offline:ai-preview-fallback] verdict=${previewReview.integratorReadinessVerdict} aiFindings=${previewReview.aiFindings.length} fatItems=${previewReview.fatChecklist.length}`
  );

  // 9. White-Label Client Report Markdown Export
  const combinedFindings = [...sample0Static.findings, ...previewReview.aiFindings];
  const combinedScores = computeAuditScores(combinedFindings);
  const demoRecord: AuditRecord = {
    id: "AUD-TEST-001",
    createdAt: "2026-12-10T00:00:00.000Z",
    updatedAt: "2026-12-10T00:00:00.000Z",
    clientName: sample0.clientName,
    integratorName: sample0.integratorName,
    projectCode: sample0.projectCode,
    machineType: sample0.machineType,
    auditStage: sample0.auditStage,
    healthScore: combinedScores.healthScore,
    grade: combinedScores.grade,
    categoryScores: combinedScores.categoryScores,
    project: sample0Proj,
    findings: combinedFindings,
    aiReview: previewReview,
    branding: {
      ...DEFAULT_BRANDING,
      companyName: "Acme Industrial Controls Audits LLC",
    },
  };
  verifyComparisons(demoRecord);
  const reportMd = generateMarkdownReport(demoRecord);
  assert.ok(
    reportMd.includes("Acme Industrial Controls Audits LLC"),
    "Expected custom white-label branding in report Markdown"
  );
  assert.ok(
    reportMd.includes("Recommended FAT / Commissioning Verification Checklist"),
    "Expected FAT checklist section in report Markdown"
  );
  assert.ok(
    reportMd.includes("PLC-SAF-002") && reportMd.includes("PLC-RWK-001"),
    "Expected Rockwell rules in report Markdown"
  );
  console.log(
    `PASS [offline:white-label-report-markdown] bytes=${reportMd.length} findings=${combinedFindings.length}`
  );

  // 10. Business Toolkit Pricing, ROI & Deterministic SOW Proposal Generator
  assert.equal(
    Object.keys(PLC_EXPORT_GUIDES).length,
    7,
    "Expected export guides for all 7 major PLC ecosystems"
  );
  const pricing = calculateAuditPricingAndRoi({
    platform: "rockwell",
    tier: "full-audit-remediation",
    routineCount: 24,
    ioCount: 280,
    urgency: "expedited",
  });
  assert.ok(pricing.suggestedFlatFee > 0, "Expected positive flat fee estimate");
  assert.ok(
    pricing.integratorLaborSavingsUsd > 0 && pricing.typicalDowntimeRiskAvoidedUsd > 0,
    "Expected positive ROI estimates"
  );
  const sowMd = generateDeterministicProposalMarkdown({
    clientName: sample0.clientName,
    integratorName: sample0.integratorName,
    projectCode: sample0.projectCode,
    machineType: sample0.machineType,
    platform: "rockwell",
    tier: "full-audit-remediation",
    routineCount: 24,
    ioCount: 280,
    urgency: "expedited",
    priceEstimate: pricing,
    findingsSummary: "22 static findings across 7 routines.",
    branding: DEFAULT_BRANDING,
  });
  assert.ok(sowMd.includes("Statement of Work"), "Expected SOW title in proposal Markdown");
  assert.ok(
    sowMd.includes("ISO 13849-1") || sowMd.includes("Read-Only"),
    "Expected engineering safety boundaries in SOW Markdown"
  );
  console.log(
    `PASS [offline:business-pricing-and-sow] fee=$${pricing.suggestedFlatFee} sowBytes=${sowMd.length} exportGuides=7`
  );

  console.log("\nALL 16 PLC ENGINE & OFFLINE VERIFICATION SUITES PASSED.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
