# ScanGuard PLC — Multi-Platform PLC Code Audit Platform

**ScanGuard PLC** is an independent, read-only PLC code auditing platform purpose-built for controls engineering consultancies and **small system integrators**. It combines a deterministic multi-platform PLC parser and 25-rule static analysis engine with **AI SDK v7** semantic code reviews, interactive finding triage, a Supabase-backed **Integrator Client Portal**, white-label printable PDF reports, an SOW & ROI Business Toolkit, and a programmatic REST API.

> **100% Read-Only & Offline-Safe by Design:** ScanGuard inspects exported PLC text/XML files only—it never connects to live controllers or modifies running plant hardware. Deterministic static auditing runs completely offline with zero API keys, and AI analysis supports local **Ollama** endpoints for strict NDA / air-gapped facilities.

---

## Core Capabilities

- **Multi-File Batch Audit Intake & Studio UI** — Obsidian-glass workspace with `Cmd/Ctrl+K` Command Palette, drag-and-drop multi-file uploads, paste-code mode, interactive 7-vendor export guides, and 6 built-in real-world sample integrator projects.
- **25 Deterministic Static & Vendor-Specific PLC Rules** — Instant, repeatable scoring (`0–100` Health Score, `A–F` Grade, and 6 category sub-scores) covering safety segregation, motion interlocks, PackML state transitions, scan watchdog traps, commissioning bypasses, Siemens TIA Styleguide compliance, Rockwell `JMP`/`LBL`/`SSV` safety, and OT credential hygiene.
- **Interactive Audit Workbench & Zero-Dependency PLC Syntax Highlighter** — Inspect Ladder mnemonics (`XIC`, `XIO`, `OTE`, `OTL`, `OTU`, `TON`, `MAM`, `SSV`, `AFI`), IEC 61131-3 / SCL keywords, hardware I/O (`Local:1:I.Data.0`, `%IW64:P`, `%M10.0`), smooth scroll-to-line inspection, keyboard triage (`ArrowUp`/`ArrowDown`), and streaming **AI Controls Copilot** refactoring.
- **Supabase Cloud Sync, Client Portal & Scoped API Keys** — Authenticated multi-user audit portfolio with Row Level Security (RLS), expiring tokenized **Integrator Client Portal** (`/portal/[token]`) for collaborative remediation sign-off, and SHA-256 hashed scoped API keys (`sg_live_*`).
- **Business Toolkit & White-Label PDF Delivery** — Pricing & ROI calculator, deterministic + AI-tailored Statement of Work (SOW) generator, and print-ready white-paper client audit reports with executive summary, FAT checklist, and 3-party sign-off block.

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

Every uploaded PLC export is evaluated deterministically before any optional AI call runs. All 13 parser and rule regression suites (including clean negative suites verifying 0 false positives) are tested in [`scripts/test-plc-engine.ts`](scripts/test-plc-engine.ts).

### Core Cross-Platform Rules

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

### Vendor-Specific & Standards-Specific Rules

| Rule ID | Severity | Target Scope | Detection Summary |
| --- | --- | --- | --- |
| `PLC-SAF-002` | Critical | GuardLogix / Siemens Fail-Safe / IEC Safety | Detects `Class="Safety"` or `F_` fail-safe tags written outside safety tasks, plus safety/E-Stop/guard reset inputs evaluated without rising-edge one-shot detection (`ONS`/`OSR`/`R_TRIG`/`P_TRIG`) |
| `PLC-MOT-001` | High | Rockwell CIP Motion & PLCopen Motion | Flags `MSO`, `MAM`, `MAJ`, `MC_Power`, `MC_MoveAbsolute`, `MC_MoveVelocity`, `MC_MoveRelative` executed without visible Homed, SafetyOK/STO, or AxisFault interlocks |
| `PLC-PML-001` | High | ANSI/ISA-TR88.00.02 (PackML) | Flags direct Fault/Abort → Execute jumps, Stopped/Idle → Execute transitions lacking Resetting/Homing guards, and Fault/Abort entries that fail to de-energize active actuator outputs |
| `PLC-SIE-001` | Medium | Siemens TIA Portal S7-1200/S7-1500 | Enforces Siemens Programming Styleguide inside reusable `FB`/`FC` blocks by flagging global `%M` bit memory markers and immediate peripheral I/O (`:P`, `%IW`/`%QW`) |
| `PLC-RWK-001` | High | Rockwell Studio 5000 / Logix 5000 | Detects backward `JMP`/`LBL` intra-scan loops risking Task Watchdog faults and `SSV(Program, ..., MajorFaultRecord, ...)` clearing faults without latching an HMI diagnostic alarm |

