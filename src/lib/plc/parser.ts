import { XMLParser } from "fast-xml-parser";
import {
  PLATFORM_CATALOG,
  type CodeLine,
  type ParsedPlcProject,
  type ParsedRoutine,
  type ParsedRung,
  type ParsedTag,
  type ParsedTask,
  type PlcLanguage,
  type PlcPlatform,
} from "./types";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  cdataPropName: "__cdata",
  trimValues: false,
  parseTagValue: false,
});

const orderedXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  cdataPropName: "__cdata",
  trimValues: false,
  parseTagValue: false,
  preserveOrder: true,
});

function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function extractText(node: unknown): string {
  if (node === undefined || node === null) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if (typeof obj.__cdata === "string") return obj.__cdata;
    if (typeof obj["#text"] === "string" || typeof obj["#text"] === "number") {
      return String(obj["#text"]);
    }
  }
  return "";
}

export function detectPlatform(fileName: string, content: string): PlcPlatform {
  const lowerName = fileName.toLowerCase();
  const sample = content.slice(0, 12000);

  if (
    lowerName.endsWith(".l5x") ||
    lowerName.endsWith(".l5k") ||
    /<RSLogix5000Content\b/i.test(sample) ||
    /\bIE_VER\s*:=/i.test(sample) ||
    /\bCONTROLLER\s+[A-Za-z_][A-Za-z0-9_]*[\s\S]*?\b(?:TAG|PROGRAM|ROUTINE|TASK|END_CONTROLLER)\b/i.test(
      sample
    ) ||
    (/\bXIC\s*\(/.test(sample) && /\bOTE\s*\(/.test(sample))
  ) {
    return "rockwell";
  }

  if (
    lowerName.endsWith(".tcpou") ||
    lowerName.endsWith(".tcgvl") ||
    /<TcPlcObject\b/i.test(sample)
  ) {
    return "beckhoff";
  }

  if (
    lowerName.endsWith(".scl") ||
    lowerName.endsWith(".awl") ||
    lowerName.endsWith(".db") ||
    /S7_Optimized_Access/i.test(sample) ||
    /<SW\.Blocks\./i.test(sample) ||
    /siemens\.com\/automation\/Openness/i.test(sample) ||
    /\bORGANIZATION_BLOCK\b/i.test(sample) ||
    /\bFUNCTION_BLOCK\s+"[^"]+"/i.test(sample)
  ) {
    return "siemens";
  }

  if (
    lowerName.endsWith(".xef") ||
    lowerName.endsWith(".xbd") ||
    /<FEFExchangeFile\b/i.test(sample)
  ) {
    return "schneider";
  }

  if (/Sysmac|OMRON|NJ\d{3}|NX\d{3}/i.test(sample)) {
    return "omron";
  }

  if (/GX\s*Works|MELSEC|\bLD\s+X\d+\b/i.test(sample)) {
    return "mitsubishi";
  }

  if (
    lowerName.endsWith(".exp") ||
    /plcopen\.org/i.test(sample) ||
    /\b(PROGRAM|FUNCTION_BLOCK|FUNCTION)\s+[A-Za-z_]/i.test(sample)
  ) {
    return "codesys";
  }

  return "generic-iec";
}

function estimateComplexity(code: string, language: PlcLanguage): number {
  let score = 1;
  if (language === "LD") {
    const branches = (code.match(/\[/g) || []).length;
    const jumps = (code.match(/\b(JSR|JMP|LBL|EQU|NEQ|GRT|LES|GEQ|LEQ|LIM)\s*\(/gi) || []).length;
    score += branches + Math.ceil(jumps / 2);
  } else {
    const keywords =
      code.match(/\b(IF|ELSIF|CASE|FOR|WHILE|REPEAT|AND|OR)\b/gi) || [];
    score += keywords.length;
  }
  return score;
}

function buildCodeLinesFromText(raw: string): {
  lines: CodeLine[];
  commentLineCount: number;
  codeLineCount: number;
} {
  const split = raw.replace(/\r\n/g, "\n").split("\n");
  let commentLineCount = 0;
  let codeLineCount = 0;
  let inBlockComment = false;

  const lines: CodeLine[] = split.map((text, idx) => {
    const trimmed = text.trim();
    let isComment = false;
    if (inBlockComment) {
      isComment = true;
      if (trimmed.includes("*)") || trimmed.includes("*/")) {
        inBlockComment = false;
      }
    } else if (
      trimmed.startsWith("//") ||
      trimmed.startsWith("(*") ||
      trimmed.startsWith("/*")
    ) {
      isComment = true;
      if (
        (trimmed.startsWith("(*") && !trimmed.includes("*)")) ||
        (trimmed.startsWith("/*") && !trimmed.includes("*/"))
      ) {
        inBlockComment = true;
      }
    }

    if (trimmed.length > 0) {
      if (isComment) {
        commentLineCount++;
      } else {
        codeLineCount++;
        if (trimmed.includes("//") || trimmed.includes("(*")) {
          commentLineCount++;
        }
      }
    }

    return {
      lineNumber: idx + 1,
      text,
    };
  });

  return { lines, commentLineCount, codeLineCount };
}

function parseIecVarDeclarations(
  declarationText: string,
  scope: string
): ParsedTag[] {
  const tags: ParsedTag[] = [];
  const lines = declarationText.replace(/\r\n/g, "\n").split("\n");
  let currentDirection: ParsedTag["direction"] = "LOCAL";
  let insideVarBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^VAR_INPUT\b/i.test(line)) {
      currentDirection = "INPUT";
      insideVarBlock = true;
      continue;
    }
    if (/^VAR_OUTPUT\b/i.test(line)) {
      currentDirection = "OUTPUT";
      insideVarBlock = true;
      continue;
    }
    if (/^VAR_IN_OUT\b/i.test(line)) {
      currentDirection = "INOUT";
      insideVarBlock = true;
      continue;
    }
    if (/^VAR_TEMP\b/i.test(line)) {
      currentDirection = "TEMP";
      insideVarBlock = true;
      continue;
    }
    if (/^VAR_GLOBAL\b/i.test(line)) {
      currentDirection = "GLOBAL";
      insideVarBlock = true;
      continue;
    }
    if (/^VAR\b/i.test(line)) {
      currentDirection = "LOCAL";
      insideVarBlock = true;
      continue;
    }
    if (/^END_VAR\b/i.test(line)) {
      insideVarBlock = false;
      continue;
    }

    if (!insideVarBlock || !line || line.startsWith("//") || line.startsWith("(*")) {
      continue;
    }

    const match = line.match(
      /^"?([A-Za-z_][A-Za-z0-9_]*)"?\s*(?:AT\s+%[IQM][XBWDL]?\d+(?:\.\d+)?)?\s*:\s*([^;:=]+?)(?:\s*:=\s*([^;]+))?;\s*(?:\/\/\s*(.*)|\(\*(.*)\*\))?$/i
    );
    if (match) {
      const name = match[1].trim();
      const dataType = match[2].trim();
      const initialValue = match[3]?.trim();
      const description = (match[4] || match[5] || "").trim();
      tags.push({
        name,
        dataType,
        scope,
        description,
        direction: currentDirection,
        initialValue,
        isSafety:
          /^F_[A-Za-z0-9_]/.test(name) ||
          /safe|estop|e_stop|guard|sil|pld|ple/i.test(name + " " + description),
        usageCount: 0,
        writeCount: 0,
        readCount: 0,
      });
    }
  }

  return tags;
}

function parseRockwellL5X(fileName: string, content: string): ParsedPlcProject {
  const parsed = xmlParser.parse(content);
  const root = parsed.RSLogix5000Content || {};
  const controller = root.Controller || {};

  const projectName =
    controller["@_Name"] ||
    root["@_TargetName"] ||
    fileName.replace(/\.[^.]+$/, "");
  const controllerType = controller["@_ProcessorType"];
  const majorRev = controller["@_MajorRev"];
  const minorRev = controller["@_MinorRev"];
  const firmwareVersion =
    majorRev !== undefined
      ? `v${majorRev}${minorRev !== undefined ? `.${minorRev}` : ""}`
      : root["@_SoftwareRevision"]
        ? `v${root["@_SoftwareRevision"]}`
        : undefined;

  const ioModules: string[] = [];
  for (const mod of toArray(controller.Modules?.Module)) {
    const name = mod?.["@_Name"];
    const cat = mod?.["@_CatalogNumber"];
    if (name) {
      ioModules.push(cat ? `${name} (${cat})` : name);
    }
  }

  const tasks: ParsedTask[] = [];
  const safetyTaskPrograms = new Set<string>();
  for (const t of toArray(controller.Tasks?.Task)) {
    if (!t || typeof t !== "object") continue;
    const rawType = String(t["@_Type"] || "UNKNOWN").toUpperCase();
    const type: ParsedTask["type"] =
      rawType === "CONTINUOUS" ||
      rawType === "PERIODIC" ||
      rawType === "EVENT"
        ? rawType
        : "UNKNOWN";
    const tName = String(t["@_Name"] || "Task");
    const tClass = String(t["@_Class"] || "");
    const scheduledProgs = toArray(t.ScheduledPrograms?.ScheduledProgram)
      .map((sp) => String(sp?.["@_Name"] || ""))
      .filter(Boolean);
    if (tClass.toLowerCase() === "safety" || /^safety/i.test(tName)) {
      for (const sp of scheduledProgs) {
        safetyTaskPrograms.add(sp);
      }
    }
    tasks.push({
      name: tName,
      type,
      rateMs: t["@_Rate"] ? Number(t["@_Rate"]) : undefined,
      priority: t["@_Priority"] ? Number(t["@_Priority"]) : undefined,
      watchdogMs: t["@_Watchdog"] ? Number(t["@_Watchdog"]) : undefined,
      programs: scheduledProgs,
    });
  }

  const tags: ParsedTag[] = [];
  const parseTagList = (
    tagNodes: unknown,
    scope: string,
    forceSafetyClass = false
  ) => {
    for (const t of toArray(tagNodes as Record<string, unknown>[])) {
      if (!t || typeof t !== "object") continue;
      const name = String(t["@_Name"] || "").trim();
      if (!name) continue;
      const dataType = String(t["@_DataType"] || "UNKNOWN");
      const description = extractText(t.Description).trim();
      const tagClass = String(t["@_Class"] || "");
      const isClassSafety =
        forceSafetyClass || tagClass.toLowerCase() === "safety";
      const effectiveScope =
        isClassSafety && !scope.includes("[Safety]")
          ? `${scope} [Safety]`
          : scope;
      tags.push({
        name,
        dataType,
        scope: effectiveScope,
        description,
        direction: scope === "Controller" ? "GLOBAL" : "LOCAL",
        isSafety:
          isClassSafety ||
          /^F_[A-Za-z0-9_]/.test(name) ||
          /safe|estop|e_stop|guard/i.test(name + " " + description),
        usageCount: 0,
        writeCount: 0,
        readCount: 0,
      });
    }
  };

  parseTagList(controller.Tags?.Tag, "Controller");

  const routines: ParsedRoutine[] = [];

  const parseRockwellRoutineNode = (
    r: Record<string, unknown>,
    opts: {
      programName: string;
      routineIdPrefix: string;
      routineNameOverride?: string;
      blockTypePrefix: string;
    }
  ): ParsedRoutine => {
    const rawRName = String(r["@_Name"] || "Routine");
    const rName = opts.routineNameOverride || rawRName;
    const rType = String(r["@_Type"] || "RLL").toUpperCase();
    const language: PlcLanguage =
      rType === "RLL"
        ? "LD"
        : rType === "ST"
          ? "ST"
          : rType === "FBD"
            ? "FBD"
            : rType === "SFC"
              ? "SFC"
              : "MIXED";

    const lines: CodeLine[] = [];
    const rungs: ParsedRung[] = [];
    let commentLineCount = 0;
    let codeLineCount = 0;

    const rllContent = r.RLLContent as Record<string, unknown> | undefined;
    const stContent = r.STContent as Record<string, unknown> | undefined;

    if (rllContent?.Rung) {
      let lineNum = 1;
      for (const rungNode of toArray(rllContent.Rung as Record<string, unknown>[])) {
        const num = Number(rungNode?.["@_Number"] ?? rungs.length);
        const comment = extractText(rungNode?.Comment).trim();
        const text = extractText(rungNode?.Text).trim();
        if (comment) {
          lines.push({
            lineNumber: lineNum++,
            text: `// [Rung ${num}] ${comment}`,
            rungNumber: num,
            comment,
          });
          commentLineCount++;
        }
        const rungCodeLine = lineNum++;
        lines.push({
          lineNumber: rungCodeLine,
          text: `Rung ${num}: ${text}`,
          rungNumber: num,
        });
        codeLineCount++;
        rungs.push({
          number: num,
          comment: comment || undefined,
          text,
          lineNumber: rungCodeLine,
        });
      }
    } else if (stContent?.Line) {
      const rawLines = toArray(stContent.Line).map((l) => extractText(l));
      const built = buildCodeLinesFromText(rawLines.join("\n"));
      lines.push(...built.lines);
      commentLineCount = built.commentLineCount;
      codeLineCount = built.codeLineCount;
    } else {
      const fallbackRaw = JSON.stringify(r, null, 2);
      const built = buildCodeLinesFromText(fallbackRaw);
      lines.push(...built.lines);
      commentLineCount = built.commentLineCount;
      codeLineCount = built.codeLineCount;
    }

    const rawCode = lines.map((l) => l.text).join("\n");
    return {
      id: `${opts.routineIdPrefix}::${rawRName}`,
      name: rName,
      program: opts.programName,
      blockType: `${opts.blockTypePrefix} (${rType})`,
      language,
      rawCode,
      lines,
      rungs,
      commentLineCount,
      codeLineCount,
      complexity: estimateComplexity(rawCode, language),
    };
  };

  const programs = toArray(controller.Programs?.Program);
  for (const prog of programs) {
    if (!prog || typeof prog !== "object") continue;
    const progName = String(prog["@_Name"] || "MainProgram");
    const progClass = String(prog["@_Class"] || "");
    const isSafetyProgram =
      progClass.toLowerCase() === "safety" ||
      safetyTaskPrograms.has(progName) ||
      /safety_?program|^safety(?:_|$)/i.test(progName);
    parseTagList(prog.Tags?.Tag, progName, isSafetyProgram);

    for (const r of toArray(prog.Routines?.Routine)) {
      if (!r || typeof r !== "object") continue;
      const rClass = String(r["@_Class"] || "");
      const isSafetyRoutine =
        isSafetyProgram || rClass.toLowerCase() === "safety";
      routines.push(
        parseRockwellRoutineNode(r as Record<string, unknown>, {
          programName: progName,
          routineIdPrefix: progName,
          blockTypePrefix: isSafetyRoutine ? "Safety Routine" : "Routine",
        })
      );
    }
  }

  // Parse Add-On Instruction Definitions (AOIs) so custom AOI logic & parameters are audited too
  const aoiDefs = toArray(
    controller.AddOnInstructionDefinitions?.AddOnInstructionDefinition ??
      root.AddOnInstructionDefinitions?.AddOnInstructionDefinition
  );
  for (const aoi of aoiDefs) {
    if (!aoi || typeof aoi !== "object") continue;
    const aoiName = String(aoi["@_Name"] || "AOI");
    const aoiClass = String(aoi["@_Class"] || "");
    const isSafetyAoi = aoiClass.toLowerCase() === "safety";
    const baseAoiScope = isSafetyAoi
      ? `AOI:${aoiName} [Safety]`
      : `AOI:${aoiName}`;

    for (const p of toArray(aoi.Parameters?.Parameter)) {
      if (!p || typeof p !== "object") continue;
      const pName = String(p["@_Name"] || "").trim();
      if (!pName || /^(?:EnableIn|EnableOut)$/i.test(pName)) continue;
      const pType = String(p["@_DataType"] || "UNKNOWN");
      const pUsage = String(p["@_Usage"] || "").toLowerCase();
      const pDesc = extractText(p.Description).trim();
      const pClass = String(p["@_Class"] || "");
      const isParamSafety = isSafetyAoi || pClass.toLowerCase() === "safety";
      const direction: ParsedTag["direction"] =
        pUsage === "input"
          ? "INPUT"
          : pUsage === "output"
            ? "OUTPUT"
            : pUsage === "inout"
              ? "INOUT"
              : "LOCAL";
      tags.push({
        name: pName,
        dataType: pType,
        scope:
          isParamSafety && !baseAoiScope.includes("[Safety]")
            ? `AOI:${aoiName} [Safety]`
            : baseAoiScope,
        description: pDesc,
        direction,
        isSafety:
          isParamSafety ||
          /^F_[A-Za-z0-9_]/.test(pName) ||
          /safe|estop|e_stop|guard/i.test(pName + " " + pDesc),
        usageCount: 0,
        writeCount: 0,
        readCount: 0,
      });
    }

    for (const lt of toArray(aoi.LocalTags?.LocalTag)) {
      if (!lt || typeof lt !== "object") continue;
      const ltName = String(lt["@_Name"] || "").trim();
      if (!ltName) continue;
      const ltType = String(lt["@_DataType"] || "UNKNOWN");
      const ltDesc = extractText(lt.Description).trim();
      const ltClass = String(lt["@_Class"] || "");
      const isLocalSafety = isSafetyAoi || ltClass.toLowerCase() === "safety";
      tags.push({
        name: ltName,
        dataType: ltType,
        scope:
          isLocalSafety && !baseAoiScope.includes("[Safety]")
            ? `AOI:${aoiName} [Safety]`
            : baseAoiScope,
        description: ltDesc,
        direction: "LOCAL",
        isSafety:
          isLocalSafety ||
          /^F_[A-Za-z0-9_]/.test(ltName) ||
          /safe|estop|e_stop|guard/i.test(ltName + " " + ltDesc),
        usageCount: 0,
        writeCount: 0,
        readCount: 0,
      });
    }

    for (const r of toArray(aoi.Routines?.Routine)) {
      if (!r || typeof r !== "object") continue;
      const rName = String(r["@_Name"] || "Logic");
      const rClass = String(r["@_Class"] || "");
      const isSafetyRoutine =
        isSafetyAoi || rClass.toLowerCase() === "safety";
      const displayName = rName === "Logic" ? aoiName : `${aoiName}.${rName}`;
      routines.push(
        parseRockwellRoutineNode(r as Record<string, unknown>, {
          programName: "AddOnInstructions",
          routineIdPrefix: `AOI::${aoiName}`,
          routineNameOverride: displayName,
          blockTypePrefix: isSafetyRoutine ? "Safety AOI" : "AOI",
        })
      );
    }
  }

  return finalizeProject({
    platform: "rockwell",
    fileName,
    content,
    projectName,
    controllerType,
    firmwareVersion,
    routines,
    tags,
    tasks,
    ioModules,
  });
}

function unescapeL5kString(raw: string): string {
  return raw
    .replace(/\$N/gi, " ")
    .replace(/\$"/g, '"')
    .replace(/\$'/g, "'")
    .replace(/\$\$/g, "$")
    .trim();
}

function extractL5kAttr(attrsText: string, key: string): string | undefined {
  const quoted = attrsText.match(
    new RegExp(`\\b${key}\\s*:=\\s*"((?:[^"$]|\\$.)*)"`, "i")
  );
  if (quoted) return unescapeL5kString(quoted[1]);
  const bare = attrsText.match(
    new RegExp(`\\b${key}\\s*:=\\s*([^,)\\s]+)`, "i")
  );
  return bare ? bare[1].trim() : undefined;
}

function hasUnquotedTerminator(text: string, ch: string): boolean {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "$" && (inDouble || inSingle)) {
      i++;
      continue;
    }
    if (c === '"' && !inSingle) inDouble = !inDouble;
    else if (c === "'" && !inDouble) inSingle = !inSingle;
    else if (c === ch && !inDouble && !inSingle) return true;
  }
  return false;
}

function hasBalancedParens(text: string): boolean {
  let depth = 0;
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "$" && (inDouble || inSingle)) {
      i++;
      continue;
    }
    if (c === '"' && !inSingle) inDouble = !inDouble;
    else if (c === "'" && !inDouble) inSingle = !inSingle;
    else if (!inDouble && !inSingle) {
      if (c === "(") depth++;
      else if (c === ")") depth--;
    }
  }
  return depth <= 0;
}

