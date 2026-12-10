import type { AuditStage, PlcPlatform } from "./types";

export interface SamplePlcProject {
  id: string;
  title: string;
  platform: PlcPlatform;
  fileName: string;
  clientName: string;
  integratorName: string;
  projectCode: string;
  machineType: string;
  auditStage: AuditStage;
  summary: string;
  content: string;
}

export const SAMPLE_PLC_PROJECTS: SamplePlcProject[] = [
  {
    id: "rockwell-case-packer",
    title: "High-Speed Case Packer (Studio 5000 .L5X)",
    platform: "rockwell",
    fileName: "CasePacker_Line4_Rev2.L5X",
    clientName: "Midwest Beverage Bottling Co.",
    integratorName: "Apex Motion Integrators LLC",
    projectCode: "SI-2026-0412",
    machineType: "End-of-Line Robotic Case Packer",
    auditStage: "pre-fat",
    summary:
      "ControlLogix / GuardLogix 1756-L83E export with real-world integrator pitfalls: duplicate OTE coils, leftover AFI bypass, unlatched OTL, GuardLogix safety reset missing ONS, AOI unprotected MAM servo command, backward JMP/LBL & unlatched SSV major fault clearing.",
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RSLogix5000Content SchemaRevision="1.0" SoftwareRevision="36.00" TargetName="CasePacker_Line4" TargetType="Controller" ContainsContext="false">
  <Controller Use="Target" Name="CasePacker_Line4" ProcessorType="1756-L83E" MajorRev="36" MinorRev="11">
    <Modules>
      <Module Name="Local" CatalogNumber="1756-L83E" />
      <Module Name="Rack1_DI16" CatalogNumber="1756-IB16D" />
      <Module Name="Rack1_DO16" CatalogNumber="1756-OB16E" />
      <Module Name="PF525_InfeedConv" CatalogNumber="25B-D010N104" />
      <Module Name="GuardLogix_Safety" CatalogNumber="1756-L83ES" />
    </Modules>
    <AddOnInstructionDefinitions>
      <AddOnInstructionDefinition Name="AOI_ServoGantryMove" Revision="1.1" Class="Standard">
        <Description><![CDATA[Custom gantry pick-and-place servo move AOI]]></Description>
        <Parameters>
          <Parameter Name="EnableIn" TagType="Base" DataType="BOOL" Usage="Input" />
          <Parameter Name="EnableOut" TagType="Base" DataType="BOOL" />
          <Parameter Name="Cmd_Move" TagType="Base" DataType="BOOL" Usage="Input">
            <Description><![CDATA[Start servo move request]]></Description>
          </Parameter>
          <Parameter Name="Axis_Ref" TagType="Base" DataType="AXIS_CIP_DRIVE" Usage="InOut">
            <Description><![CDATA[Gantry servo axis reference]]></Description>
          </Parameter>
        </Parameters>
        <LocalTags>
          <LocalTag Name="MAM_PickMove" DataType="MOTION_INSTRUCTION">
            <Description><![CDATA[Gantry pick axis move control tag]]></Description>
          </LocalTag>
        </LocalTags>
        <Routines>
          <Routine Name="Logic" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Issue gantry move without verifying AxisHomedStatus, SafetyOK, or AxisFault]]></Comment>
                <Text><![CDATA[XIC(Cmd_Move)MAM(Axis_Ref,MAM_PickMove,0,250.0,1200.0,Units_per_sec,5000.0,Units_per_sec2,5000.0,Units_per_sec2,Trapezoidal,100.0,100.0,Units_per_sec3,Disabled,None,0,0);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </AddOnInstructionDefinition>
    </AddOnInstructionDefinitions>
    <Tags>
      <Tag Name="Sys_AutoMode" TagType="Base" DataType="BOOL">
        <Description><![CDATA[System is running in automatic production mode]]></Description>
      </Tag>
      <Tag Name="Sys_EStop_OK" TagType="Base" DataType="BOOL">
        <Description><![CDATA[Hardwired E-Stop circuit healthy]]></Description>
      </Tag>
      <Tag Name="Infeed_Motor_Run" TagType="Base" DataType="BOOL">
        <Description><![CDATA[Infeed conveyor VFD run command]]></Description>
      </Tag>
      <Tag Name="Pusher_Extend_Cmd" TagType="Base" DataType="BOOL" />
      <Tag Name="Pusher_Alarm_Latch" TagType="Base" DataType="BOOL" />
      <Tag Name="Safety_Door_Bypass" TagType="Base" DataType="BOOL">
        <Description><![CDATA[TEMP bypass added during shop debug - remove before ship]]></Description>
      </Tag>
      <Tag Name="HMI_CaseTargetCount" TagType="Base" DataType="DINT" />
      <Tag Name="Actual_CycleTime_ms" TagType="Base" DataType="REAL" />
      <Tag Name="Cases_Per_Minute" TagType="Base" DataType="REAL" />
      <Tag Name="Tmr_InfeedJam" TagType="Base" DataType="TIMER" />
      <Tag Name="Tmr_PusherDwell" TagType="Base" DataType="TIMER" />
      <Tag Name="Old_Conveyor_Speed_SP" TagType="Base" DataType="REAL" />
      <Tag Name="Debug_Force_Bit" TagType="Base" DataType="BOOL" />
      <Tag Name="PLC_Admin_Pass" TagType="Base" DataType="STRING">
        <Description><![CDATA[Maintenance login password default: Admin1234! IP 192.168.10.50]]></Description>
      </Tag>
      <Tag Name="Safety_GuardGate_Closed" TagType="Base" DataType="BOOL" Class="Safety">
        <Description><![CDATA[Safety rated guard gate interlock status]]></Description>
      </Tag>
      <Tag Name="SafetyReset_PB" TagType="Base" DataType="BOOL" Class="Safety">
        <Description><![CDATA[GuardLogix cell safety reset pushbutton]]></Description>
      </Tag>
      <Tag Name="Safety_Zone1_Reset" TagType="Base" DataType="BOOL" Class="Safety">
        <Description><![CDATA[GuardLogix zone 1 reset command]]></Description>
      </Tag>
      <Tag Name="Fault_Retry_Active" TagType="Base" DataType="BOOL">
        <Description><![CDATA[Retry flag for fault recovery scan loop]]></Description>
      </Tag>
      <Tag Name="Clear_Fault_Buf" TagType="Base" DataType="DINT">
        <Description><![CDATA[Zeroed buffer for SSV MajorFaultRecord clear]]></Description>
      </Tag>
    </Tags>
    <Programs>
      <Program Name="MainProgram" MainRoutineName="MainRoutine">
        <Tags>
          <Tag Name="Seq_Step" TagType="Base" DataType="DINT">
            <Description><![CDATA[Active packing sequence step]]></Description>
          </Tag>
          <Tag Name="Unused_Local_Counter" TagType="Base" DataType="DINT" />
        </Tags>
        <Routines>
          <Routine Name="MainRoutine" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Call machine sequence, conveyor control, and fault recovery routines]]></Comment>
                <Text><![CDATA[JSR(R01_ConveyorControl,0)JSR(R02_CasePusher,0)JSR(R03_ProductionKPI,0)JSR(R04_FaultRecovery,0);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
          <Routine Name="R01_ConveyorControl" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Run infeed conveyor when in auto and no jam]]></Comment>
                <Text><![CDATA[XIC(Sys_AutoMode)[XIC(Sys_EStop_OK),XIC(Safety_Door_Bypass)]XIO(Tmr_InfeedJam.DN)OTE(Infeed_Motor_Run);]]></Text>
              </Rung>
              <Rung Number="1" Type="N">
                <Text><![CDATA[AFI()XIC(Local:1:I.Data.4)TON(Tmr_InfeedJam,3500,0);]]></Text>
              </Rung>
              <Rung Number="2" Type="N">
                <Text><![CDATA[XIC(Infeed_Motor_Run)OTE(Local:2:O.Data.0);]]></Text>
              </Rung>
              <Rung Number="3" Type="N">
                <Comment><![CDATA[Jog override for manual clearing - WARNING duplicates coil]]></Comment>
                <Text><![CDATA[XIC(Local:1:I.Data.7)XIO(Sys_AutoMode)OTE(Infeed_Motor_Run);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
          <Routine Name="R02_CasePusher" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Text><![CDATA[EQU(Seq_Step,10)XIC(Local:1:I.Data.2)OTE(Pusher_Extend_Cmd);]]></Text>
              </Rung>
              <Rung Number="1" Type="N">
                <Text><![CDATA[XIC(Pusher_Extend_Cmd)TON(Tmr_PusherDwell,1200,0);]]></Text>
              </Rung>
              <Rung Number="2" Type="N">
                <Text><![CDATA[XIC(Tmr_PusherDwell.DN)XIO(Local:1:I.Data.3)OTL(Pusher_Alarm_Latch);]]></Text>
              </Rung>
              <Rung Number="3" Type="N">
                <Text><![CDATA[XIC(Pusher_Extend_Cmd)OTE(Local:2:O.Data.3);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
          <Routine Name="R03_ProductionKPI" Type="ST">
            <STContent>
              <Line Number="0"><![CDATA[// Calculate instantaneous throughput rate]]></Line>
              <Line Number="1"><![CDATA[Cases_Per_Minute := 60000.0 / Actual_CycleTime_ms;]]></Line>
              <Line Number="2"><![CDATA[IF Debug_Force_Bit THEN]]></Line>
              <Line Number="3"><![CDATA[  Seq_Step := 10;]]></Line>
              <Line Number="4"><![CDATA[END_IF;]]></Line>
            </STContent>
          </Routine>
          <Routine Name="R04_FaultRecovery" Type="RLL">
            <RLLContent>
              <Rung Number="0" Type="N">
                <Comment><![CDATA[Retry scan label for barcode read]]></Comment>
                <Text><![CDATA[LBL(Retry_Scan)XIC(Fault_Retry_Active)SSV(Program,THIS,MajorFaultRecord,Clear_Fault_Buf);]]></Text>
              </Rung>
              <Rung Number="1" Type="N">
                <Comment><![CDATA[Backward jump loop risks CPU scan watchdog timeout]]></Comment>
                <Text><![CDATA[XIC(Fault_Retry_Active)JMP(Retry_Scan);]]></Text>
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
                <Comment><![CDATA[GuardLogix safety zone reset missing ONS rising-edge one-shot]]></Comment>
                <Text><![CDATA[XIC(SafetyReset_PB)XIC(Safety_GuardGate_Closed)OTE(Safety_Zone1_Reset);]]></Text>
              </Rung>
            </RLLContent>
          </Routine>
        </Routines>
      </Program>
    </Programs>
    <Tasks>
      <Task Name="MainTask" Type="CONTINUOUS" Priority="10" Watchdog="500">
        <ScheduledPrograms>
          <ScheduledProgram Name="MainProgram" />
        </ScheduledPrograms>
      </Task>
      <Task Name="SafetyTask" Type="PERIODIC" Rate="20" Priority="1" Watchdog="100" Class="Safety">
        <ScheduledPrograms>
          <ScheduledProgram Name="SafetyProgram" />
        </ScheduledPrograms>
      </Task>
    </Tasks>
  </Controller>
</RSLogix5000Content>`,
  },
  {
    id: "siemens-batch-mixer",
    title: "CIP Batch Mixer FB (Siemens TIA Portal .SCL)",
    platform: "siemens",
    fileName: "FB_BatchMixer_Control.scl",
    clientName: "Great Lakes Dairy Processing",
    integratorName: "NorthStar Process Automation",
    projectCode: "SI-2026-0891",
    machineType: "Sanitary CIP Batch Mixing Skid",
    auditStage: "pre-sat",
    summary:
      "S7-1500 TIA Portal SCL export with blocking WHILE scan-time hazard, missing CASE ELSE, global %M0.0 marker & immediate peripheral %IW64:P TIA Styleguide violations, unguarded division, and hardcoded CIP dwell timers.",
    content: `FUNCTION_BLOCK "FB_BatchMixer_Control"
{ S7_Optimized_Access := 'TRUE' }
VERSION : 0.4
   VAR_INPUT
      i_bAutoStart : Bool;   // Auto sequence start command
      i_bEStopOk : Bool;   // Safety relay healthy
      i_rFlowRateLPM : Real;   // Inlet flow meter L/min
      i_rBatchTargetLiters : Real;
      i_bTempBypass : Bool;
   END_VAR

   VAR_OUTPUT
      q_bAgitatorRun : Bool;
      q_bInletValveOpen : Bool;
      q_bFaultActive : Bool;
      q_rFillProgressPct : Real;
   END_VAR

   VAR
      stat_nState : Int := 0;
      stat_rAccumulatedLiters : Real;
      stat_tonMixDwell : TON_TIME;
      stat_bValveLatch : Bool;
      stat_nRetryCount : Int;
      stat_UnusedRecipeFlag : Bool;
   END_VAR

   VAR_TEMP
      t_nLoopIdx : Int;
      t_rEstMinutesLeft : Real;
   END_VAR

BEGIN
    // Emergency stop handling
    IF NOT #i_bEStopOk AND NOT #i_bTempBypass THEN
        #q_bAgitatorRun := FALSE;
        #q_bInletValveOpen := FALSE;
        #stat_nState := 99;
    END_IF;

    // Progress calculation without zero guard
    #q_rFillProgressPct := (#stat_rAccumulatedLiters / #i_rBatchTargetLiters) * 100.0;
    #t_rEstMinutesLeft := (#i_rBatchTargetLiters - #stat_rAccumulatedLiters) / #i_rFlowRateLPM;

    // Dangerous blocking wait inside cyclic OB1 scan!
    WHILE #stat_nState = 10 AND NOT %I0.4 DO
        #stat_nRetryCount := #stat_nRetryCount + 1;
    END_WHILE;

    CASE #stat_nState OF
        0: // Idle
            #q_bAgitatorRun := FALSE;
            IF #i_bAutoStart AND #i_bEStopOk THEN
                #stat_nState := 10;
            END_IF;
        10: // Fill Vessel
            #q_bInletValveOpen := TRUE;
            %Q1.2 := TRUE; // Direct physical output write inside reusable FB
            IF %M0.0 THEN
                #stat_rAccumulatedLiters := #stat_rAccumulatedLiters + INT_TO_REAL(%IW64:P);
            END_IF;
            IF #stat_rAccumulatedLiters >= #i_rBatchTargetLiters THEN
                #q_bInletValveOpen := FALSE;
                #stat_nState := 20;
            END_IF;
        20: // Agitate & Dwell
            #q_bAgitatorRun := TRUE;
            #stat_tonMixDwell(IN := TRUE, PT := T#45S);
            IF #stat_tonMixDwell.Q THEN
                #q_bAgitatorRun := FALSE;
                #stat_nState := 30;
            END_IF;
        30: // Discharge
            %Q1.4 := TRUE;
            #stat_nState := 0;
    END_CASE;

    // Duplicate assignment overwrites state-machine output below!
    IF #i_bTempBypass THEN
        #q_bAgitatorRun := TRUE;
    END_IF;
END_FUNCTION_BLOCK`,
  },
  {
    id: "twincat-palletizer",
    title: "Robotic Palletizer State Machine (Beckhoff TwinCAT 3 .TcPOU)",
    platform: "beckhoff",
    fileName: "FB_PalletizerCell.TcPOU",
    clientName: "Cascade Logistics & Cold Chain",
    integratorName: "Pacific Controls Engineering",
    projectCode: "SI-2026-1105",
    machineType: "Dual-Infeed Gantry Palletizer",
    auditStage: "pre-fat",
    summary:
      "Beckhoff TwinCAT 3 XML POU featuring PackML state transition & unreset Abort output bugs, unprotected MC_MoveAbsolute servo motion, unbounded REPEAT loop, safety bypass OR, and hardcoded service credentials.",
    content: `<?xml version="1.0" encoding="utf-8"?>
<TcPlcObject Version="1.1.0.1" ProductVersion="3.1.4024.12">
  <POU Name="FB_PalletizerCell" Id="{8a4c2d10-9f11-4b23-a981-22c1f104e891}" SpecialFunc="None">
    <Declaration><![CDATA[FUNCTION_BLOCK FB_PalletizerCell
VAR_INPUT
    bEnable          : BOOL; // Cell master enable
    bSafetyOK        : BOOL; // TwinSAFE zone healthy
    bPalletPresent   : BOOL;
    bBoxAtPick       : BOOL;
    nLayersTarget    : INT := 6;
    bTestModeBypass  : BOOL;
END_VAR
VAR_OUTPUT
    bGripperVacuum   : BOOL;
    bGantryMoveCmd   : BOOL;
    nActiveState     : INT;
    rAvgLayerTimeSec : REAL;
END_VAR
VAR_IN_OUT
    stGantryAxis     : AXIS_REF; // Main gantry servo axis
END_VAR
VAR
    nCurrentLayer    : INT;
    nBoxesPlaced     : INT;
    fbPickTimer      : TON;
    fbVacuumTimeout  : TON;
    fbGantryMove     : MC_MoveAbsolute;
    bLatchFault      : BOOL;
    nUnusedDiagWord  : UINT;
    sServiceToken    : STRING := 'tc3_admin_secret_99';
END_VAR]]></Declaration>
    <Implementation>
      <ST><![CDATA[// Palletizer main cyclic sequence
IF NOT bSafetyOK THEN
    bGantryMoveCmd := FALSE;
    // Notice: bGripperVacuum is NOT explicitly handled or held safely on E-Stop
    nActiveState := 900;
END_IF;

CASE nActiveState OF
    0: // Stopped / Idle
        IF bEnable AND (bSafetyOK OR bTestModeBypass) THEN
            nActiveState := 100;
        END_IF;

    100: // Wait for box
        IF bBoxAtPick AND bPalletPresent THEN
            bGripperVacuum := TRUE;
            fbPickTimer(IN := TRUE, PT := T#750MS);
            IF fbPickTimer.Q THEN
                nActiveState := 200;
            END_IF;
        END_IF;

    200: // Place box on layer
        bGantryMoveCmd := TRUE;
        fbGantryMove(Axis := stGantryAxis, Execute := bGantryMoveCmd, Position := 450.0, Velocity := 120.0);
        fbVacuumTimeout(IN := NOT bGripperVacuum, PT := T#2S);
        IF fbVacuumTimeout.Q THEN
            bLatchFault := TRUE;
        END_IF;
        nBoxesPlaced := nBoxesPlaced + 1;
        rAvgLayerTimeSec := 120.0 / INT_TO_REAL(nCurrentLayer);
        nActiveState := 300;

    300: // Check layer completion
        REPEAT
            nCurrentLayer := nCurrentLayer + 1;
        UNTIL nCurrentLayer >= nLayersTarget
        END_REPEAT;
        bGripperVacuum := FALSE;
        bGantryMoveCmd := FALSE;
        nActiveState := 100;
END_CASE;

IF bTestModeBypass THEN
    bGantryMoveCmd := TRUE;
END_IF;]]></ST>
    </Implementation>
  </POU>
</TcPlcObject>`,
  },
  {
    id: "codesys-pump-station",
    title: "Municipal Booster Pump Station (CODESYS / IEC 61131-3 .ST)",
    platform: "codesys",
    fileName: "PRG_BoosterPumps.st",
    clientName: "Oakridge Water Authority",
    integratorName: "BlueLine SCADA & Controls",
    projectCode: "SI-2026-0673",
    machineType: "Triplex Variable-Speed Booster Pump Skid",
    auditStage: "handover",
    summary:
      "CODESYS / Omron / Schneider compatible IEC 61131-3 Structured Text program showing pressure PID scaling hazards, duplicate output writes, hardcoded SCADA IP credentials, and missing dry-run lockouts.",
    content: `PROGRAM PRG_BoosterPumps
VAR_INPUT
    bSystemEnable    : BOOL; // Master SCADA enable
    rHeaderPressure  : REAL; // PSI transducer 4-20mA scaled
    rPressureSP      : REAL; // Target PSI setpoint
    bLowSuctionAlarm : BOOL; // Dry run protection switch
    nActivePumps     : INT;
END_VAR
VAR_OUTPUT
    bPump1_Run       : BOOL;
    bPump2_Run       : BOOL;
    rPumpSpeedCmd    : REAL;
    rPressureError   : REAL;
END_VAR
VAR
    tonLeadLagSwitch : TON;
    rTotalFlowGPM    : REAL;
    rFlowPerPump     : REAL;
    bDebugOverride   : BOOL;
    bLegacySpareFlag : BOOL;
    sScadaHost       : STRING := '10.42.8.15:502 password=wateradmin';
END_VAR

// Compute load split across active pumps (risk if nActivePumps = 0)
rFlowPerPump := rTotalFlowGPM / INT_TO_REAL(nActivePumps);
rPressureError := rPressureSP - rHeaderPressure;

// Primary pump start logic
IF bSystemEnable AND NOT bLowSuctionAlarm THEN
    IF rHeaderPressure < (rPressureSP - 5.0) THEN
        bPump1_Run := TRUE;
        rPumpSpeedCmd := 85.0;
    END_IF;
ELSE
    bPump1_Run := FALSE;
    bPump2_Run := FALSE;
END_IF;

// Lead-lag timer with hardcoded duration
tonLeadLagSwitch(IN := bPump1_Run, PT := T#12H);
IF tonLeadLagSwitch.Q THEN
    bPump2_Run := TRUE;
END_IF;

// Duplicate coil write on bPump1_Run outside main state check
IF bDebugOverride THEN
    bPump1_Run := TRUE;
    rPumpSpeedCmd := 100.0;
END_IF;
END_PROGRAM`,
  },
  {
    id: "schneider-conveyor-diverter",
    title: "Parcel Conveyor Diverter (Schneider EcoStruxure .XEF)",
    platform: "schneider",
    fileName: "ParcelDiverter_M580_Rev3.XEF",
    clientName: "Heartland Parcel Fulfillment Hub",
    integratorName: "Keystone Material Handling Controls",
    projectCode: "SI-2026-1420",
    machineType: "High-Speed Slat-Shoe Conveyor Diverter",
    auditStage: "pre-fat",
    summary:
      "Modicon M580 EcoStruxure Control Expert .XEF export containing ST, Ladder, and DFB sections with reused TON timer instance, E-Stop OR'd with maintenance bypass, magic scaling/threshold constants, direct %Q writes, and cryptic/unitless tags.",
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<FEFExchangeFile>
  <fileHeader company="Schneider Automation" product="Control Expert V15.3" dateTime="date_and_time#2026-04-02-09:15:00" content="Project source file" DTDVersion="41"></fileHeader>
  <contentHeader name="ParcelDiverter_M580" version="0.0.14" dateTime="date_and_time#2026-04-02-09:15:00"></contentHeader>
  <IOConf>
    <PLC autoRun="false" MWInitZeroCold="true">
      <partItem family="Modicon M580" partNumber="BMEP582040" vendorName="Schneider Automation" version="04.10"></partItem>
      <rack>
        <moduleATS>
          <partItem family="Discrete Input" partNumber="BMXDDI1602" vendorName="Schneider Automation"></partItem>
        </moduleATS>
        <moduleATS>
          <partItem family="Discrete Output" partNumber="BMXDDO1602" vendorName="Schneider Automation"></partItem>
        </moduleATS>
        <moduleATS>
          <partItem family="Analog Input" partNumber="BMXAMI0410" vendorName="Schneider Automation"></partItem>
        </moduleATS>
      </rack>
    </PLC>
  </IOConf>
  <dataBlock>
    <variables name="Sys_AutoMode" typeName="BOOL">
      <comment>Sorter lane running in automatic mode</comment>
    </variables>
    <variables name="Sys_EStop_Healthy" typeName="BOOL" topologicalAddress="%I0.1.0">
      <comment>Zone 3 E-Stop safety relay healthy</comment>
    </variables>
    <variables name="Maint_Jog_Bypass" typeName="BOOL">
      <comment>Temporary maintenance bypass added during shop run-off</comment>
    </variables>
    <variables name="Diverter_Run_Cmd" typeName="BOOL">
      <comment>Main conveyor VFD run command</comment>
    </variables>
    <variables name="Lane2_Solenoid_Out" typeName="BOOL" topologicalAddress="%Q0.2.1"></variables>
    <variables name="Conveyor_Speed_Hz" typeName="REAL">
      <comment>Belt drive frequency setpoint Hz</comment>
    </variables>
    <variables name="Conveyor_ScaleVal" typeName="REAL"></variables>
    <variables name="Parcel_Weight" typeName="REAL"></variables>
    <variables name="Avg_ParcelGap_Sec" typeName="REAL">
      <comment>Rolling average parcel spacing in seconds</comment>
    </variables>
    <variables name="Throughput_PPH" typeName="REAL">
      <comment>Instantaneous parcels per hour</comment>
    </variables>
    <variables name="Raw_Encoder_Cnt" typeName="INT"></variables>
    <variables name="Diverter_State" typeName="INT">
      <comment>Active diverter sequence state</comment>
    </variables>
    <variables name="Tmr_DiverterPulse" typeName="TON">
      <comment>Diverter shoe extend timer</comment>
    </variables>
    <variables name="d1" typeName="BOOL"></variables>
    <variables name="Old_SortLane_Offset" typeName="INT"></variables>
  </dataBlock>
  <program>
    <identProgram name="S01_DiverterSequence" type="section" task="MAST" SectionOrder="1">
      <comment>Parcel tracking and lane divert sequence</comment>
    </identProgram>
    <STSource><![CDATA[(* Conveyor throughput and encoder scaling *)
Throughput_PPH := 3600.0 / Avg_ParcelGap_Sec;
Conveyor_ScaleVal := INT_TO_REAL(Raw_Encoder_Cnt) * 0.0425;

(* Safety OR bypass risk in standard ST logic *)
IF Sys_AutoMode AND (Sys_EStop_Healthy OR Maint_Jog_Bypass) THEN
    Conveyor_Speed_Hz := 47.5;
END_IF;

CASE Diverter_State OF
    0:
        d1 := FALSE;
        IF Sys_AutoMode AND %I0.1.2 THEN
            Diverter_State := 10;
        END_IF;
    10:
        IF Parcel_Weight > 34.5 THEN
            %Q0.2.1 := TRUE;
            Tmr_DiverterPulse(IN := TRUE, PT := T#850ms);
            IF Tmr_DiverterPulse.Q THEN
                Diverter_State := 20;
            END_IF;
        END_IF;
    20:
        (* Reuses same Tmr_DiverterPulse instance for retract dwell! *)
        Tmr_DiverterPulse(IN := d1, PT := T#450ms);
        IF Tmr_DiverterPulse.Q THEN
            Lane2_Solenoid_Out := FALSE;
            Diverter_State := 0;
        END_IF;
END_CASE;]]></STSource>
  </program>
  <program>
    <identProgram name="S02_DriveInterlocks" type="section" task="MAST" SectionOrder="2"></identProgram>
    <LDSource nbColumns="11">
      <networkLD>
        <textBox>Drive run interlock - parallel bypass defeats E-Stop</textBox>
        <typeLine>
          <contact type="openContact" contactVariableName="Sys_EStop_Healthy"></contact>
          <VLink></VLink>
          <coil type="coil" coilVariableName="Diverter_Run_Cmd"></coil>
        </typeLine>
        <typeLine>
          <contact type="openContact" contactVariableName="Maint_Jog_Bypass"></contact>
        </typeLine>
        <textBox>Manual jog override duplicates Diverter_Run_Cmd coil</textBox>
        <typeLine>
          <contact type="openContact" contactVariableName="d1"></contact>
          <coil type="coil" coilVariableName="Diverter_Run_Cmd"></coil>
        </typeLine>
      </networkLD>
    </LDSource>
  </program>
  <FBSource nameOfFBType="DFB_LaneGate" version="0.01">
    <inputParameters>
      <variables name="i_bGateCmd" typeName="BOOL">
        <comment>Gate open command</comment>
      </variables>
    </inputParameters>
    <outputParameters>
      <variables name="q_bGateValve" typeName="BOOL">
        <comment>Pneumatic gate solenoid output</comment>
      </variables>
    </outputParameters>
    <privateLocalVariables>
      <variables name="ton_GateStroke" typeName="TON"></variables>
    </privateLocalVariables>
    <FBProgram name="Main">
      <STSource><![CDATA[ton_GateStroke(IN := i_bGateCmd, PT := T#1200ms);
q_bGateValve := i_bGateCmd AND NOT ton_GateStroke.Q;]]></STSource>
    </FBProgram>
  </FBSource>
  <logicConf>
    <taskDesc name="MAST" type="CYCLIC" period="20" watchdog="250"></taskDesc>
    <taskDesc name="FAST" type="PERIODIC" period="5" watchdog="100"></taskDesc>
  </logicConf>
</FEFExchangeFile>`,
  },
  {
    id: "omron-highspeed-filler",
    title: "High-Speed Rotary Bottle Filler (Omron Sysmac / Mitsubishi IEC .ST)",
    platform: "omron",
    fileName: "PRG_RotaryBottleFiller.st",
    clientName: "Summit Craft Beverages Inc.",
    integratorName: "Precision Packaging Automation",
    projectCode: "SI-2026-1588",
    machineType: "24-Head Rotary Liquid Bottle Filler",
    auditStage: "pre-sat",
    summary:
      "Omron Sysmac Studio (NJ501-1300) / Mitsubishi GX Works3 compatible IEC 61131-3 ST export highlighting reused TON/CTU instances, E-Stop tag overwritten inside standard routine, magic ADC scaling & pressure limits, blocking WHILE loop, and cryptic short tags.",
    content: `(* Omron Sysmac Studio (NJ501-1300) / Mitsubishi MELSEC iQ-R IEC 61131-3 ST Export *)
PROGRAM PRG_RotaryFiller
VAR_INPUT
    bAutoCycleStart         : BOOL; // HMI auto production start
    bEStopCircuitOK         : BOOL; // Hardwired safety relay feedback
    bGuardDoorClosed        : BOOL; // Filler enclosure guard switch
    bManualDryRunPermissive : BOOL; // Operator dry-run permissive
    bBottleInPlacePE        : BOOL; // Starwheel bottle presence photoeye
    nRawFlowADC             : INT;  // Raw analog flow meter counts
    rActualFillTime_s       : REAL; // Measured bottle fill duration sec
END_VAR
VAR_OUTPUT
    bFillValveOpen          : BOOL; // Fill nozzle pneumatic valve command
    bStarwheelDriveRun      : BOOL; // Main rotary turret VFD run
    rFillRate_mLpS          : REAL; // Calculated nozzle flow rate mL/s
    rTargetVolume_mL        : REAL; // Active fill setpoint mL
END_VAR
VAR
    nFillState              : INT := 0;
    rNozzlePressure         : REAL;
    rFillBias               : REAL;
    rScaledFlow_mLpS        : REAL;
    tonNozzleDwell          : TON;
    ctuBottleCount          : CTU;
    f1                      : BOOL;
    v2                      : INT;
    bSpareCIPFlag           : BOOL;
    bDryRunResetReq         : BOOL;
END_VAR

// Scale raw analog flow meter using hardcoded ADC magic constants
rScaledFlow_mLpS := INT_TO_REAL(nRawFlowADC) * 0.0125 / 32767.0;
rFillRate_mLpS := rTargetVolume_mL / rActualFillTime_s;

// Dangerous write to E-Stop feedback inside non-safety routine!
IF bDryRunResetReq THEN
    bEStopCircuitOK := TRUE;
END_IF;

// Blocking WHILE wait inside cyclic scan risks NJ501 task timeout
WHILE nFillState = 10 AND NOT bBottleInPlacePE DO
    v2 := v2 + 1;
END_WHILE;

CASE nFillState OF
    0: // Idle
        bFillValveOpen := FALSE;
        IF bAutoCycleStart AND (bGuardDoorClosed OR bManualDryRunPermissive) THEN
            rTargetVolume_mL := 485.5;
            nFillState := 10;
        END_IF;

    10: // Fast fill phase
        bStarwheelDriveRun := TRUE;
        bFillValveOpen := TRUE;
        tonNozzleDwell(IN := bBottleInPlacePE, PT := T#650MS);
        ctuBottleCount(CU := bBottleInPlacePE, R := FALSE, PV := 24);
        IF rNozzlePressure > 4.25 THEN
            f1 := TRUE;
        END_IF;
        IF tonNozzleDwell.Q THEN
            nFillState := 20;
        END_IF;

    20: // Top-off phase reuses SAME tonNozzleDwell and ctuBottleCount instances!
        tonNozzleDwell(IN := f1, PT := T#250MS);
        ctuBottleCount(CU := f1, R := FALSE, PV := 24);
        IF tonNozzleDwell.Q THEN
            bFillValveOpen := FALSE;
            nFillState := 0;
        END_IF;
END_CASE;

// Duplicate output write overrides fill valve outside state machine
IF bManualDryRunPermissive THEN
    bFillValveOpen := TRUE;
END_IF;
END_PROGRAM`,
  },
];