---

## AI SDK v7 Multi-Provider Architecture

ScanGuard uses the **Vercel AI SDK v7** (`ai` with structured `generateText` + `Output.object` Zod schemas and `streamText` + `createTextStreamResponse`) to layer semantic PLC code analysis, FAT test-plan generation, SOW drafting, and interactive copilot refactoring on top of deterministic static results.

| Provider ID | Adapter Package | Default Model | Environment Variable | Best For |
| --- | --- | --- | --- | --- |
| `gateway` *(Recommended)* | `@ai-sdk/gateway` | `anthropic/claude-sonnet-5.5` | `AI_GATEWAY_API_KEY` | Single-key multi-model routing (Claude, GPT, Gemini) with failover & spend visibility |
| `openai` | `@ai-sdk/openai` | `gpt-5.4` | `OPENAI_API_KEY` | Direct OpenAI BYOK (`gpt-5.4`, `gpt-5.4-mini`, `o4-mini`) |
| `anthropic` | `@ai-sdk/anthropic` | `claude-sonnet-4-5` | `ANTHROPIC_API_KEY` | Direct Anthropic BYOK (`claude-sonnet-4-5`, `claude-opus-4-5`) |
| `google` | `@ai-sdk/google` | `gemini-2.5-pro` | `GOOGLE_GENERATIVE_AI_API_KEY` | Large-context full-controller `.L5X` exports (`gemini-2.5-pro`, `gemini-2.5-flash`) |
| `openai-compatible` | `@ai-sdk/openai-compatible` | `qwen2.5-coder:32b` | `CUSTOM_AI_BASE_URL` (+ `CUSTOM_AI_API_KEY`) | **Air-gapped / on-prem Ollama** (`http://localhost:11434/v1`), LM Studio, vLLM, Azure OpenAI, or OpenRouter |

- **Per-Request BYOK & Preview Fallback:** Credentials can be configured via server environment variables, in the in-app **Settings** modal, or per REST API request (`ai.apiKey`). When no key is supplied and `allowPreviewFallback` is enabled, endpoints gracefully return deterministic preview output instead of crashing.
- **Air-Gapped Static-Only Mode:** Set `ai.enabled: false` (or toggle offline mode in Settings) to run purely deterministic static analysis with zero outbound LLM requests.

---

## Supabase Auth, RLS Security, Client Portal & Scoped API Keys

ScanGuard works seamlessly in **Local Mode** (browser storage) when Supabase variables are omitted, and unlocks cloud persistence, authentication, shareable client portals, and scoped API keys when connected to Supabase.

### Hardened Schema & Row Level Security (`supabase/migrations/20261209000001_scanguard_schema.sql`)

- **Tables (all with RLS enabled + `TO authenticated` policies using `(select auth.uid())`):**
  - `public.profiles` — Auditor/integrator profile & firm branding defaults (auto-populated via non-exposed `private.handle_new_user()` trigger on `auth.users`).
  - `public.audits` — Cloud-synced PLC audit records, findings JSONB, scores, AI reviews, and branding.
  - `public.client_share_links` — Expiring tokenized links scoped to an owned audit (`share_token`, `allow_status_updates`, `expires_at`, optional `integrator_email`).
  - `public.integrator_api_keys` — Scoped API keys stored strictly as `key_prefix` + SHA-256 `key_hash` (plaintext is never persisted; soft revocation via `revoked_at`).
- **Zero Direct `anon` Table Access:** All `public.*` table privileges are revoked from `public` and `anon`. Public client portal access and API key verification operate exclusively through hardened `SECURITY DEFINER` RPCs with `set search_path = ''`:
  - `public.get_shared_audit_by_token(p_token)` (strips `owner_id`, enforces expiry)
  - `public.update_shared_audit_by_token(...)` (enforces `allow_status_updates` and expiry)
  - `public.verify_integrator_api_key(p_key_hash)` (updates `last_used_at`, ignores revoked keys)

