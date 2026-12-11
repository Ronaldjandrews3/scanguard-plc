# ScanGuard PLC — Multi-Platform PLC Code Audit Platform

**Read-Only Industrial Controls Code Auditing, AI Semantic Review, Supabase Integrator Client Portal & White-Label PDF Deliverable Platform**

![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![AI SDK](https://img.shields.io/badge/Vercel%20AI%20SDK-v7.1-000000?logo=vercel&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-RLS%20%2B%20RPCs-3ECF8E?logo=supabase&logoColor=white)
![Tests](https://img.shields.io/badge/Verification-16%20suites%20%7C%2078%20assertions%20passing-16A34A)
![OT Safety](https://img.shields.io/badge/OT%20Boundary-Read--Only%20%7C%20Zero%20PLC%20Writes-0EA5E9)

> **100% Read-Only & Offline-Safe by Design:** ScanGuard inspects exported PLC text and XML archives only — it never connects to live controllers, modifies running plant hardware, or pushes downloads. All 25 deterministic static PLC rules, white-label PDF report generation, Business SOW/ROI tooling, and Offline Client Portal previews run locally with **$0 API spend and zero Supabase credentials required**.

---

## The Automation Engineering Problem Solved

Small and mid-sized industrial system integrators routinely ship machines into Factory Acceptance Testing (**FAT**) and Site Acceptance Testing (**SAT**) carrying hidden PLC code defects that burn commissioning margin: duplicate destructive output coils (`OTE`), forgotten `AFI` / debug bypasses from shop-floor checkout, unlatched `OTL` bits, GuardLogix / Fail-Safe resets missing rising-edge one-shots (`ONS`/`R_TRIG`), unprotected CIP/PLCopen motion commands (`MAM`/`MC_MoveAbsolute`), broken PackML state transitions, and hardcoded OT passwords inside tag descriptions.

**ScanGuard PLC** packages independent controls auditing into a single studio modeled after the high-density **1998 Windows 98 / RSLogix Classic industrial MDI workbench**:
- **Deterministic multi-platform PLC parsing & 25-rule static analysis** across 7 major automation ecosystems + Generic IEC 61131-3 before any LLM is ever invoked.
- **Structured AI SDK v7 semantic deep review & streaming Controls Copilot** supporting Vercel AI Gateway, OpenAI, Anthropic, Google Gemini, and air-gapped local **Ollama** endpoints — with a zero-key deterministic preview fallback.
- **Hardened Supabase multi-user cloud layer** with Row Level Security (RLS), zero direct `anon` table access, `SECURITY DEFINER` RPCs for tokenized `/portal/[token]` client portals, and SHA-256 hashed scoped API keys (`sg_live_*`).
- **Consultancy-grade client deliverables**: print-ready white-label PDF audit reports, Markdown/JSON exports, interactive finding triage, FAT verification checklists, and a pricing/ROI + SOW proposal generator.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Input["1. Offline Read-Only PLC Intake"]
        Exports["7 Vendor Ecosystems + IEC 61131-3\n.L5X .L5K .scl .xml .TcPOU .xef .st"]
        Samples["6 Built-In Integrator Samples\nOne-Click Multi-Vendor Demo"]
    end

    subgraph Core["2. Deterministic PLC Engine (Zero API Spend)"]
        Parser["Multi-Platform Parser\nRoutines, AOIs/FBs, Tags, Tasks, I/O"]
        Rules["25 Static & Vendor Rules\nSafety, Motion, PackML, Scan, OT Sec"]
        Score["Health Score (0-100 / A-F)\n6 Domain Sub-Scores"]
    end

    subgraph AI["3. AI SDK v7 Semantic Layer"]
        LiveAI["Live LLM Providers (BYOK / Gateway)\nClaude, GPT, Gemini, Local Ollama"]
        PreviewAI["Offline AI Preview Fallback\nDeterministic Summary & FAT Plan"]
    end

    subgraph Delivery["4. Studio UI, Client Portal & REST API"]
        Studio["Win98 / RSLogix Classic MDI UI\nWorkbench, Highlighter, Copilot"]
        PDF["White-Label Client Deliverables\nPrintable PDF, Markdown, JSON, SOW"]
        Portal["Integrator Client Portal\n/portal/token (Supabase) & /portal/demo"]
        API["REST API (/api/v1/*)\nJSON + Multipart + sg_live_* Keys"]
    end

    subgraph Cloud["5. Optional Supabase Backend"]
        DB["Postgres + Strict RLS\nprofiles, audits, share_links, api_keys"]
        RPC["SECURITY DEFINER RPCs\nToken Validation & SHA-256 Key Auth"]
    end

    Exports --> Parser
    Samples --> Parser
    Parser --> Rules
    Rules --> Score
    Score --> LiveAI
    Score --> PreviewAI
    LiveAI --> Studio
    PreviewAI --> Studio
    Studio --> PDF
    Studio --> Portal
    API --> Parser
    Portal -. "Live Mode" .-> RPC
    API -. "Scoped Key / Session" .-> RPC
    RPC --> DB
```

---

## Quick Start (<60 Seconds, $0 API Spend)

No paid AI API key and no Supabase project are required to run the full workspace, static audit engine, AI Preview Mode, Business Toolkit, white-label PDF export, and offline Client Portal preview:

```bash
git clone https://github.com/Ronaldjandrews3/scanguard-plc.git
cd scanguard-plc
npm ci
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** (Local Mode starts immediately).

### Verify Typecheck, Automated Test Suites & Production Build

```bash
npm run typecheck   # Strict TypeScript check (tsc --noEmit)
npm test            # 16 verification suites (78 assertions) across parsers, 25 rules & offline exports
npm run build       # Production Next.js 15 build
npm run verify      # Full CI pipeline: next typegen + typecheck + test + build
```

---

## 2-Minute Offline Demo Walkthrough (Zero Credentials Required)

1. **One-Click Multi-Vendor PLC Audit (`New PLC Audit`):** In the right-hand **Sample Integrator Projects** explorer, click **Audit** on **High-Speed Case Packer (Studio 5000 `.L5X`)** — or try Siemens TIA Portal `.scl`, Beckhoff TwinCAT 3 `.TcPOU`, CODESYS `.st`, Schneider EcoStruxure `.XEF`, or Omron Sysmac `.st`.
2. **Audit Workbench & PLC Syntax Highlighter (`Audit Workbench`):** Inspect all 24 findings (22 deterministic static rules + 2 AI preview semantic findings), filter by severity/category, click any finding to scroll directly into syntax-highlighted Ladder/ST code (`XIC`, `OTE`, `MAM`, `SSV`, `AFI`, `%IW64:P`), triage status (`Confirmed` / `Fixed` / `Dismissed`), and ask the **AI Controls Copilot** a question in Preview Mode.
3. **White-Label Client PDF Report (`Client PDF Report`):** Customize your consulting firm's letterhead branding, export Markdown or JSON, or click **Print / Save PDF** to generate a print-formatted client deliverable with executive scorecard, prioritized findings, FAT checklist, and 3-party sign-off block.
4. **Offline Integrator Client Portal Preview (`/portal/demo`):** Click **Share Portal** in the workbench and select **Preview Offline Portal (`/portal/demo`)** (or visit `http://localhost:3000/portal/demo`) to explore the read-only client portal experience with interactive filtering and print-ready PDF toggle — no Supabase setup required.
5. **Business & Scoping Kit (`Business & Scoping Kit`):** Model flat-fee pricing and downtime ROI, copy safe offline PLC export guides for all 7 vendor IDEs, and generate a complete Statement of Work (SOW) Markdown proposal offline.
6. **Command Palette & API Playground:** Press `Cmd/Ctrl+K` anywhere to jump between views or samples, or open **API Hub & Playground** to execute live `/api/v1/audit`, `/api/v1/ask`, `/api/v1/proposal`, and `/api/v1/health` requests.

---

## Supported PLC Platforms (7 Ecosystems + Generic IEC 61131-3)

ScanGuard auto-detects the controller ecosystem from file extensions and syntax signatures, parsing programs, routines, AOIs/FBs/FCs/POUs, tags (including `Class="Safety"` metadata), tasks, and I/O modules.

| Platform | Vendor / IDE | Supported Export Formats | Parser Highlights |
| --- | --- | --- | --- |
| **Rockwell Studio 5000** | Rockwell Automation / Allen-Bradley (Logix Designer / RSLogix 5000) | `.L5X`, `.L5K` | Full XML & L5K text parsing: Controller/Program tags, **Add-On Instructions (AOIs)**, `Class="Safety"` tags, Ladder rungs, Structured Text, Periodic/Continuous tasks, I/O modules |
| **Siemens TIA Portal** | Siemens (S7-1200 / S7-1500 / STEP 7) | `.scl`, `.awl`, `.db`, TIA Openness `.xml` | Parses `ORGANIZATION_BLOCK`, `FUNCTION_BLOCK`, `FUNCTION`, `DATA_BLOCK`, TIA Openness `SW.Blocks.*` XML, `F_` fail-safe blocks, `%M` markers & `:P` peripheral I/O |
| **Beckhoff TwinCAT 3** | Beckhoff Automation (TwinCAT 3 XAE) | `.TcPOU`, `.TcGVL`, `.st` | Parses TwinCAT XML POUs (`Declaration` + `Implementation`), global variable lists, TwinSAFE signals, PLCopen motion blocks |
| **CODESYS / PLCopen XML** | CODESYS V3.5 (WAGO, Turck, Eaton, Festo, etc.) | `.xml`, `.exp`, `.st` | Standard PLCopen XML project/POU/GVL schemas (`<pou>`, `<globalVars>`, ST/FBD/LD bodies) and native `.exp` / `.st` exports |
| **Schneider EcoStruxure** | Schneider Electric (Control Expert / Machine Expert) | `.xef`, `.xbd`, `.st` | Parses EcoStruxure `.XEF` / `.XBD` XML sections, DFBs, variables, and Structured Text sections |
| **Omron Sysmac Studio** | Omron Automation (NJ / NX Series) | `.st`, `.xml` | Parses Sysmac Structured Text POUs, PLCopen XML exports, and motion/safety variables |
| **Mitsubishi GX Works** | Mitsubishi Electric (GX Works2 / GX Works3, iQ-R / iQ-F) | `.st`, `.il`, `.csv` | Parses Structured Text, Instruction List, and GX Works CSV/label exports |
| **Generic IEC 61131-3** | Multi-Vendor Fallback | `.st`, `.il`, `.txt` | Fallback parser for raw Structured Text, Instruction List, and Ladder ASCII mnemonics |

---

## Static & Vendor-Specific Rule Engine (25 Rules)

Every uploaded PLC export is evaluated deterministically before any optional AI call runs. All 16 verification suites (including 3 clean negative suites verifying 0 false positives on safety, motion, PackML, Siemens, and Rockwell rules) live in [`scripts/test-plc-engine.ts`](scripts/test-plc-engine.ts).

### Core Cross-Platform Rules (20)

| Rule ID | Severity | Category | Detection Summary |
| --- | --- | --- | --- |
| `PLC-LOG-001` | Critical | Logic & Safety | Duplicate destructive output/coil writes (`OTE` / ST assignment) to the same symbol |
| `PLC-LOG-002` | High | Logic & Safety | Latched bit (`OTL`) with no matching unlatch (`OTU`) anywhere in the project |
| `PLC-LOG-003` | High | Logic & Safety | Unguarded division by a variable with no preceding zero-check guard |
| `PLC-LOG-004` | High | Logic & Safety | `CASE` state machine missing an `ELSE` fault-trap branch |
| `PLC-LOG-005` | High | Logic & Safety | Duplicate Timer (`TON`/`TOF`/`RTO`) or Counter (`CTU`/`CTD`) instance invoked multiple times |
| `PLC-SAF-001` | High | Logic & Safety | E-Stop / safety signal bypassed via parallel `OR` branch or mutated from standard logic |
| `PLC-SCN-001` | Critical | Scan & Runtime | Blocking `WHILE` / `REPEAT` loop inside cyclic PLC scan risking watchdog fault |
| `PLC-SCN-002` | Low | Scan & Runtime | Continuous task used instead of deterministic Periodic Task |
| `PLC-COM-001` | Critical | Commissioning | Leftover commissioning bypass or debug hook (`AFI`, `BYPASS`, `DEBUG`, `FORCE`, `TEST_MODE`) |
| `PLC-COM-002` | Medium | Commissioning | No First-Scan initialization (`S:FS`, `FirstScan`, `OB100`, `bFirstCycle`) detected |
| `PLC-MNT-001` | Medium | Maintainability | Hardcoded numeric timer preset literals instead of configurable parameters |
| `PLC-MNT-002` | Medium | Maintainability | Low controller/program tag description coverage |
| `PLC-MNT-003` | Medium | Maintainability | Low rung / inline code comment coverage (< 15%) |
| `PLC-MNT-004` | Medium | Maintainability | High routine cyclomatic complexity (> 14) or excessive routine length (> 140 lines) |
| `PLC-MNT-005` | Medium | Maintainability | Embedded magic numeric literals in comparisons, setpoints, or analog ADC scaling |
| `PLC-STD-001` | Medium | Standards | Direct physical I/O addresses (`Local:1:I...`, `%I`/`%Q`) accessed in logic instead of buffered I/O mapping |
| `PLC-STD-002` | Low | Standards | Unused / orphaned declared tags never referenced in logic |
| `PLC-STD-003` | Medium | Standards | Unreferenced routines never invoked via `JSR` |
| `PLC-STD-004` | Low | Standards | Tag naming & engineering unit hygiene (cryptic short names, unitless analog `REAL` tags) |
| `PLC-SEC-001` | Critical | OT Security | Hardcoded passwords, API tokens, or OT network credentials in controller tags or comments |

### Vendor-Specific & Standards-Specific Rules (5)

| Rule ID | Severity | Target Scope | Detection Summary |
| --- | --- | --- | --- |
| `PLC-SAF-002` | Critical | GuardLogix / Siemens Fail-Safe / IEC Safety | Detects `Class="Safety"` or `F_` fail-safe tags written outside safety tasks, plus safety/E-Stop/guard reset inputs evaluated without rising-edge one-shot detection (`ONS`/`OSR`/`R_TRIG`/`P_TRIG`) |
| `PLC-MOT-001` | High | Rockwell CIP Motion & PLCopen Motion | Flags `MSO`, `MAM`, `MAJ`, `MC_Power`, `MC_MoveAbsolute`, `MC_MoveVelocity`, `MC_MoveRelative` executed without visible Homed, SafetyOK/STO, or AxisFault interlocks |
| `PLC-PML-001` | High | ANSI/ISA-TR88.00.02 (PackML) | Flags direct Fault/Abort → Execute jumps, Stopped/Idle → Execute transitions lacking Resetting/Homing guards, and Fault/Abort entries that fail to de-energize active actuator outputs |
| `PLC-SIE-001` | Medium | Siemens TIA Portal S7-1200/S7-1500 | Enforces Siemens Programming Styleguide inside reusable `FB`/`FC` blocks by flagging global `%M` bit memory markers and immediate peripheral I/O (`:P`, `%IW`/`%QW`) |
| `PLC-RWK-001` | High | Rockwell Studio 5000 / Logix 5000 | Detects backward `JMP`/`LBL` intra-scan loops risking Task Watchdog faults and `SSV(Program, ..., MajorFaultRecord, ...)` clearing faults without latching an HMI diagnostic alarm |

---

## AI SDK v7 Multi-Provider Architecture

ScanGuard uses the **Vercel AI SDK v7** (`ai@7.1.4` with structured `generateText` + `Output.object` Zod schemas and `streamText` + `createTextStreamResponse`) to layer semantic PLC code analysis, FAT test-plan generation, SOW drafting, and interactive copilot refactoring on top of deterministic static results.

| Provider ID | Adapter Package | Default Model | Environment Variable | Best For |
| --- | --- | --- | --- | --- |
| `gateway` *(Recommended)* | `@ai-sdk/gateway` | `anthropic/claude-sonnet-5.5` | `AI_GATEWAY_API_KEY` | Single-key multi-model routing (Claude, GPT, Gemini) with failover & spend visibility |
| `openai` | `@ai-sdk/openai` | `gpt-5.4` | `OPENAI_API_KEY` | Direct OpenAI BYOK (`gpt-5.4`, `gpt-5.4-mini`, `o4-mini`) |
| `anthropic` | `@ai-sdk/anthropic` | `claude-sonnet-4-5` | `ANTHROPIC_API_KEY` | Direct Anthropic BYOK (`claude-sonnet-4-5`, `claude-opus-4-5`) |
| `google` | `@ai-sdk/google` | `gemini-2.5-pro` | `GOOGLE_GENERATIVE_AI_API_KEY` | Large-context full-controller `.L5X` exports (`gemini-2.5-pro`, `gemini-2.5-flash`) |
| `openai-compatible` | `@ai-sdk/openai-compatible` | `qwen2.5-coder:32b` | `CUSTOM_AI_BASE_URL` (+ `CUSTOM_AI_API_KEY`) | **Air-gapped / on-prem Ollama** (`http://localhost:11434/v1`), LM Studio, vLLM, Azure OpenAI, or OpenRouter |

- **Per-Request BYOK & Preview Fallback:** Credentials can be configured via server environment variables, in the in-app **Settings** modal, or per REST API request (`ai.apiKey`). When no key is supplied and `allowPreviewFallback` is enabled, endpoints gracefully return deterministic preview output instead of failing.
- **Air-Gapped Static-Only Mode:** Set `ai.enabled: false` (or toggle offline mode in Settings) to run purely deterministic static analysis with zero outbound LLM requests.

---

## Supabase Auth, RLS Security, Client Portal & Scoped API Keys

ScanGuard works seamlessly in **Local Mode** (browser storage + `/portal/demo`) when Supabase variables are omitted, and unlocks cloud persistence, authentication, live shareable client portals, and scoped API keys when connected to Supabase.

### Hardened Schema & Row Level Security ([`supabase/migrations/20261209000001_scanguard_schema.sql`](supabase/migrations/20261209000001_scanguard_schema.sql))

- **4 RLS-protected tables** (all with `ENABLE ROW LEVEL SECURITY` and 16 `TO authenticated` policies using `(select auth.uid())`):
  - `public.profiles` — Auditor/integrator profile & firm branding defaults (auto-populated via non-exposed `private.handle_new_user()` trigger on `auth.users`).
  - `public.audits` — Cloud-synced PLC audit records, findings JSONB, scores, AI reviews, and branding.
  - `public.client_share_links` — Expiring tokenized links scoped to an owned audit (`share_token`, `allow_status_updates`, `expires_at`, optional `integrator_email`).
  - `public.integrator_api_keys` — Scoped API keys stored strictly as `key_prefix` + SHA-256 `key_hash` (plaintext is never persisted; soft revocation via `revoked_at`).
- **Zero Direct `anon` Table Access:** All `public.*` table privileges are revoked from `public` and `anon`. Public client portal access and API key verification operate exclusively through hardened `SECURITY DEFINER` RPCs with `set search_path = ''`:
  - `public.get_shared_audit_by_token(p_token)` (strips `owner_id`, enforces expiry)
  - `public.update_shared_finding_by_token(...)` (added in [`20261211000001_harden_shared_finding_updates.sql`](supabase/migrations/20261211000001_harden_shared_finding_updates.sql); changes only one finding's status and notes, recomputes scores in SQL, and enforces `allow_status_updates` and expiry). New share links are read-only unless the owner turns updates on.
  - `public.verify_integrator_api_key(p_key_hash)` (updates `last_used_at`, ignores revoked keys)

### Shareable Integrator Client Portal (`/portal/[token]` & `/portal/demo`)

Auditors can generate time-bounded share links for any cloud-synced audit from the workbench. Partner system integrators open `/portal/<token>` without needing an account to review findings, inspect syntax-highlighted code snippets, filter by severity, track live remediation progress (`X of Y findings fixed`), toggle Printable PDF view, and optionally update finding statuses/remediation notes when `allowStatusUpdates` is enabled. For offline evaluation without Supabase, `/portal/demo` serves a read-only preview of the Rockwell Case Packer audit.

### Scoped Integrator API Keys (`sg_live_*`)

Authenticated users can mint and revoke scoped API keys (`sg_live_<random>`) in the **API Hub** or via `/api/v1/api-keys`. Plaintext keys are displayed once at creation and validated via SHA-256 hash against `public.integrator_api_keys` when passed as `x-api-key` or `Authorization: Bearer <key>` to `/api/v1/audit`.

---

## REST API Reference

All endpoints live under `/api/v1/*` and accept/return JSON (with `multipart/form-data` also supported on `/api/v1/audit` and plain-text streaming on `/api/v1/ask`).

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/v1/health` | `GET` | Public | Service version, Supabase & AI provider readiness, supported platforms, and endpoint catalog |
| `/api/v1/samples` | `GET` | Public | Built-in 6-vendor sample PLC exports for testing and demos |
| `/api/v1/audit` | `POST` | Optional / `x-api-key` / Session | Parse PLC export (`JSON` or `multipart/form-data`), run 25 static rules + optional AI deep review, auto-persist if authenticated |
| `/api/v1/ai-review` | `POST` | Optional / `x-api-key` / Session | Run standalone AI semantic deep-review on an already-parsed `ParsedPlcProject` + `staticFindings` |
| `/api/v1/ask` | `POST` | Optional / `x-api-key` / Session | Stream live AI Controls Engineer Copilot answers (`text/plain` stream, `X-ScanGuard-Mode: live \| preview`) |
| `/api/v1/proposal` | `POST` | Optional / `x-api-key` / Session | Generate a tailored client-ready PLC audit SOW & Executive Proposal in Markdown (live AI or deterministic template) |
| `/api/v1/audits` | `GET`, `POST` | Session (graceful local fallback) | List or upsert cloud-synced audits in `public.audits` |
| `/api/v1/audits/[id]` | `GET`, `PATCH`, `DELETE` | Supabase Session | Fetch, update findings/scores/AI review/branding, or delete an owned audit |
| `/api/v1/share` | `GET`, `POST` | Supabase Session | List or mint expiring tokenized `/portal/[token]` share links for an owned audit |
| `/api/v1/share/[token]` | `GET`, `PATCH` | Share Token (or `"demo"`) | Fetch a shared audit for the Client Portal or update a finding's status/notes (`410` if expired, `403` if read-only) |
| `/api/v1/api-keys` | `GET`, `POST`, `DELETE` | Supabase Session | List keys, mint a new `sg_live_*` key (returned once), or soft-revoke via `?id=<uuid>` |

**Who can use the server's AI keys.** "Optional" means an anonymous caller may run static audits and may use AI with its own key (`ai.apiKey`), but never with the keys set in the server environment. Those are used only for a valid `x-api-key` (the `SCANGUARD_API_KEY` or a scoped `sg_live_*` key) or a signed-in user, and only with the models listed in the provider catalog. Set `SCANGUARD_SERVER_AI_USERS` to limit signed-in use to a list of user ids or emails, and `SCANGUARD_REQUIRE_AUTH=true` to turn anonymous access off completely. A caller-supplied `ai.baseUrl` must be `https` on a public host (plain `http://localhost` is allowed only in local development). AI routes are rate limited per caller (`SCANGUARD_AI_RATE_LIMIT`, default 20 calls per 10 minutes per server instance).

### Example API Calls

```bash
# 1. Check service health, Supabase & AI provider readiness
curl http://localhost:3000/api/v1/health

# 2. Upload a Siemens .scl file directly via multipart/form-data (works 100% offline)
curl -X POST http://localhost:3000/api/v1/audit \
  -F "file=@./exports/Palletizer.scl" \
  -F "platform=siemens" \
  -F "clientName=Heartland Foods" \
  -F "auditStage=pre-fat" \
  -F "aiEnabled=true"

# 3. Generate a tailored client SOW & ROI proposal
curl -X POST http://localhost:3000/api/v1/proposal \
  -H "Content-Type: application/json" \
  -d '{
    "clientName": "Midwest Beverage Co.",
    "integratorName": "Apex Motion Integrators",
    "machineType": "Robotic Palletizer Cell",
    "platform": "rockwell",
    "tier": "full-audit-remediation",
    "routineCount": 24,
    "ioCount": 280,
    "urgency": "expedited"
  }'
```

---

## Optional Cloud & Live AI Configuration

Copy `.env.example` to `.env.local` (strictly gitignored) only when enabling live LLMs or Supabase Cloud Mode:

```bash
cp .env.example .env.local
```

```dotenv
# Optional: Live AI Provider (leave blank for $0 Offline Preview Mode or configure in Settings UI)
AI_GATEWAY_API_KEY=
AI_GATEWAY_MODEL=anthropic/claude-sonnet-5.5

# Optional: Direct Provider BYOK or Air-Gapped Local Ollama
# OPENAI_API_KEY=
# ANTHROPIC_API_KEY=
# GOOGLE_GENERATIVE_AI_API_KEY=
# CUSTOM_AI_BASE_URL=http://localhost:11434/v1
# CUSTOM_AI_MODEL=qwen2.5-coder:32b

# Optional: Static master API key for /api/v1/*
# SCANGUARD_API_KEY=
# Optional: refuse all anonymous API calls (static audits included)
# SCANGUARD_REQUIRE_AUTH=true
# Optional: only these signed-in users (ids or emails, comma separated) may use the server's AI keys
# SCANGUARD_SERVER_AI_USERS=
# Optional: AI calls allowed per caller per 10 minutes (default 20)
# SCANGUARD_AI_RATE_LIMIT=20
# Optional: public site origin used in client portal share links (recommended in production)
# SCANGUARD_PUBLIC_ORIGIN=https://your-domain.example

# Optional: Supabase Cloud Sync, Auth, Live Client Portals & Scoped API Keys
# NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
# NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
# SUPABASE_SERVICE_ROLE_KEY=   # Optional server-only key for API-key auto-persistence
```

To initialize Supabase Cloud Mode, apply [`supabase/migrations/20261209000001_scanguard_schema.sql`](supabase/migrations/20261209000001_scanguard_schema.sql) via `supabase db push` (or the SQL Editor) and add `http://localhost:3000/auth/callback` (and your production URL) to **Supabase Auth → URL Configuration**.

---

## Project Layout & Verified Metrics

```text
src/
  app/
    page.tsx                          Main Win98 / RSLogix Classic ScanGuard Studio entry
    portal/[token]/page.tsx           Branded Integrator Client Portal (+ offline /portal/demo)
    api/v1/                           11 REST route handlers (16 HTTP operations)
    auth/callback/route.ts            Supabase PKCE OAuth / Magic-Link callback
  components/                         13 interactive industrial UI views, modals & PDF print sheet
  lib/
    plc/parser.ts                     Multi-platform PLC parser (2,867 LOC)
    plc/analyzer.ts                   25 deterministic static & vendor-specific rules (2,414 LOC)
    plc/samples.ts                    6 realistic multi-vendor PLC sample exports (705 LOC)
    plc/report-markdown.ts            White-label Markdown report generator
    ai/audit-engine.ts                AI SDK v7 structured audit, copilot stream & preview fallback
    business/templates.ts             7-vendor export guides, pricing/ROI math & SOW templates
    supabase/                         SSR/browser clients + RLS/RPC audit repository
supabase/migrations/                  462-line hardened Postgres schema, 16 RLS policies & 3 RPCs
scripts/test-plc-engine.ts            16 verification suites (78 assertions), zero external network calls
```

---

## Deploying to Vercel

ScanGuard includes a preconfigured [`vercel.json`](vercel.json) with 60-second API function timeouts for `/api/v1/**/*.ts` and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`).

1. Import this repository into [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**, Node.js version: **22.x**).
2. Add optional environment variables (`AI_GATEWAY_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SCANGUARD_API_KEY`) or deploy directly in zero-credential Demo Mode.
3. If using Supabase Auth, add `https://<your-vercel-domain>/auth/callback` to Supabase Auth **Redirect URLs**.

---

## Engineering & Functional Safety Disclaimer

ScanGuard PLC performs independent, read-only code quality, architecture, and commissioning hygiene audits on exported PLC source files. It is an engineering review aid and **does not** replace formal machinery risk assessments (ISO 12100), functional safety validation (ISO 13849-1 / IEC 62061 / IEC 61511), physical Factory/Site Acceptance Testing (FAT/SAT), or licensed Professional Engineer (PE) sign-off.