function parseL5kTagStatements(
  rawBody: string,
  scope: string,
  forceSafetyClass = false
): ParsedTag[] {
  const tags: ParsedTag[] = [];
  const statements: string[] = [];
  let buf = "";
  let inDouble = false;
  let inSingle = false;

  for (let i = 0; i < rawBody.length; i++) {
    const c = rawBody[i];
    if (c === "$" && (inDouble || inSingle)) {
      buf += c + (rawBody[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === '"' && !inSingle) {
      inDouble = !inDouble;
      buf += c;
    } else if (c === "'" && !inDouble) {
      inSingle = !inSingle;
      buf += c;
    } else if (c === ";" && !inDouble && !inSingle) {
      const stmt = buf.trim();
      if (stmt) statements.push(stmt);
      buf = "";
    } else {
      buf += c;
    }
  }
  if (buf.trim()) statements.push(buf.trim());

  for (const stmt of statements) {
    const cleaned = stmt.replace(/^\s*(?:\/\/[^\n]*\n)*/g, "").trim();
    if (!cleaned || cleaned.startsWith("//") || cleaned.startsWith("(*")) continue;

    // Standard tag: Name : DataType (Attrs) := Init
    // Alias tag: Name OF Target (Attrs)
    const aliasMatch = cleaned.match(
      /^([A-Za-z_][A-Za-z0-9_]*)\s+OF\s+([^\s(]+)(?:\s*\(([\s\S]*)\))?$/i
    );
    if (aliasMatch) {
      const name = aliasMatch[1].trim();
      const target = aliasMatch[2].trim();
      const attrs = aliasMatch[3] || "";
      const description = extractL5kAttr(attrs, "Description") || "";
      const tagClass = extractL5kAttr(attrs, "Class") || "";
      const isClassSafety =
        forceSafetyClass || tagClass.toLowerCase() === "safety";
      const effectiveScope =
        isClassSafety && !scope.includes("[Safety]")
          ? `${scope} [Safety]`
          : scope;
      tags.push({
        name,
        dataType: "ALIAS",
        scope: effectiveScope,
        description,
        direction: scope === "Controller" ? "GLOBAL" : "LOCAL",
        initialValue: target,
        isSafety:
          isClassSafety ||
          /^F_[A-Za-z0-9_]/.test(name) ||
          /safe|estop|e_stop|guard|sil|pld|ple/i.test(name + " " + description),
        usageCount: 0,
        writeCount: 0,
        readCount: 0,
      });
      continue;
    }

    const stdMatch = cleaned.match(
      /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z_][A-Za-z0-9_[\],.]*)\s*(?:\(([\s\S]*?)\))?\s*(?::=\s*([\s\S]*))?$/
    );
    if (stdMatch) {
      const name = stdMatch[1].trim();
      const dataType = stdMatch[2].trim();
      const attrs = stdMatch[3] || "";
      const initialValue = stdMatch[4]?.trim();
      const description = extractL5kAttr(attrs, "Description") || "";
      const tagClass = extractL5kAttr(attrs, "Class") || "";
      const isClassSafety =
        forceSafetyClass || tagClass.toLowerCase() === "safety";
      const effectiveScope =
        isClassSafety && !scope.includes("[Safety]")
          ? `${scope} [Safety]`
          : scope;
      tags.push({
        name,
        dataType,
        scope: effectiveScope,
        description,
        direction: scope === "Controller" ? "GLOBAL" : "LOCAL",
        initialValue,
        isSafety:
          isClassSafety ||
          /^F_[A-Za-z0-9_]/.test(name) ||
          /safe|estop|e_stop|guard|sil|pld|ple/i.test(name + " " + description),
        usageCount: 0,
        writeCount: 0,
        readCount: 0,
      });
    }
  }

  return tags;
}

export function parseRockwellL5K(
  fileName: string,
  content: string
): ParsedPlcProject {
  const normalized = content.replace(/\r\n/g, "\n");
  const rawLines = normalized.split("\n");

  let projectName = fileName.replace(/\.[^.]+$/, "");
  let controllerType: string | undefined;
  let firmwareVersion: string | undefined;

  const ieVerMatch = normalized.match(/\bIE_VER\s*:=\s*([0-9.]+)/i);
  if (ieVerMatch) {
    firmwareVersion = `L5K IE v${ieVerMatch[1]}`;
  }

  const ioModules: string[] = [];
  const tags: ParsedTag[] = [];
  const routines: ParsedRoutine[] = [];
  const tasks: ParsedTask[] = [];

  let currentProgram: string | null = null;
  let currentProgramIsSafety = false;
  let skipDepth = 0;
  let i = 0;

  const readHeaderAttrs = (startLine: string): string => {
    let header = startLine;
    if (header.includes("(")) {
      while (!hasBalancedParens(header) && i + 1 < rawLines.length) {
        i++;
        header += "\n" + rawLines[i];
      }
    }
    const parenIdx = header.indexOf("(");
    const closeIdx = header.lastIndexOf(")");
    return parenIdx !== -1 && closeIdx > parenIdx
      ? header.slice(parenIdx + 1, closeIdx)
      : "";
  };

  for (; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith("//")) continue;

    // Skip DATATYPE / ADD_ON_INSTRUCTION_DEFINITION / CONFIG / ALARM_DEFINITIONS blocks cleanly
    if (skipDepth > 0) {
      if (
        /^(?:DATATYPE|ADD_ON_INSTRUCTION_DEFINITION|ALARM_DEFINITIONS|PARAMETER_CONNECTIONS)\b/i.test(
          trimmed
        )
      ) {
        skipDepth++;
      } else if (
        /^(?:END_DATATYPE|END_ADD_ON_INSTRUCTION_DEFINITION|END_ALARM_DEFINITIONS|END_PARAMETER_CONNECTIONS)\b/i.test(
          trimmed
        )
      ) {
        skipDepth--;
      }
      continue;
    }

    if (
      /^(?:DATATYPE|ADD_ON_INSTRUCTION_DEFINITION|ALARM_DEFINITIONS|PARAMETER_CONNECTIONS)\b/i.test(
        trimmed
      )
    ) {
      skipDepth = 1;
      continue;
    }

    const ctrlMatch = trimmed.match(/^CONTROLLER\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (ctrlMatch) {
      projectName = ctrlMatch[1];
      const attrs = readHeaderAttrs(trimmed);
      const proc = extractL5kAttr(attrs, "ProcessorType");
      if (proc) controllerType = proc;
      const major = extractL5kAttr(attrs, "Major");
      const minor = extractL5kAttr(attrs, "Minor");
      if (major !== undefined) {
        firmwareVersion = `v${major}${minor !== undefined ? `.${minor}` : ""}`;
      }
      continue;
    }

    const modMatch = trimmed.match(/^MODULE\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (modMatch) {
      const modName = modMatch[1];
      const attrs = readHeaderAttrs(trimmed);
      const cat = extractL5kAttr(attrs, "CatalogNumber");
      ioModules.push(cat ? `${modName} (${cat})` : modName);
      // Advance to END_MODULE
      while (i + 1 < rawLines.length && !/\bEND_MODULE\b/i.test(rawLines[i])) {
        i++;
      }
      continue;
    }

    const progMatch = trimmed.match(/^PROGRAM\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (progMatch) {
      currentProgram = progMatch[1];
      const progAttrs = readHeaderAttrs(trimmed);
      const progClass = extractL5kAttr(progAttrs, "Class") || "";
      currentProgramIsSafety =
        progClass.toLowerCase() === "safety" ||
        /safety_?program|^safety(?:_|$)/i.test(currentProgram);
      continue;
    }

    if (/^END_PROGRAM\b/i.test(trimmed)) {
      currentProgram = null;
      currentProgramIsSafety = false;
      continue;
    }

    if (/^TAG\b/i.test(trimmed)) {
      const tagScope = currentProgram || "Controller";
      const bodyLines: string[] = [];
      while (i + 1 < rawLines.length) {
        i++;
        const nextTrim = rawLines[i].trim();
        if (/^END_TAG\b/i.test(nextTrim)) break;
        bodyLines.push(rawLines[i]);
      }
      tags.push(
        ...parseL5kTagStatements(
          bodyLines.join("\n"),
          tagScope,
          currentProgramIsSafety
        )
      );
      continue;
    }

    const routineMatch = trimmed.match(/^ROUTINE\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (routineMatch) {
      const rName = routineMatch[1];
      const progName = currentProgram || "MainProgram";
      const attrs = readHeaderAttrs(trimmed);
      const rawType = (extractL5kAttr(attrs, "Type") || "").toUpperCase();

      const bodyLines: string[] = [];
      while (i + 1 < rawLines.length) {
        i++;
        const nextTrim = rawLines[i].trim();
        if (/^END_ROUTINE\b/i.test(nextTrim)) break;
        bodyLines.push(rawLines[i]);
      }

      const hasNRungs = bodyLines.some((l) => /^\s*N:/i.test(l));
      const inferredType =
        rawType ||
        (hasNRungs
          ? "RLL"
          : bodyLines.some((l) => /:=|\bEND_IF\b|\bEND_CASE\b/i.test(l))
            ? "ST"
            : "RLL");

      const language: PlcLanguage =
        inferredType === "RLL"
          ? "LD"
          : inferredType === "ST"
            ? "ST"
            : inferredType === "FBD"
              ? "FBD"
              : inferredType === "SFC"
                ? "SFC"
                : "MIXED";

      const lines: CodeLine[] = [];
      const rungs: ParsedRung[] = [];
      let commentLineCount = 0;
      let codeLineCount = 0;

      if (language === "LD" && hasNRungs) {
        let pendingComment = "";
        let lineNum = 1;
        let idx = 0;
        while (idx < bodyLines.length) {
          const bTrim = bodyLines[idx].trim();
          if (!bTrim) {
            idx++;
            continue;
          }
          if (/^RC:/i.test(bTrim)) {
            let rcAcc = bTrim.replace(/^RC:\s*/i, "");
            while (
              !hasUnquotedTerminator(rcAcc, ";") &&
              idx + 1 < bodyLines.length &&
              !/^\s*(?:N:|RC:)/i.test(bodyLines[idx + 1])
            ) {
              idx++;
              rcAcc += " " + bodyLines[idx].trim();
            }
            const cleanRc = rcAcc
              .replace(/;\s*$/, "")
              .replace(/^"/, "")
              .replace(/"$/, "");
            pendingComment = unescapeL5kString(cleanRc);
            idx++;
            continue;
          }
          if (/^N:/i.test(bTrim)) {
            let rungAcc = bTrim.replace(/^N:\s*/i, "");
            while (
              !hasUnquotedTerminator(rungAcc, ";") &&
              idx + 1 < bodyLines.length &&
              !/^\s*(?:N:|RC:)/i.test(bodyLines[idx + 1])
            ) {
              idx++;
              rungAcc += " " + bodyLines[idx].trim();
            }
            const rungText = rungAcc.trim();
            const num = rungs.length;
            if (pendingComment) {
              lines.push({
                lineNumber: lineNum++,
                text: `// [Rung ${num}] ${pendingComment}`,
                rungNumber: num,
                comment: pendingComment,
              });
              commentLineCount++;
            }
            const rungCodeLine = lineNum++;
            lines.push({
              lineNumber: rungCodeLine,
              text: `Rung ${num}: ${rungText}`,
              rungNumber: num,
            });
            codeLineCount++;
            rungs.push({
              number: num,
              comment: pendingComment || undefined,
              text: rungText,
              lineNumber: rungCodeLine,
            });
            pendingComment = "";
            idx++;
            continue;
          }
          idx++;
        }
      } else {
        // ST / FBD / SFC body in L5K (strip Rockwell single-quote wrappers per line if present)
        const stLines = bodyLines.map((l) => {
          const t = l.trim();
          if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) {
            return t.slice(1, -1).replace(/\$'/g, "'").replace(/''/g, "'");
          }
          if (t.startsWith("ST_LINE:")) {
            return t.replace(/^ST_LINE:\s*/i, "").replace(/^'/, "").replace(/';?$/, "");
          }
          return l;
        });
        const built = buildCodeLinesFromText(stLines.join("\n").trim());
        lines.push(...built.lines);
        commentLineCount = built.commentLineCount;
        codeLineCount = built.codeLineCount;
      }

      const rawCode = lines.map((l) => l.text).join("\n");
      const rClass = extractL5kAttr(attrs, "Class") || "";
      const isSafetyRoutine =
        currentProgramIsSafety || rClass.toLowerCase() === "safety";
      routines.push({
        id: `${progName}::${rName}`,
        name: rName,
        program: progName,
        blockType: isSafetyRoutine
          ? `Safety Routine (${inferredType})`
          : `Routine (${inferredType})`,
        language,
        rawCode,
        lines,
        rungs,
        commentLineCount,
        codeLineCount,
        complexity: estimateComplexity(rawCode, language),
      });
      continue;
    }

    const taskMatch = trimmed.match(/^TASK\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    if (taskMatch) {
      const tName = taskMatch[1];
      const attrs = readHeaderAttrs(trimmed);
      const rawType = (extractL5kAttr(attrs, "Type") || "UNKNOWN").toUpperCase();
      const type: ParsedTask["type"] =
        rawType === "CONTINUOUS" ||
        rawType === "PERIODIC" ||
        rawType === "EVENT"
          ? rawType
          : "UNKNOWN";
      const rateRaw = extractL5kAttr(attrs, "Rate");
      const prioRaw = extractL5kAttr(attrs, "Priority");
      const wdRaw = extractL5kAttr(attrs, "Watchdog");
      const scheduledPrograms: string[] = [];

      while (i + 1 < rawLines.length) {
        i++;
        const nextTrim = rawLines[i].trim();
        if (/^END_TASK\b/i.test(nextTrim)) break;
        const pClean = nextTrim.replace(/;$/, "").trim();
        if (pClean && !pClean.startsWith("//")) {
          scheduledPrograms.push(pClean);
        }
      }

      tasks.push({
        name: tName,
        type,
        rateMs: rateRaw !== undefined && !Number.isNaN(Number(rateRaw)) ? Number(rateRaw) : undefined,
        priority: prioRaw !== undefined && !Number.isNaN(Number(prioRaw)) ? Number(prioRaw) : undefined,
        watchdogMs: wdRaw !== undefined && !Number.isNaN(Number(wdRaw)) ? Number(wdRaw) : undefined,
        programs: scheduledPrograms,
      });
      continue;
    }
  }

  // Fallback if partial L5K snippet had bare N: rungs without ROUTINE wrapper
  if (routines.length === 0 && /^\s*N:/im.test(normalized)) {
    const lines: CodeLine[] = [];
    const rungs: ParsedRung[] = [];
    let pendingComment = "";
    let lineNum = 1;
    let commentLineCount = 0;
    let codeLineCount = 0;
    for (const rl of rawLines) {
      const t = rl.trim();
      if (/^RC:/i.test(t)) {
        pendingComment = unescapeL5kString(
          t.replace(/^RC:\s*/i, "").replace(/;\s*$/, "").replace(/^"/, "").replace(/"$/, "")
        );
      } else if (/^N:/i.test(t)) {
        const text = t.replace(/^N:\s*/i, "").trim();
        const num = rungs.length;
        if (pendingComment) {
          lines.push({
            lineNumber: lineNum++,
            text: `// [Rung ${num}] ${pendingComment}`,
            rungNumber: num,
            comment: pendingComment,
          });
          commentLineCount++;
        }
        const rungCodeLine = lineNum++;
        lines.push({
          lineNumber: rungCodeLine,
          text: `Rung ${num}: ${text}`,
          rungNumber: num,
        });
        codeLineCount++;
        rungs.push({
          number: num,
          comment: pendingComment || undefined,
          text,
          lineNumber: rungCodeLine,
        });
        pendingComment = "";
      }
    }
    const rawCode = lines.map((l) => l.text).join("\n");
    routines.push({
      id: "MainProgram::MainRoutine",
      name: "MainRoutine",
      program: "MainProgram",
      blockType: "Routine (RLL)",
      language: "LD",
      rawCode,
      lines,
      rungs,
      commentLineCount,
      codeLineCount,
      complexity: estimateComplexity(rawCode, "LD"),
    });
  }

  return finalizeProject({
    platform: "rockwell",
    fileName,
    content,
    projectName,
    controllerType: controllerType || "ControlLogix / CompactLogix (L5K)",
    firmwareVersion,
    routines,
    tags,
    tasks,
    ioModules,
  });
}

function formatSiemensAddress(addr: Record<string, unknown>): string {
  const areaRaw = String(addr["@_Area"] || "").toLowerCase();
  const isPeriphery =
    areaRaw === "peripheryinput" || areaRaw === "peripheryoutput";
  const area =
    areaRaw === "input" || areaRaw === "peripheryinput"
      ? "I"
      : areaRaw === "output" || areaRaw === "peripheryoutput"
        ? "Q"
        : areaRaw === "memory"
          ? "M"
          : "M";
  const typeRaw = String(addr["@_Type"] || "Bool").toLowerCase();
  const bitOffset = Number(addr["@_BitOffset"] ?? 0);
  const suffix = isPeriphery ? ":P" : "";
  if (typeRaw === "bool") {
    const byteIdx = Math.floor(bitOffset / 8);
    const bitIdx = bitOffset % 8;
    return `%${area}${byteIdx}.${bitIdx}${suffix}`;
  }
  const sizeChar =
    typeRaw === "byte"
      ? "B"
      : typeRaw === "word" || typeRaw === "int" || typeRaw === "uint"
        ? "W"
        : "D";
  return `%${area}${sizeChar}${Math.floor(bitOffset / 8)}${suffix}`;
}

function extractOrderedNodeText(nodes: unknown[]): string {
  let out = "";
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const rec = node as Record<string, unknown>;
    if ("#text" in rec) {
      out += String(rec["#text"]);
      continue;
    }
    if ("__cdata" in rec) {
      out += Array.isArray(rec.__cdata)
        ? extractOrderedNodeText(rec.__cdata)
        : String(rec.__cdata);
      continue;
    }
    const tag = Object.keys(rec).find(
      (k) => k !== ":@" && k !== "#text" && k !== "__cdata" && k !== "?xml"
    );
    if (tag && Array.isArray(rec[tag])) {
      out += extractOrderedNodeText(rec[tag] as unknown[]);
    }
  }
  return out;
}

function serializeTiaOrderedNodes(
  nodes: unknown[],
  hasTokenSiblings: boolean
): string {
  let out = "";
  let prevTag = "";

  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const rec = node as Record<string, unknown>;

    if ("#text" in rec) {
      const t = String(rec["#text"]);
      if (!hasTokenSiblings || t.trim().length > 0) {
        out += t;
      }
      continue;
    }
    if ("__cdata" in rec) {
      out += Array.isArray(rec.__cdata)
        ? extractOrderedNodeText(rec.__cdata)
        : String(rec.__cdata);
      continue;
    }

    const tag = Object.keys(rec).find(
      (k) => k !== ":@" && k !== "#text" && k !== "__cdata" && k !== "?xml"
    );
    if (!tag) continue;

    const attrs = (rec[":@"] as Record<string, unknown>) || {};
    const children = Array.isArray(rec[tag]) ? (rec[tag] as unknown[]) : [];
    const childHasTokens = children.some(
      (c) =>
        c &&
        typeof c === "object" &&
        ("Token" in (c as Record<string, unknown>) ||
          "Blank" in (c as Record<string, unknown>) ||
          "NewLine" in (c as Record<string, unknown>) ||
          "Access" in (c as Record<string, unknown>))
    );

    switch (tag) {
      case "Token": {
        out += String(attrs["@_Text"] ?? "");
        break;
      }
      case "Blank": {
        const count = Math.max(1, Number(attrs["@_Num"] ?? 1));
        out += " ".repeat(count);
        break;
      }
      case "NewLine": {
        const count = Math.max(1, Number(attrs["@_Num"] ?? 1));
        out += "\n".repeat(count);
        break;
      }
      case "LineComment": {
        out += "//" + extractOrderedNodeText(children);
        break;
      }
      case "Comment": {
        out += "(*" + extractOrderedNodeText(children) + "*)";
        break;
      }
      case "Component": {
        const compName = String(attrs["@_Name"] ?? "");
        if (prevTag === "Component" && !out.endsWith(".")) {
          out += ".";
        }
        out += compName;
        break;
      }
      case "Constant": {
        const valNode = children.find(
          (c) => c && typeof c === "object" && "ConstantValue" in (c as Record<string, unknown>)
        ) as Record<string, unknown> | undefined;
        if (valNode && Array.isArray(valNode.ConstantValue)) {
          out += extractOrderedNodeText(valNode.ConstantValue);
        } else {
          out += extractOrderedNodeText(children);
        }
        break;
      }
      case "ConstantValue": {
        out += extractOrderedNodeText(children);
        break;
      }
      case "ConstantType": {
        break;
      }
      case "Address": {
        out += formatSiemensAddress(attrs);
        break;
      }
      case "Access": {
        const scope = String(attrs["@_Scope"] ?? "");
        const inner = serializeTiaOrderedNodes(children, true).trim();
        if (scope === "LocalVariable" && inner && !inner.startsWith("#")) {
          out += `#${inner}`;
        } else {
          out += inner;
        }
        break;
      }
      case "Parameter": {
        const pName = String(attrs["@_Name"] ?? "");
        const inner = serializeTiaOrderedNodes(children, true);
        if (pName && !inner.trim().startsWith(pName)) {
          const trimmedInner = inner.trim();
          if (trimmedInner.startsWith(":=") || trimmedInner.startsWith("=>")) {
            out += `${pName} ${trimmedInner}`;
          } else if (trimmedInner.length > 0) {
            out += `${pName} := ${trimmedInner}`;
          } else {
            out += pName;
          }
        } else {
          out += inner;
        }
        break;
      }
      case "CallInfo": {
        const callName = String(attrs["@_Name"] ?? "");
        const instNode = children.find(
          (c) => c && typeof c === "object" && "Instance" in (c as Record<string, unknown>)
        ) as Record<string, unknown> | undefined;
        let targetName = callName;
        if (instNode) {
          const instAttrs = (instNode[":@"] as Record<string, unknown>) || {};
          const instChildren = Array.isArray(instNode.Instance)
            ? (instNode.Instance as unknown[])
            : [];
          const instText = serializeTiaOrderedNodes(instChildren, true).trim();
          if (instText) {
            targetName =
              String(instAttrs["@_Scope"] ?? "") === "LocalVariable" &&
              !instText.startsWith("#")
                ? `#${instText}`
                : instText;
          }
        }
        const nonInstChildren = children.filter((c) => c !== instNode);
        const hasParenTokens = nonInstChildren.some((c) => {
          if (!c || typeof c !== "object") return false;
          const cr = c as Record<string, unknown>;
          return (
            "Token" in cr &&
            String((cr[":@"] as Record<string, unknown> | undefined)?.["@_Text"] ?? "") === "("
          );
        });
        if (hasParenTokens) {
          out += targetName + serializeTiaOrderedNodes(nonInstChildren, true);
        } else {
          const params = nonInstChildren
            .map((c) => serializeTiaOrderedNodes([c], true).trim())
            .filter(Boolean);
          out += `${targetName}(${params.join(", ")})`;
        }
        break;
      }
      default: {
        out += serializeTiaOrderedNodes(children, childHasTokens || hasTokenSiblings);
        break;
      }
    }
    prevTag = tag;
  }

  return out;
}

function reconstructTiaStructuredText(rawStXml: string): string {
  const hasXmlTokens = /<(?:Token|Access|NewLine|Blank|LineComment|CallInfo)\b/i.test(
    rawStXml
  );
  if (!hasXmlTokens) {
    const parsed = xmlParser.parse(rawStXml);
    return extractText(parsed.StructuredText).trim();
  }
  const ordered = orderedXmlParser.parse(rawStXml);
  return serializeTiaOrderedNodes(ordered as unknown[], true).trim();
}

function extractTiaMultilingualText(
  container: Record<string, unknown>,
  compositionName: string
): string {
  const texts = toArray(
    (container.ObjectList as Record<string, unknown> | undefined)?.MultilingualText as
      | Record<string, unknown>
      | Record<string, unknown>[]
      | undefined
  );
  for (const mt of texts) {
    if (!mt || typeof mt !== "object") continue;
    if (
      String(mt["@_CompositionName"] || "").toLowerCase() !==
      compositionName.toLowerCase()
    ) {
      continue;
    }
    const items = toArray(
      (mt.ObjectList as Record<string, unknown> | undefined)?.MultilingualTextItem as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | undefined
    );
    const enItem =
      items.find((it) =>
        String((it?.AttributeList as Record<string, unknown> | undefined)?.Culture || "")
          .toLowerCase()
          .startsWith("en")
      ) || items[0];
    const txt = extractText(
      (enItem?.AttributeList as Record<string, unknown> | undefined)?.Text
    ).trim();
    if (txt) return txt;
  }
  return "";
}

function reconstructTiaFlgNet(flgNet: Record<string, unknown>): string {
  const partsObj = (flgNet.Parts || {}) as Record<string, unknown>;
  const wiresObj = (flgNet.Wires || {}) as Record<string, unknown>;

  const accessMap = new Map<string, string>();
  for (const acc of toArray(partsObj.Access as Record<string, unknown>[])) {
    if (!acc || typeof acc !== "object") continue;
    const uid = String(acc["@_UId"] ?? "");
    const scope = String(acc["@_Scope"] ?? "");
    if (!uid) continue;

    let label = "";
    const sym = acc.Symbol as Record<string, unknown> | undefined;
    if (sym?.Component) {
      const comps = toArray(sym.Component as Record<string, unknown>[])
        .map((c) => String(c?.["@_Name"] || ""))
        .filter(Boolean);
      label = comps.join(".");
      if (scope === "LocalVariable" && label && !label.startsWith("#")) {
        label = `#${label}`;
      }
    } else if (sym?.Address) {
      label = formatSiemensAddress(sym.Address as Record<string, unknown>);
    } else if (acc.Address) {
      label = formatSiemensAddress(acc.Address as Record<string, unknown>);
    } else if (acc.Constant) {
      const cObj = acc.Constant as Record<string, unknown>;
      label = extractText(cObj.ConstantValue).trim();
    } else if (acc["@_Name"]) {
      label = String(acc["@_Name"]);
    }
    if (label) accessMap.set(uid, label);
  }

  interface FlgPart {
    uid: string;
    name: string;
    negatedPins: Set<string>;
    instance?: string;
    callName?: string;
  }

  const partMap = new Map<string, FlgPart>();
  const partOrder: string[] = [];

  for (const p of toArray(partsObj.Part as Record<string, unknown>[])) {
    if (!p || typeof p !== "object") continue;
    const uid = String(p["@_UId"] ?? "");
    if (!uid) continue;
    const name = String(p["@_Name"] ?? "");
    const negatedPins = new Set(
      toArray(p.Negated as Record<string, unknown>[]).map((n) =>
        String(n?.["@_Name"] || "").toLowerCase()
      )
    );
    let instance: string | undefined;
    const instObj = p.Instance as Record<string, unknown> | undefined;
    if (instObj?.Component) {
      const comps = toArray(instObj.Component as Record<string, unknown>[])
        .map((c) => String(c?.["@_Name"] || ""))
        .filter(Boolean);
      const rawInst = comps.join(".");
      instance =
        String(instObj["@_Scope"] ?? "") === "LocalVariable" && rawInst
          ? `#${rawInst}`
          : rawInst;
    }
    partMap.set(uid, { uid, name, negatedPins, instance });
    partOrder.push(uid);
  }

  for (const c of toArray(partsObj.Call as Record<string, unknown>[])) {
    if (!c || typeof c !== "object") continue;
    const uid = String(c["@_UId"] ?? "");
    if (!uid) continue;
    const callInfo = (c.CallInfo || {}) as Record<string, unknown>;
    const callName = String(callInfo["@_Name"] ?? "Call");
    let instance: string | undefined;
    const instObj = callInfo.Instance as Record<string, unknown> | undefined;
    if (instObj?.Component) {
      const comps = toArray(instObj.Component as Record<string, unknown>[])
        .map((cm) => String(cm?.["@_Name"] || ""))
        .filter(Boolean);
      const rawInst = comps.join(".");
      instance =
        String(instObj["@_Scope"] ?? "") === "LocalVariable" && rawInst
          ? `#${rawInst}`
          : rawInst;
    }
    partMap.set(uid, {
      uid,
      name: "Call",
      negatedPins: new Set(),
      instance,
      callName,
    });
    partOrder.push(uid);
  }

  // Pin bindings: partUid -> pinNameLower -> operand string
  const partPinAccess = new Map<string, Map<string, string>>();
  // Upstream connections: targetPartUid -> targetPinLower -> Array<sourcePartUid>
  const upstreamByPin = new Map<string, Map<string, string[]>>();
  const consumedParts = new Set<string>();

  const setPinAccess = (pUid: string, pin: string, val: string) => {
    const m = partPinAccess.get(pUid) || new Map<string, string>();
    m.set(pin.toLowerCase(), val);
    partPinAccess.set(pUid, m);
  };
  const addUpstream = (targetUid: string, targetPin: string, srcUid: string) => {
    const m = upstreamByPin.get(targetUid) || new Map<string, string[]>();
    const list = m.get(targetPin.toLowerCase()) || [];
    if (!list.includes(srcUid)) list.push(srcUid);
    m.set(targetPin.toLowerCase(), list);
    upstreamByPin.set(targetUid, m);
    consumedParts.add(srcUid);
  };

  const outputPinNames = new Set(["out", "q", "eno", "out1", "qu", "qd"]);

  for (const w of toArray(wiresObj.Wire as Record<string, unknown>[])) {
    if (!w || typeof w !== "object") continue;
    const identCons = toArray(w.IdentCon as Record<string, unknown>[]);
    const nameCons = toArray(w.NameCon as Record<string, unknown>[]);

    // Access -> Part pin wiring
    if (identCons.length > 0 && nameCons.length > 0) {
      const op = accessMap.get(String(identCons[0]?.["@_UId"] ?? ""));
      if (op) {
        for (const nc of nameCons) {
          const pUid = String(nc?.["@_UId"] ?? "");
          const pName = String(nc?.["@_Name"] ?? "");
          if (pUid && pName) setPinAccess(pUid, pName, op);
        }
      }
      continue;
    }

    // Part output -> Part input wiring (handles parallel OR wire merges!)
    if (nameCons.length >= 2) {
      const sources = nameCons.filter((nc) =>
        outputPinNames.has(String(nc?.["@_Name"] || "").toLowerCase())
      );
      const targets = nameCons.filter(
        (nc) => !outputPinNames.has(String(nc?.["@_Name"] || "").toLowerCase())
      );
      if (sources.length > 0 && targets.length > 0) {
        for (const src of sources) {
          const sUid = String(src?.["@_UId"] ?? "");
          for (const tgt of targets) {
            const tUid = String(tgt?.["@_UId"] ?? "");
            const tPin = String(tgt?.["@_Name"] ?? "in");
            if (sUid && tUid && sUid !== tUid) {
              addUpstream(tUid, tPin, sUid);
            }
          }
        }
      }
    }
  }

  const renderPart = (uid: string, visited = new Set<string>()): string => {
    if (visited.has(uid)) return "";
    visited.add(uid);
    const part = partMap.get(uid);
    if (!part) return "";

    const pins = partPinAccess.get(uid) || new Map<string, string>();
    const ups = upstreamByPin.get(uid) || new Map<string, string[]>();
    const pNameLower = part.name.toLowerCase();

    const renderInChain = (pinKey = "in"): string => {
      const srcUids = ups.get(pinKey) || [];
      if (srcUids.length === 0) return "";
      if (srcUids.length === 1) return renderPart(srcUids[0], new Set(visited));
      const branches = srcUids
        .map((s) => renderPart(s, new Set(visited)))
        .filter(Boolean);
      return branches.length > 1 ? `[${branches.join(",")}]` : branches[0] || "";
    };

    const op = pins.get("operand") || pins.get("in") || "";

    if (pNameLower === "contact") {
      const prefix = renderInChain("in");
      const inst = part.negatedPins.has("operand")
        ? `XIO(${op || "Unknown"})`
        : `XIC(${op || "Unknown"})`;
      return `${prefix}${inst}`;
    }
    if (pNameLower === "coil") {
      const prefix = renderInChain("in");
      return `${prefix}OTE(${op || "Unknown"})`;
    }
    if (pNameLower === "scoil" || pNameLower === "s" || pNameLower === "sr") {
      const prefix = renderInChain("in") || renderInChain("s");
      return `${prefix}OTL(${op || "Unknown"})`;
    }
    if (pNameLower === "rcoil" || pNameLower === "r") {
      const prefix = renderInChain("in") || renderInChain("r");
      return `${prefix}OTU(${op || "Unknown"})`;
    }
    if (pNameLower === "o") {
      // Multi-input OR gate
      const branches: string[] = [];
      const inKeys = new Set<string>([...pins.keys(), ...ups.keys()]);
      for (const k of [...inKeys].sort()) {
        if (!/^in\d*$/i.test(k)) continue;
        if (ups.has(k)) {
          const b = renderInChain(k);
          if (b) branches.push(b);
        } else if (pins.has(k)) {
          const val = pins.get(k)!;
          branches.push(
            part.negatedPins.has(k) ? `XIO(${val})` : `XIC(${val})`
          );
        }
      }
      return branches.length > 1 ? `[${branches.join(",")}]` : branches[0] || "";
    }
    if (pNameLower === "a") {
      const seq: string[] = [];
      const inKeys = new Set<string>([...pins.keys(), ...ups.keys()]);
      for (const k of [...inKeys].sort()) {
        if (!/^in\d*$/i.test(k)) continue;
        if (ups.has(k)) {
          const b = renderInChain(k);
          if (b) seq.push(b);
        } else if (pins.has(k)) {
          const val = pins.get(k)!;
          seq.push(part.negatedPins.has(k) ? `XIO(${val})` : `XIC(${val})`);
        }
      }
      return seq.join("");
    }
    if (
      ["ton", "tof", "tp", "tonr", "ctu", "ctd", "ctud"].includes(pNameLower)
    ) {
      const prefix =
        renderInChain("in") || renderInChain("cu") || renderInChain("cd");
      const inst = part.instance || pins.get("instance") || "TimerInst";
      const extras: string[] = [];
      if (pins.get("in")) extras.push(`IN := ${pins.get("in")}`);
      if (pins.get("pt")) extras.push(`PT := ${pins.get("pt")}`);
      if (pins.get("pv")) extras.push(`PV := ${pins.get("pv")}`);
      return `${prefix}${part.name.toUpperCase()}(${inst}${
        extras.length ? `, ${extras.join(", ")}` : ""
      })`;
    }
    if (["eq", "ne", "gt", "ge", "lt", "le"].includes(pNameLower)) {
      const map: Record<string, string> = {
        eq: "EQU",
        ne: "NEQ",
        gt: "GRT",
        ge: "GEQ",
        lt: "LES",
        le: "LEQ",
      };
      const prefix = renderInChain("pre") || renderInChain("in");
      return `${prefix}${map[pNameLower]}(${pins.get("in1") || "?"},${pins.get("in2") || "?"})`;
    }
    if (["div", "mul", "add", "sub"].includes(pNameLower)) {
      const prefix = renderInChain("en");
      return `${prefix}${part.name.toUpperCase()}(${pins.get("in1") || "?"},${pins.get("in2") || "?"},${pins.get("out") || "res"})`;
    }
    if (pNameLower === "move") {
      const prefix = renderInChain("en");
      return `${prefix}MOV(${pins.get("in") || "?"},${pins.get("out1") || pins.get("out") || "?"})`;
    }
    if (pNameLower === "call") {
      const prefix = renderInChain("en");
      const target = part.instance || part.callName || "Call";
      const args = [...pins.entries()].map(([k, v]) => `${k.toUpperCase()} := ${v}`);
      return `${prefix}${target}(${args.join(", ")})`;
    }

    const prefix = renderInChain("in") || renderInChain("en");
    const args = [...pins.values()].join(",");
    return `${prefix}${part.name}(${args})`;
  };

  const sinkUids = partOrder.filter((uid) => !consumedParts.has(uid));
  const rendered = (sinkUids.length > 0 ? sinkUids : partOrder)
    .map((uid) => renderPart(uid))
    .filter(Boolean);

  return rendered.length > 0 ? `${rendered.join(" ")};` : "";
}

export function parseSiemensTiaOpennessXml(
  fileName: string,
  content: string
): ParsedPlcProject {
  const normalized = content.replace(/\r\n/g, "\n");
  const parsedRoot = xmlParser.parse(normalized);
  const doc = parsedRoot.Document || parsedRoot;
  const engVer = doc?.Engineering?.["@_version"];
  const firmwareVersion = engVer ? `TIA Portal ${engVer}` : undefined;

  const tags: ParsedTag[] = [];
  const routines: ParsedRoutine[] = [];
  const tasks: ParsedTask[] = [];
  let projectName = fileName.replace(/\.[^.]+$/, "");

  const blockRegex =
    /<SW\.Blocks\.(OB|FB|FC|GlobalDB|InstanceDB)\b[^>]*>[\s\S]*?<\/SW\.Blocks\.\1>/gi;
  const blockMatches = [...normalized.matchAll(blockRegex)];

  for (const bm of blockMatches) {
    const blockKind = bm[1].toUpperCase();
    const blockXml = bm[0];
    const parsedBlock = xmlParser.parse(blockXml);
    const blockObj =
      parsedBlock[`SW.Blocks.${bm[1]}`] ||
      Object.values(parsedBlock)[0] ||
      {};
    const attrList = (blockObj.AttributeList || {}) as Record<string, unknown>;
    const blockName =
      extractText(attrList.Name).trim() || `${blockKind}_${routines.length + 1}`;
    const blockNumber = extractText(attrList.Number).trim();
    const progLangRaw = extractText(attrList.ProgrammingLanguage)
      .trim()
      .toUpperCase();

    if (routines.length === 0) {
      projectName = blockName;
    }

    // Parse TIA Openness Interface Sections -> ParsedTag[]
    const sections = toArray(
      (
        (attrList.Interface as Record<string, unknown> | undefined)?.Sections as
          | Record<string, unknown>
          | undefined
      )?.Section as Record<string, unknown>[]
    );

    const dirMap: Record<string, ParsedTag["direction"]> = {
      input: "INPUT",
      output: "OUTPUT",
      inout: "INOUT",
      static: "LOCAL",
      temp: "TEMP",
      constant: "LOCAL",
      return: "OUTPUT",
    };

    for (const sec of sections) {
      if (!sec || typeof sec !== "object") continue;
      const secName = String(sec["@_Name"] || "").toLowerCase();
      const direction = dirMap[secName] || "LOCAL";
      for (const mem of toArray(sec.Member as Record<string, unknown>[])) {
        if (!mem || typeof mem !== "object") continue;
        const mName = String(mem["@_Name"] || "").trim();
        if (!mName || mName === "Ret_Val") continue;
        const dataType = String(mem["@_Datatype"] || "UNKNOWN").replace(/^"|"$/g, "");
        const startVal = extractText(mem.StartValue).trim() || undefined;
        const commentList = toArray(
          (mem.Comment as Record<string, unknown> | undefined)?.MultiLanguageText as
            | Record<string, unknown>[]
        );
        const enComment =
          commentList.find((c) =>
            String(c?.["@_Lang"] || "").toLowerCase().startsWith("en")
          ) || commentList[0];
        const description = extractText(enComment).trim();

        tags.push({
          name: mName,
          dataType,
          scope: blockName,
          description,
          direction,
          initialValue: startVal,
          isSafety:
            /^F_[A-Za-z0-9_]/.test(mName) ||
            /safe|estop|e_stop|guard|sil|pld|ple/i.test(
              mName + " " + description
            ),
          usageCount: 0,
          writeCount: 0,
          readCount: 0,
        });
      }
    }

    // Record OB tasks (OB1 cyclic, OB30-OB38 periodic, OB100 startup)
    if (blockKind === "OB") {
      const obNum = Number(blockNumber || 0);
      const cyclicTimeUs = Number(extractText(attrList.CyclicTime) || 0);
      const taskType: ParsedTask["type"] =
        obNum >= 30 && obNum <= 38
          ? "PERIODIC"
          : obNum === 1 || /main/i.test(blockName)
            ? "CYCLIC"
            : obNum === 100 || /startup/i.test(blockName)
              ? "EVENT"
              : "CYCLIC";
      tasks.push({
        name: blockNumber ? `OB${blockNumber} (${blockName})` : blockName,
        type: taskType,
        rateMs: cyclicTimeUs > 0 ? Math.round(cyclicTimeUs / 1000) : undefined,
        programs: [blockName],
      });
    }

    if (blockKind === "GLOBALDB" || blockKind === "INSTANCEDB") {
      continue;
    }

    // Parse CompileUnits inside blockXml preserving raw <StructuredText>
    const cuRegex =
      /<SW\.Blocks\.CompileUnit\b[^>]*>[\s\S]*?<\/SW\.Blocks\.CompileUnit>/gi;
    const cuMatches = [...blockXml.matchAll(cuRegex)];

    const sclChunks: string[] = [];
    const ladLines: CodeLine[] = [];
    const ladRungs: ParsedRung[] = [];
    let ladCommentCount = 0;
    let ladCodeCount = 0;
    let ladLineNum = 1;
    let hasFlgNet = false;
    let hasStructuredText = false;

    for (const cum of cuMatches) {
      const cuXml = cum[0];
      const cuParsed = xmlParser.parse(cuXml);
      const cuObj = (cuParsed["SW.Blocks.CompileUnit"] || {}) as Record<string, unknown>;
      const title = extractTiaMultilingualText(cuObj, "Title");
      const comment = extractTiaMultilingualText(cuObj, "Comment");
      const headerNote = [title, comment].filter(Boolean).join(" — ");

      const stMatch = cuXml.match(/<StructuredText\b[^>]*>[\s\S]*?<\/StructuredText>/i);
      if (stMatch) {
        hasStructuredText = true;
        const reconstructed = reconstructTiaStructuredText(stMatch[0]);
        if (headerNote) {
          sclChunks.push(`// ${headerNote}`);
        }
        if (reconstructed) {
          sclChunks.push(reconstructed);
        }
        continue;
      }

      const netSource = (
        (cuObj.AttributeList as Record<string, unknown> | undefined)?.NetworkSource || {}
      ) as Record<string, unknown>;
      if (netSource.FlgNet) {
        hasFlgNet = true;
        const rungText = reconstructTiaFlgNet(
          netSource.FlgNet as Record<string, unknown>
        );
        const num = ladRungs.length;
        if (headerNote) {
          ladLines.push({
            lineNumber: ladLineNum++,
            text: `// [Rung ${num}] ${headerNote}`,
            rungNumber: num,
            comment: headerNote,
          });
          ladCommentCount++;
        }
        if (rungText) {
          const codeLn = ladLineNum++;
          ladLines.push({
            lineNumber: codeLn,
            text: `Rung ${num}: ${rungText}`,
            rungNumber: num,
          });
          ladCodeCount++;
          ladRungs.push({
            number: num,
            comment: headerNote || undefined,
            text: rungText,
            lineNumber: codeLn,
          });
        }
      }
    }

    const routineDisplayName =
      blockKind === "OB" && blockNumber === "100" && !/ob100/i.test(blockName)
        ? `OB100_${blockName}`
        : blockName;

    if (hasFlgNet && !hasStructuredText) {
      const rawCode = ladLines.map((l) => l.text).join("\n");
      const lang: PlcLanguage = progLangRaw === "FBD" ? "FBD" : "LD";
      routines.push({
        id: `${blockKind}::${routineDisplayName}`,
        name: routineDisplayName,
        program: projectName,
        blockType: `${blockKind} (${progLangRaw || lang})`,
        language: lang,
        rawCode,
        lines: ladLines,
        rungs: ladRungs,
        commentLineCount: ladCommentCount,
        codeLineCount: ladCodeCount,
        complexity: estimateComplexity(rawCode, lang),
      });
    } else {
      const combinedCode = [
        ...sclChunks,
        ...ladLines.map((l) => l.text),
      ]
        .join("\n")
        .trim();
      const built = buildCodeLinesFromText(combinedCode);
      const lang: PlcLanguage =
        progLangRaw === "STL" || progLangRaw === "AWL"
          ? "AWL"
          : hasFlgNet && hasStructuredText
            ? "MIXED"
            : "SCL";
      routines.push({
        id: `${blockKind}::${routineDisplayName}`,
        name: routineDisplayName,
        program: projectName,
        blockType: `${blockKind} (${progLangRaw || lang})`,
        language: lang,
        rawCode: combinedCode,
        lines: built.lines,
        rungs: ladRungs,
        commentLineCount: built.commentLineCount,
        codeLineCount: built.codeLineCount,
        complexity: estimateComplexity(combinedCode, lang),
      });
    }
  }

  return finalizeProject({
    platform: "siemens",
    fileName,
    content,
    projectName,
    controllerType: "SIMATIC S7-1500 / S7-1200 (TIA Openness XML)",
    firmwareVersion,
    routines,
    tags,
    tasks,
    ioModules: [],
  });
}

function collectSchneiderPartItems(
  node: unknown,
  acc: Array<{ partNumber: string; family?: string }>
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectSchneiderPartItems(item, acc);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.partItem) {
    for (const pi of toArray(obj.partItem as Record<string, unknown>[])) {
      if (pi && typeof pi === "object" && pi["@_partNumber"]) {
        acc.push({
          partNumber: String(pi["@_partNumber"]),
          family: pi["@_family"] ? String(pi["@_family"]) : undefined,
        });
      }
    }
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === "partItem" || k.startsWith("@_")) continue;
    if (v && typeof v === "object") {
      collectSchneiderPartItems(v, acc);
    }
  }
}

function parseSchneiderVariables(
  varNodes: unknown,
  scope: string,
  defaultDirection: ParsedTag["direction"]
): ParsedTag[] {
  const tags: ParsedTag[] = [];
  for (const v of toArray(varNodes as Record<string, unknown>[])) {
    if (!v || typeof v !== "object") continue;
    const name = String(v["@_name"] || "").trim();
    if (!name) continue;
    const dataType = String(v["@_typeName"] || "UNKNOWN").trim();
    const topoAddr = String(v["@_topologicalAddress"] || "").trim();
    const description = extractText(v.comment).trim();
    const initObj = v.variableInit as Record<string, unknown> | undefined;
    const initialValue =
      initObj?.["@_value"] !== undefined
        ? String(initObj["@_value"])
        : extractText(v.variableInit).trim() || undefined;
    const direction: ParsedTag["direction"] = /^%I/i.test(topoAddr)
      ? "INPUT"
      : /^%Q/i.test(topoAddr)
        ? "OUTPUT"
        : defaultDirection;
    tags.push({
      name,
      dataType,
      scope,
      description,
      direction,
      initialValue,
      isSafety:
        /^F_[A-Za-z0-9_]/.test(name) ||
        /safe|estop|e_stop|guard|sil|pld|ple/i.test(
          name + " " + description
        ),
      usageCount: 0,
      writeCount: 0,
      readCount: 0,
    });
  }
  return tags;
}

function parseSchneiderLdNetwork(ldSource: Record<string, unknown>): {
  lines: CodeLine[];
  rungs: ParsedRung[];
  commentLineCount: number;
  codeLineCount: number;
} {
  const lines: CodeLine[] = [];
  const rungs: ParsedRung[] = [];
  let commentLineCount = 0;
  let codeLineCount = 0;
  let lineNum = 1;

  const network = (ldSource.networkLD || ldSource) as Record<string, unknown>;
  const typeLines = toArray(network.typeLine as Record<string, unknown>[]);
  const textBoxes = toArray(network.textBox as Record<string, unknown>[])
    .map((tb) => extractText(tb).trim())
    .filter(Boolean);

  interface LdRow {
    inputs: string[];
    outputs: string[];
    hasVLink: boolean;
  }

  const parsedRows: LdRow[] = [];
  for (const row of typeLines) {
    if (!row || typeof row !== "object") continue;
    const inputs: string[] = [];
    const outputs: string[] = [];

    for (const c of toArray(row.contact as Record<string, unknown>[])) {
      const vName = String(c?.["@_contactVariableName"] || "").trim();
      if (!vName) continue;
      const cType = String(c?.["@_type"] || "openContact").toLowerCase();
      inputs.push(cType.includes("closed") ? `XIO(${vName})` : `XIC(${vName})`);
    }

    for (const cmp of toArray(row.compareBlock as Record<string, unknown>[])) {
      const expr = String(cmp?.["@_expression"] || extractText(cmp)).trim();
      if (expr) inputs.push(expr);
    }

    for (const op of toArray(row.operateBlock as Record<string, unknown>[])) {
      const expr = String(op?.["@_expression"] || extractText(op)).trim();
      if (expr) outputs.push(expr);
    }

    for (const ffb of toArray(row.FFBBlock as Record<string, unknown>[])) {
      const ffbType = String(ffb?.["@_typeName"] || "FFB").trim();
      const ffbInst = String(ffb?.["@_instanceName"] || "").trim();
      const params: string[] = [];
      for (const pin of toArray(
        (ffb?.descriptionFFB as Record<string, unknown> | undefined)?.inputVariable as
          | Record<string, unknown>[]
      )) {
        const pName = String(pin?.["@_formalParameter"] || "");
        const pVal = String(pin?.["@_effectiveParameter"] || "");
        if (pName && pVal) params.push(`${pName} := ${pVal}`);
      }
      outputs.push(
        `${ffbType}(${ffbInst}${params.length ? `, ${params.join(", ")}` : ""})`
      );
    }

    for (const coil of toArray(row.coil as Record<string, unknown>[])) {
      const vName = String(coil?.["@_coilVariableName"] || "").trim();
      if (!vName) continue;
      const cType = String(coil?.["@_type"] || "coil").toLowerCase();
      if (cType.includes("set")) outputs.push(`OTL(${vName})`);
      else if (cType.includes("reset")) outputs.push(`OTU(${vName})`);
      else outputs.push(`OTE(${vName})`);
    }

    const hasVLink = row.VLink !== undefined;
    if (inputs.length > 0 || outputs.length > 0) {
      parsedRows.push({ inputs, outputs, hasVLink });
    }
  }

  // Group parallel branch rows (a row with inputs only and no outputs merges as OR branch with its neighbor)
  let rIdx = 0;
  let tbIdx = 0;
  while (rIdx < parsedRows.length) {
    const cur = parsedRows[rIdx];
    const branchInputs: string[] = [];
    if (cur.inputs.length > 0) branchInputs.push(cur.inputs.join(""));
    const combinedOutputs = [...cur.outputs];

    let prevHasVLink = cur.hasVLink;
    while (
      rIdx + 1 < parsedRows.length &&
      (prevHasVLink ||
        (parsedRows[rIdx + 1].outputs.length === 0 &&
          parsedRows[rIdx + 1].inputs.length > 0))
    ) {
      rIdx++;
      const next = parsedRows[rIdx];
      if (next.inputs.length > 0) branchInputs.push(next.inputs.join(""));
      combinedOutputs.push(...next.outputs);
      prevHasVLink = next.hasVLink;
      if (!prevHasVLink) break;
    }

    const inputExpr =
      branchInputs.length > 1
        ? `[${branchInputs.join(",")}]`
        : branchInputs[0] || "";
    const rungText = `${inputExpr}${combinedOutputs.join("")};`;
    const num = rungs.length;
    const comment = textBoxes[tbIdx++];

    if (comment) {
      lines.push({
        lineNumber: lineNum++,
        text: `// [Rung ${num}] ${comment}`,
        rungNumber: num,
        comment,
      });
      commentLineCount++;
    }
    const codeLn = lineNum++;
    lines.push({
      lineNumber: codeLn,
      text: `Rung ${num}: ${rungText}`,
      rungNumber: num,
    });
    codeLineCount++;
    rungs.push({
      number: num,
      comment,
      text: rungText,
      lineNumber: codeLn,
    });
    rIdx++;
  }

  return { lines, rungs, commentLineCount, codeLineCount };
}

function parseSchneiderFbdNetwork(fbdSource: Record<string, unknown>): string {
  const network = (fbdSource.networkFBD || fbdSource) as Record<string, unknown>;
  const lines: string[] = [];
  for (const ffb of toArray(network.FFBBlock as Record<string, unknown>[])) {
    if (!ffb || typeof ffb !== "object") continue;
    const ffbType = String(ffb["@_typeName"] || "FFB");
    const ffbInst = String(ffb["@_instanceName"] || "");
    const desc = (ffb.descriptionFFB || {}) as Record<string, unknown>;
    const inParams = toArray(desc.inputVariable as Record<string, unknown>[])
      .map((p) => {
        const k = String(p?.["@_formalParameter"] || "");
        const v = String(p?.["@_effectiveParameter"] || "");
        return k && v ? `${k} := ${v}` : "";
      })
      .filter(Boolean);
    const outParams = toArray(desc.outputVariable as Record<string, unknown>[])
      .map((p) => {
        const k = String(p?.["@_formalParameter"] || "");
        const v = String(p?.["@_effectiveParameter"] || "");
        return k && v ? `${k} => ${v}` : "";
      })
      .filter(Boolean);
    const args = [...inParams, ...outParams].join(", ");
    lines.push(
      ffbInst ? `${ffbType}(${ffbInst}${args ? `, ${args}` : ""});` : `${ffbType}(${args});`
    );
  }
  return lines.join("\n");
}

export function parseSchneiderXef(
  fileName: string,
  content: string
): ParsedPlcProject {
  const parsed = xmlParser.parse(content);
  const root = (parsed.FEFExchangeFile || parsed) as Record<string, unknown>;
  const fileHeader = (root.fileHeader || {}) as Record<string, unknown>;
  const contentHeader = (root.contentHeader || {}) as Record<string, unknown>;

  const projectName =
    String(contentHeader["@_name"] || "").trim() ||
    fileName.replace(/\.[^.]+$/, "");
  const firmwareVersion =
    String(fileHeader["@_product"] || contentHeader["@_version"] || "").trim() ||
    undefined;

  const partItems: Array<{ partNumber: string; family?: string }> = [];
  collectSchneiderPartItems(root.IOConf, partItems);
  const controllerPart = partItems[0];
  const controllerType = controllerPart
    ? `Modicon (${controllerPart.partNumber})`
    : "Modicon M340 / M580 (EcoStruxure)";
  const ioModules = partItems.map((p) =>
    p.family ? `${p.partNumber} (${p.family})` : p.partNumber
  );

  const tags: ParsedTag[] = [];
  for (const db of toArray(root.dataBlock as Record<string, unknown>[])) {
    if (!db || typeof db !== "object") continue;
    tags.push(...parseSchneiderVariables(db.variables, "Global", "GLOBAL"));
  }

  const routines: ParsedRoutine[] = [];
  const programsByTask = new Map<string, string[]>();

  const pushRoutineFromSource = (
    sourceContainer: Record<string, unknown>,
    opts: { name: string; program: string; blockTypePrefix: string }
  ) => {
    if (sourceContainer.STSource !== undefined) {
      const code = extractText(sourceContainer.STSource).trim();
      const built = buildCodeLinesFromText(code);
      routines.push({
        id: `${opts.program}::${opts.name}`,
        name: opts.name,
        program: opts.program,
        blockType: `${opts.blockTypePrefix} (ST)`,
        language: "ST",
        rawCode: code,
        lines: built.lines,
        rungs: [],
        commentLineCount: built.commentLineCount,
        codeLineCount: built.codeLineCount,
        complexity: estimateComplexity(code, "ST"),
      });
    } else if (sourceContainer.LDSource !== undefined) {
      const ld = parseSchneiderLdNetwork(
        sourceContainer.LDSource as Record<string, unknown>
      );
      const rawCode = ld.lines.map((l) => l.text).join("\n");
      routines.push({
        id: `${opts.program}::${opts.name}`,
        name: opts.name,
        program: opts.program,
        blockType: `${opts.blockTypePrefix} (LD)`,
        language: "LD",
        rawCode,
        lines: ld.lines,
        rungs: ld.rungs,
        commentLineCount: ld.commentLineCount,
        codeLineCount: ld.codeLineCount,
        complexity: estimateComplexity(rawCode, "LD"),
      });
    } else if (sourceContainer.FBDSource !== undefined) {
      const code = parseSchneiderFbdNetwork(
        sourceContainer.FBDSource as Record<string, unknown>
      );
      const built = buildCodeLinesFromText(code);
      routines.push({
        id: `${opts.program}::${opts.name}`,
        name: opts.name,
        program: opts.program,
        blockType: `${opts.blockTypePrefix} (FBD)`,
        language: "FBD",
        rawCode: code,
        lines: built.lines,
        rungs: [],
        commentLineCount: built.commentLineCount,
        codeLineCount: built.codeLineCount,
        complexity: estimateComplexity(code, "FBD"),
      });
    } else if (sourceContainer.ILSource !== undefined) {
      const code = extractText(sourceContainer.ILSource).trim();
      const built = buildCodeLinesFromText(code);
      routines.push({
        id: `${opts.program}::${opts.name}`,
        name: opts.name,
        program: opts.program,
        blockType: `${opts.blockTypePrefix} (IL)`,
        language: "IL",
        rawCode: code,
        lines: built.lines,
        rungs: [],
        commentLineCount: built.commentLineCount,
        codeLineCount: built.codeLineCount,
        complexity: estimateComplexity(code, "IL"),
      });
    }
  };

  for (const prog of toArray(root.program as Record<string, unknown>[])) {
    if (!prog || typeof prog !== "object") continue;
    const ident = (prog.identProgram || {}) as Record<string, unknown>;
    const secName = String(ident["@_name"] || `Section_${routines.length + 1}`);
    const taskName = String(ident["@_task"] || "MAST");
    const list = programsByTask.get(taskName) || [];
    list.push(secName);
    programsByTask.set(taskName, list);

    pushRoutineFromSource(prog, {
      name: secName,
      program: taskName,
      blockTypePrefix: "Section",
    });
  }

  for (const fb of toArray(root.FBSource as Record<string, unknown>[])) {
    if (!fb || typeof fb !== "object") continue;
    const fbName = String(fb["@_nameOfFBType"] || "DFB");
    tags.push(
      ...parseSchneiderVariables(
        (fb.inputParameters as Record<string, unknown> | undefined)?.variables,
        fbName,
        "INPUT"
      ),
      ...parseSchneiderVariables(
        (fb.outputParameters as Record<string, unknown> | undefined)?.variables,
        fbName,
        "OUTPUT"
      ),
      ...parseSchneiderVariables(
        (fb.inOutParameters as Record<string, unknown> | undefined)?.variables,
        fbName,
        "INOUT"
      ),
      ...parseSchneiderVariables(
        (fb.publicLocalVariables as Record<string, unknown> | undefined)?.variables,
        fbName,
        "LOCAL"
      ),
      ...parseSchneiderVariables(
        (fb.privateLocalVariables as Record<string, unknown> | undefined)?.variables,
        fbName,
        "LOCAL"
      )
    );

    for (const fbProg of toArray(fb.FBProgram as Record<string, unknown>[])) {
      if (!fbProg || typeof fbProg !== "object") continue;
      const subName = String(fbProg["@_name"] || "Main");
      pushRoutineFromSource(fbProg, {
        name: subName === "Main" ? fbName : `${fbName}.${subName}`,
        program: fbName,
        blockTypePrefix: "DFB",
      });
    }
  }

  const tasks: ParsedTask[] = [];
  const seenTasks = new Set<string>();

  const rawTaskNodes = [
    ...toArray((root.logicConf as Record<string, unknown> | undefined)?.taskDesc as Record<string, unknown>[]),
    ...toArray((root.configATS as Record<string, unknown> | undefined)?.taskDesc as Record<string, unknown>[]),
    ...toArray(root.taskDesc as Record<string, unknown>[]),
  ];

  for (const tn of rawTaskNodes) {
    if (!tn || typeof tn !== "object") continue;
    const tName = String(tn["@_name"] || "MAST");
    const rawType = String(tn["@_type"] || "CYCLIC").toUpperCase();
    const type: ParsedTask["type"] =
      rawType === "PERIODIC" ||
      rawType === "CYCLIC" ||
      rawType === "EVENT" ||
      rawType === "CONTINUOUS"
        ? rawType
        : "CYCLIC";
    seenTasks.add(tName);
    tasks.push({
      name: tName,
      type,
      rateMs: tn["@_period"] ? Number(tn["@_period"]) : undefined,
      watchdogMs: tn["@_watchdog"] ? Number(tn["@_watchdog"]) : undefined,
      programs: programsByTask.get(tName) || [],
    });
  }

  for (const [tName, progs] of programsByTask.entries()) {
    if (seenTasks.has(tName)) continue;
    const upper = tName.toUpperCase();
    tasks.push({
      name: tName,
      type: upper.startsWith("FAST")
        ? "PERIODIC"
        : upper.startsWith("EVT")
          ? "EVENT"
          : "CYCLIC",
      programs: progs,
    });
  }

  return finalizeProject({
    platform: "schneider",
    fileName,
    content,
    projectName,
    controllerType,
    firmwareVersion,
    routines,
    tags,
    tasks,
    ioModules,
  });
}

function parseBeckhoffTcPOU(fileName: string, content: string): ParsedPlcProject {
  const parsed = xmlParser.parse(content);
  const root = parsed.TcPlcObject || {};
  const pou = root.POU || root.GVL || {};
  const projectName = pou["@_Name"] || fileName.replace(/\.[^.]+$/, "");
  const declaration = extractText(pou.Declaration);
  const stCode =
    extractText(pou.Implementation?.ST) ||
    extractText(pou.Implementation?.IL) ||
    "";

  const tags = parseIecVarDeclarations(declaration, projectName);
  const routines: ParsedRoutine[] = [];

  if (stCode.trim()) {
    const built = buildCodeLinesFromText(stCode.trim());
    routines.push({
      id: `${projectName}::Main`,
      name: projectName,
      program: "TwinCAT_PLC",
      blockType: root.GVL ? "GVL" : "POU (FB/PRG)",
      language: "ST",
      rawCode: stCode.trim(),
      lines: built.lines,
      rungs: [],
      commentLineCount: built.commentLineCount,
      codeLineCount: built.codeLineCount,
      complexity: estimateComplexity(stCode, "ST"),
    });
  }

  for (const method of toArray(pou.Method)) {
    if (!method || typeof method !== "object") continue;
    const mName = String(method["@_Name"] || "Method");
    const mDecl = extractText(method.Declaration);
    const mSt = extractText(method.Implementation?.ST);
    tags.push(...parseIecVarDeclarations(mDecl, `${projectName}.${mName}`));
    const built = buildCodeLinesFromText(mSt.trim());
    routines.push({
      id: `${projectName}::${mName}`,
      name: `${projectName}.${mName}`,
      program: "TwinCAT_PLC",
      blockType: "Method",
      language: "ST",
      rawCode: mSt.trim(),
      lines: built.lines,
      rungs: [],
      commentLineCount: built.commentLineCount,
      codeLineCount: built.codeLineCount,
      complexity: estimateComplexity(mSt, "ST"),
    });
  }

  return finalizeProject({
    platform: "beckhoff",
    fileName,
    content,
    projectName,
    controllerType: "TwinCAT 3 PLC Runtime",
    firmwareVersion: root["@_ProductVersion"]
      ? `v${root["@_ProductVersion"]}`
      : undefined,
    routines,
    tags,
    tasks: [
      {
        name: "PlcTask",
        type: "CYCLIC",
        rateMs: 10,
        programs: [projectName],
      },
    ],
    ioModules: [],
  });
}

function parsePlcOpenXml(
  fileName: string,
  content: string,
  platform: PlcPlatform
): ParsedPlcProject {
  const parsed = xmlParser.parse(content);
  const proj = parsed.project || {};
  const projectName =
    proj.contentHeader?.["@_name"] || fileName.replace(/\.[^.]+$/, "");

  const tags: ParsedTag[] = [];
  const routines: ParsedRoutine[] = [];
  const pous = toArray(proj.types?.pous?.pou);

  for (const pou of pous) {
    if (!pou || typeof pou !== "object") continue;
    const name = String(pou["@_name"] || "POU");
    const pouType = String(pou["@_pouType"] || "program").toUpperCase();

    const iface = pou.interface || {};
    const sections: Array<[string, ParsedTag["direction"]]> = [
      ["inputVars", "INPUT"],
      ["outputVars", "OUTPUT"],
      ["inOutVars", "INOUT"],
      ["localVars", "LOCAL"],
      ["tempVars", "TEMP"],
    ];
    for (const [key, dir] of sections) {
      for (const block of toArray(iface[key])) {
        for (const v of toArray(block?.variable)) {
          const vName = String(v?.["@_name"] || "").trim();
          if (!vName) continue;
          const typeObj = v?.type || {};
          const typeKey = Object.keys(typeObj)[0] || "UNKNOWN";
          const dataType =
            typeKey === "derived"
              ? String(typeObj.derived?.["@_name"] || "DERIVED")
              : typeKey;
          const desc = extractText(v?.documentation?.xhtml || v?.documentation).trim();
          tags.push({
            name: vName,
            dataType,
            scope: name,
            description: desc,
            direction: dir,
            isSafety:
              /^F_[A-Za-z0-9_]/.test(vName) ||
              /safe|estop|guard/i.test(vName + " " + desc),
            usageCount: 0,
            writeCount: 0,
            readCount: 0,
          });
        }
      }
    }

    const stText =
      extractText(pou.body?.ST?.xhtml) ||
      extractText(pou.body?.ST) ||
      extractText(pou.body?.IL?.xhtml) ||
      "";
    const built = buildCodeLinesFromText(stText.trim());
    routines.push({
      id: `${projectName}::${name}`,
      name,
      program: projectName,
      blockType: pouType,
      language: pou.body?.IL ? "IL" : "ST",
      rawCode: stText.trim(),
      lines: built.lines,
      rungs: [],
      commentLineCount: built.commentLineCount,
      codeLineCount: built.codeLineCount,
      complexity: estimateComplexity(stText, "ST"),
    });
  }

  return finalizeProject({
    platform,
    fileName,
    content,
    projectName,
    routines,
    tags,
    tasks: [],
    ioModules: [],
  });
}

function parseTextualIecOrSiemens(
  fileName: string,
  content: string,
  platform: PlcPlatform
): ParsedPlcProject {
  const normalized = content.replace(/\r\n/g, "\n");
  const blockRegex =
    /(?:^|\n)\s*(ORGANIZATION_BLOCK|FUNCTION_BLOCK|FUNCTION|PROGRAM|DATA_BLOCK)\s+"?([A-Za-z0-9_]+)"?[\s\S]*?(?=\n\s*(?:END_ORGANIZATION_BLOCK|END_FUNCTION_BLOCK|END_FUNCTION|END_PROGRAM|END_DATA_BLOCK)\b|$)/gi;

  const routines: ParsedRoutine[] = [];
  const tags: ParsedTag[] = [];
  const matches = [...normalized.matchAll(blockRegex)];

  if (matches.length > 0) {
    for (const m of matches) {
      const blockType = m[1].toUpperCase();
      const name = m[2];
      const fullBlock = m[0].trim();

      // Split header/declarations from body
      const beginIdx = fullBlock.search(/\bBEGIN\b/i);
      const endVarIdx = fullBlock.lastIndexOf("END_VAR");
      const declPart =
        beginIdx > -1
          ? fullBlock.slice(0, beginIdx)
          : endVarIdx > -1
            ? fullBlock.slice(0, endVarIdx + 7)
            : fullBlock;
      const bodyPart =
        beginIdx > -1
          ? fullBlock.slice(beginIdx + 5).trim()
          : endVarIdx > -1
            ? fullBlock.slice(endVarIdx + 7).trim()
            : fullBlock;

      tags.push(...parseIecVarDeclarations(declPart, name));

      const language: PlcLanguage =
        platform === "siemens"
          ? fileName.toLowerCase().endsWith(".awl")
            ? "AWL"
            : "SCL"
          : fileName.toLowerCase().endsWith(".il")
            ? "IL"
            : "ST";

      const built = buildCodeLinesFromText(bodyPart || fullBlock);
      routines.push({
        id: `${blockType}::${name}`,
        name,
        program: fileName.replace(/\.[^.]+$/, ""),
        blockType,
        language,
        rawCode: bodyPart || fullBlock,
        lines: built.lines,
        rungs: [],
        commentLineCount: built.commentLineCount,
        codeLineCount: built.codeLineCount,
        complexity: estimateComplexity(bodyPart || fullBlock, language),
      });
    }
  } else {
    // Fallback: treat entire file as a single routine (e.g., L5K snippet, ST snippet, Ladder text, IL)
    const isLadder = /\b(XIC|XIO|OTE|OTL|OTU|TON|JSR)\s*\(/i.test(normalized);
    const language: PlcLanguage = isLadder
      ? "LD"
      : platform === "siemens"
        ? "SCL"
        : "ST";
    tags.push(...parseIecVarDeclarations(normalized, "Main"));
    const built = buildCodeLinesFromText(normalized);
    const rungs: ParsedRung[] = [];
    if (isLadder) {
      built.lines.forEach((l, idx) => {
        if (/\b(XIC|XIO|OTE|OTL|OTU|TON|JSR|MOV|EQU)\s*\(/i.test(l.text)) {
          rungs.push({
            number: rungs.length,
            text: l.text.trim(),
            lineNumber: idx + 1,
          });
        }
      });
    }
    routines.push({
      id: "Main::MainRoutine",
      name: fileName.replace(/\.[^.]+$/, ""),
      program: "MainProgram",
      blockType: isLadder ? "Routine (RLL)" : "Routine (ST)",
      language,
      rawCode: normalized,
      lines: built.lines,
      rungs,
      commentLineCount: built.commentLineCount,
      codeLineCount: built.codeLineCount,
      complexity: estimateComplexity(normalized, language),
    });
  }

  return finalizeProject({
    platform,
    fileName,
    content,
    projectName: routines[0]?.name || fileName.replace(/\.[^.]+$/, ""),
    controllerType:
      platform === "siemens"
        ? "SIMATIC S7-1500 / S7-1200"
        : platform === "codesys"
          ? "CODESYS V3.5 Runtime"
          : platform === "omron"
            ? "Sysmac NJ / NX Controller"
            : platform === "mitsubishi"
              ? "MELSEC iQ-R / iQ-F"
              : "IEC 61131-3 PLC",
    routines,
    tags,
    tasks: [],
    ioModules: [],
  });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function finalizeProject(input: {
  platform: PlcPlatform;
  fileName: string;
  content: string;
  projectName: string;
  controllerType?: string;
  firmwareVersion?: string;
  routines: ParsedRoutine[];
  tags: ParsedTag[];
  tasks: ParsedTask[];
  ioModules: string[];
}): ParsedPlcProject {
  const allCode = input.routines.map((r) => r.rawCode).join("\n");

  // Compute read/write/usage metrics for each tag
  for (const tag of input.tags) {
    const escaped = escapeRegExp(tag.name);
    const allMatches = allCode.match(new RegExp(`(?:#|\\b)${escaped}\\b`, "g")) || [];
    const writeMatches =
      allCode.match(
        new RegExp(
          `(?:\\b(?:OTE|OTL|OTU)\\s*\\(\\s*${escaped}\\b|(?:#|\\b)${escaped}\\s*:=)`,
          "g"
        )
      ) || [];
    tag.usageCount = allMatches.length;
    tag.writeCount = writeMatches.length;
    tag.readCount = Math.max(0, allMatches.length - writeMatches.length);
  }

  const totalRoutines = input.routines.length;
  const totalLines = input.routines.reduce((acc, r) => acc + r.lines.length, 0);
  const totalRungs = input.routines.reduce((acc, r) => acc + r.rungs.length, 0);
  const totalCommentLines = input.routines.reduce(
    (acc, r) => acc + r.commentLineCount,
    0
  );
  const totalCodeLines = input.routines.reduce(
    (acc, r) => acc + r.codeLineCount,
    0
  );
  const commentCoveragePct =
    totalCodeLines > 0
      ? Math.min(100, Math.round((totalCommentLines / totalCodeLines) * 100))
      : 0;
  const avgComplexity =
    totalRoutines > 0
      ? Math.round(
          (input.routines.reduce((acc, r) => acc + r.complexity, 0) /
            totalRoutines) *
            10
        ) / 10
      : 0;

  const ioRefs = new Set(
    allCode.match(
      /(?:Local:\d+:[IO]\.[A-Za-z0-9_.]+|%[IQ][XBWDL]?\d+(?:\.\d+)*)/g
    ) || []
  );

  const undocumentedTagsCount = input.tags.filter((t) => !t.description).length;
  const unusedTagsCount = input.tags.filter((t) => t.usageCount === 0).length;
  const safetyTagsCount = input.tags.filter((t) => t.isSafety).length;

  return {
    platform: input.platform,
    platformLabel: PLATFORM_CATALOG[input.platform].label,
    fileName: input.fileName,
    fileSizeBytes: new TextEncoder().encode(input.content).length,
    projectName: input.projectName,
    controllerType: input.controllerType,
    firmwareVersion: input.firmwareVersion,
    routines: input.routines,
    tags: input.tags,
    tasks: input.tasks,
    ioModules: input.ioModules,
    metrics: {
      totalRoutines,
      totalLines,
      totalRungs,
      totalTags: input.tags.length,
      undocumentedTagsCount,
      unusedTagsCount,
      commentCoveragePct,
      avgComplexity,
      ioPointsCount: ioRefs.size,
      safetyTagsCount,
    },
  };
}

export function parsePlcSource(
  fileName: string,
  content: string,
  requestedPlatform: PlcPlatform | "auto" = "auto"
): ParsedPlcProject {
  const platform =
    requestedPlatform === "auto"
      ? detectPlatform(fileName, content)
      : requestedPlatform;

  const trimmed = content.trim();
  const lowerName = fileName.toLowerCase();

  if (platform === "rockwell") {
    if (trimmed.startsWith("<")) {
      return parseRockwellL5X(fileName, content);
    }
    if (
      lowerName.endsWith(".l5k") ||
      /\b(?:IE_VER\s*:=|CONTROLLER\s+[A-Za-z_]|END_CONTROLLER\b|END_ROUTINE\b|^\s*N:\s*)/im.test(
        trimmed
      )
    ) {
      return parseRockwellL5K(fileName, content);
    }
  }

  if (
    trimmed.startsWith("<") &&
    (/<SW\.Blocks\./i.test(trimmed) ||
      (platform === "siemens" &&
        (/<Document\b/i.test(trimmed) ||
          /siemens\.com\/automation\/Openness/i.test(trimmed))))
  ) {
    return parseSiemensTiaOpennessXml(fileName, content);
  }

  if (
    trimmed.startsWith("<") &&
    (/<FEFExchangeFile\b/i.test(trimmed) ||
      (platform === "schneider" &&
        /<(?:dataBlock|STSource|LDSource|FBDSource|FBSource)\b/i.test(trimmed)))
  ) {
    return parseSchneiderXef(fileName, content);
  }

  if (platform === "beckhoff" && trimmed.startsWith("<")) {
    return parseBeckhoffTcPOU(fileName, content);
  }

  if (trimmed.startsWith("<") && /plcopen\.org|<pous\b/i.test(trimmed)) {
    return parsePlcOpenXml(fileName, content, platform);
  }

  return parseTextualIecOrSiemens(fileName, content, platform);
}