### Shareable Integrator Client Portal (`/portal/[token]`)

Auditors can generate time-bounded share links for any cloud-synced audit from the workbench. Partner system integrators open `/portal/<token>` without needing an account to review findings, inspect syntax-highlighted code snippets, filter by severity, track live remediation progress (`X of Y findings fixed`), and optionally update finding statuses/remediation notes when `allowStatusUpdates` is enabled.

### Scoped Integrator API Keys (`sg_live_*`)

Authenticated users can mint and revoke scoped API keys (`sg_live_<random>`) in the **API Hub** or via `/api/v1/api-keys`. Plaintext keys are displayed once at creation and validated via SHA-256 hash against `public.integrator_api_keys` when passed as `x-api-key` or `Authorization: Bearer <key>` to `/api/v1/audit`.

---

## REST API Reference

All endpoints live under `/api/v1/*` and accept/return JSON (with `multipart/form-data` also supported on `/api/v1/audit` and plain-text streaming on `/api/v1/ask`).

### Authentication Modes

- **Open / Local Mode:** When `SCANGUARD_API_KEY` is unset, `/api/v1/audit`, `/api/v1/ai-review`, `/api/v1/ask`, and `/api/v1/proposal` accept direct requests (and still validate any `x-api-key` / `Bearer` header if provided).
- **Protected Mode:** Set `SCANGUARD_API_KEY` or pass a Supabase-minted `sg_live_*` key via `x-api-key: <key>` or `Authorization: Bearer <key>`.
- **Cloud User Endpoints:** `/api/v1/audits/[id]`, `/api/v1/share`, and `/api/v1/api-keys` require an authenticated Supabase session cookie.

### Endpoints Summary

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/v1/health` | `GET` | Public | Service version, Supabase & AI provider readiness, supported platforms, and endpoint catalog |
| `/api/v1/samples` | `GET` | Public | Built-in multi-platform sample PLC exports for testing and demos |
| `/api/v1/audit` | `POST` | Optional / `x-api-key` / Session | Parse PLC export (`JSON` or `multipart/form-data`), run 25 static rules + optional AI deep review, auto-persist if authenticated |
| `/api/v1/ai-review` | `POST` | Optional | Run standalone AI semantic deep-review on an already-parsed `ParsedPlcProject` + `staticFindings` |
| `/api/v1/ask` | `POST` | Optional | Stream live AI Controls Engineer Copilot answers (`text/plain` stream, `X-ScanGuard-Mode: live \| preview`) |
| `/api/v1/proposal` | `POST` | Optional / `SCANGUARD_API_KEY` | Generate a tailored client-ready PLC audit SOW & Executive Proposal in Markdown (live AI or deterministic template) |
| `/api/v1/audits` | `GET`, `POST` | Session (graceful local fallback) | List or upsert cloud-synced audits in `public.audits` |
| `/api/v1/audits/[id]` | `GET`, `PATCH`, `DELETE` | Supabase Session | Fetch, update findings/scores/AI review/branding, or delete an owned audit |
| `/api/v1/share` | `GET`, `POST` | Supabase Session | List or mint expiring tokenized `/portal/[token]` share links for an owned audit |
| `/api/v1/share/[token]` | `GET`, `PATCH` | Share Token | Fetch a shared audit for the Client Portal or update a finding's status/notes (`410` if expired, `403` if read-only) |
| `/api/v1/api-keys` | `GET`, `POST`, `DELETE` | Supabase Session | List keys, mint a new `sg_live_*` key (returned once), or soft-revoke via `?id=<uuid>` |

### Example API Calls

#### 1. Run a Full PLC Audit (JSON)

```bash
curl -X POST http://localhost:3000/api/v1/audit \
  -H "Content-Type: application/json" \
  -H "x-api-key: sg_live_your_scoped_key" \
  -d '{
    "fileName": "CasePacker.L5X",
    "platform": "auto",
    "clientName": "Midwest Beverage Co.",
    "integratorName": "Apex Motion Integrators",
    "machineType": "High-Speed Case Packer",
    "auditStage": "pre-fat",
    "content": "<RSLogix5000Content ...>...</RSLogix5000Content>",
    "ai": {
      "enabled": true,
      "provider": "gateway",
      "model": "anthropic/claude-sonnet-5.5"
    }
  }'
```

#### 2. Upload a PLC File Directly (`multipart/form-data`)

```bash
curl -X POST http://localhost:3000/api/v1/audit \
  -H "x-api-key: sg_live_your_scoped_key" \
  -F "file=@./exports/Palletizer.scl" \
  -F "platform=siemens" \
  -F "clientName=Heartland Foods" \
  -F "auditStage=pre-fat" \
  -F "aiEnabled=false"
```

#### 3. Generate a Tailored Audit SOW & Proposal

```bash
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
    "urgency": "expedited",
    "ai": { "enabled": true, "provider": "gateway" }
  }'
```

#### 4. Check Service, Supabase & AI Health

```bash
curl http://localhost:3000/api/v1/health
```

---

## Quick Start (Local Development)

### Prerequisites

- **Node.js 22+** and `npm`
- *(Optional)* One AI provider key (`AI_GATEWAY_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, or a local Ollama server)
- *(Optional)* A Supabase project for cloud auth, audit sync, client portal links, and scoped API keys

### 1. Install & Configure

```bash
git clone https://github.com/<your-org>/scanguard-plc.git
cd scanguard-plc
npm ci
cp .env.example .env.local
```

Edit `.env.local` (never committed—strictly ignored by `.gitignore`):

```dotenv
# Optional: AI Provider (leave blank for Air-Gapped Static Mode or configure in Settings UI)
AI_GATEWAY_API_KEY=
AI_GATEWAY_MODEL=anthropic/claude-sonnet-5.5

# Optional: Direct Provider BYOK or Local Ollama
# OPENAI_API_KEY=
# ANTHROPIC_API_KEY=
# GOOGLE_GENERATIVE_AI_API_KEY=
# CUSTOM_AI_BASE_URL=http://localhost:11434/v1
# CUSTOM_AI_MODEL=qwen2.5-coder:32b

# Optional: Static master API key for /api/v1/*
# SCANGUARD_API_KEY=

# Optional: Supabase Cloud Sync, Auth, Client Portal & Scoped API Keys
# NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
# NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
# SUPABASE_SERVICE_ROLE_KEY=   # Optional server-only key for API-key auto-persistence
```

### 2. Apply Supabase Schema *(Optional — Only for Cloud Mode)*

Apply [`supabase/migrations/20261209000001_scanguard_schema.sql`](supabase/migrations/20261209000001_scanguard_schema.sql) via the Supabase SQL Editor or CLI:

```bash
supabase db push
```

In your Supabase project's **Authentication → URL Configuration**, add your local (`http://localhost:3000/auth/callback`) and production (`https://<your-domain>/auth/callback`) redirect URLs.

### 3. Run Locally & Verify

```bash
# Start Next.js 15 dev server at http://localhost:3000
npm run dev

# Run TypeScript typecheck
npm run typecheck

# Run all 13 deterministic PLC parser & rule engine test suites
npx jiti scripts/test-plc-engine.ts

# Production build
npm run build
```

---

## Deploying to Vercel

ScanGuard includes a preconfigured [`vercel.json`](vercel.json) with 60-second API function timeouts for `/api/v1/**/*.ts` and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`).

1. Import this repository into [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**, Node.js version: **22.x**).
2. Add your desired environment variables in **Project Settings → Environment Variables**:
   - **AI (optional):** `AI_GATEWAY_API_KEY` (or direct provider key)
   - **Supabase (optional):** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and optionally `SUPABASE_SERVICE_ROLE_KEY` (server-only)
   - **API Protection (optional):** `SCANGUARD_API_KEY`
3. Deploy — Vercel automatically builds and serves the web studio, `/portal/[token]` client portal, and `/api/v1/*` REST API.
4. Update Supabase Auth **Site URL** and **Redirect URLs** to include `https://<your-vercel-domain>/auth/callback`.

---

## Engineering & Functional Safety Disclaimer

ScanGuard PLC performs independent, read-only code quality, architecture, and commissioning hygiene audits on exported PLC source files. It is an engineering review aid and **does not** replace formal machinery risk assessments (ISO 12100), functional safety validation (ISO 13849-1 / IEC 62061 / IEC 61511), physical Factory/Site Acceptance Testing (FAT/SAT), or licensed Professional Engineer (PE) sign-off.
