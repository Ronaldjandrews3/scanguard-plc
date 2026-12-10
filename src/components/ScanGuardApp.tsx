"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  CornerDownLeft,
  Cpu,
  FileText,
  FolderClock,
  Info,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Play,
  Plus,
  PlusCircle,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { ApiPlaygroundView } from "./ApiPlaygroundView";
import { AuditWorkbench } from "./AuditWorkbench";
import { AuthModal } from "./AuthModal";
import { BusinessToolkitView } from "@/components/BusinessToolkitView";
import { ClientHistoryView } from "./ClientHistoryView";
import { ClientReportView } from "./ClientReportView";
import { NewAuditView } from "./NewAuditView";
import { SettingsModal } from "./SettingsModal";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  DEFAULT_AI_CONFIG,
  loadAiConfig,
  loadBranding,
  loadSavedAudits,
  saveAiConfig,
  saveAudits,
  saveBranding,
} from "@/lib/client/storage";
import { computeAuditScores } from "@/lib/plc/analyzer";
import { SAMPLE_PLC_PROJECTS, type SamplePlcProject } from "@/lib/plc/samples";
import {
  DEFAULT_BRANDING,
  PLATFORM_CATALOG,
  type AiClientConfig,
  type AiProviderId,
  type AuditFinding,
  type AuditRecord,
  type AuditRequestPayload,
  type CompanyBranding,
  type FindingStatus,
} from "@/lib/plc/types";

type AppView = "new" | "workbench" | "history" | "report" | "business" | "api";

type ToastVariant = "success" | "info" | "warning" | "error";

interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

interface NavItemConfig {
  id: AppView;
  label: string;
  shortLabel: string;
  group: "WORKSPACE" | "CLIENT DELIVERY" | "DEVELOPER";
  icon: typeof PlusCircle;
  disabled?: boolean;
  badge?: string;
  badgeTone?: "score" | "neutral";
}

interface CommandAction {
  id: string;
  group: "Navigation" | "Run Vendor Sample" | "Recent Audits" | "Studio Actions";
  title: string;
  subtitle: string;
  keywords: string;
  badge?: string;
  icon: typeof PlusCircle;
  disabled?: boolean;
  run: () => void;
}

const VIEW_META: Record<
  AppView,
  { title: string; groupLabel: string; icon: typeof PlusCircle }
> = {
  new: { title: "New PLC Audit", groupLabel: "Workspace", icon: PlusCircle },
  workbench: { title: "Audit Workbench", groupLabel: "Workspace", icon: Activity },
  report: { title: "Client PDF Report", groupLabel: "Client Delivery", icon: FileText },
  history: { title: "Client Portfolio", groupLabel: "Client Delivery", icon: FolderClock },
  business: {
    title: "Business & Scoping Kit",
    groupLabel: "Client Delivery",
    icon: Briefcase,
  },
  api: { title: "API Hub & Playground", groupLabel: "Developer", icon: Terminal },
};

const NAV_GROUPS: Array<{
  id: NavItemConfig["group"];
  label: string;
}> = [
  { id: "WORKSPACE", label: "WORKSPACE" },
  { id: "CLIENT DELIVERY", label: "CLIENT DELIVERY" },
  { id: "DEVELOPER", label: "DEVELOPER" },
];

const STATUS_TOAST_LABELS: Record<FindingStatus, string> = {
  open: "reopened",
  confirmed: "confirmed",
  fixed: "marked as fixed",
  dismissed: "dismissed",
};

function scoreDotClass(score: number): string {
  if (score >= 85) return "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]";
  if (score >= 70) return "bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.85)]";
  if (score >= 50) return "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.85)]";
  return "bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.9)]";
}

function scoreBadgeClass(score: number): string {
  if (score >= 85) return "border-emerald-500/30 bg-emerald-500/12 text-emerald-300";
  if (score >= 70) return "border-cyan-500/30 bg-cyan-500/12 text-cyan-300";
  if (score >= 50) return "border-amber-500/30 bg-amber-500/12 text-amber-300";
  return "border-red-500/30 bg-red-500/12 text-red-300";
}

export function ScanGuardApp() {
  const [view, setView] = useState<AppView>("new");
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [activeAuditId, setActiveAuditId] = useState<string | null>(null);
  const [aiConfig, setAiConfig] = useState<AiClientConfig>(DEFAULT_AI_CONFIG);
  const [branding, setBranding] = useState<CompanyBranding>(DEFAULT_BRANDING);
  const [serverConfiguredProviders, setServerConfiguredProviders] = useState<
    AiProviderId[]
  >([]);
  const [isRunningAudit, setIsRunningAudit] = useState(false);
  const [isRefreshingAi, setIsRefreshingAi] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<"ai" | "branding">("ai");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Command Palette (⌘K) state
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [commandActiveIndex, setCommandActiveIndex] = useState(0);

  // Floating Toast Notification stack
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Supabase Auth & Cloud Sync state
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [authUser, setAuthUser] = useState<{
    id: string;
    email: string | null;
  } | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    "idle" | "syncing" | "synced" | "error"
  >("idle");

  const auditsRef = useRef<AuditRecord[]>([]);
  const patchTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const noteToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const printTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSettingsToastAtRef = useRef<number>(0);
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const commandListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    auditsRef.current = audits;
  }, [audits]);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => {
        const next = [...prev, { ...toast, id }];
        if (next.length > 4) {
          const evicted = next.slice(0, next.length - 4);
          for (const item of evicted) {
            const oldTimer = toastTimersRef.current.get(item.id);
            if (oldTimer) {
              clearTimeout(oldTimer);
              toastTimersRef.current.delete(item.id);
            }
          }
          return next.slice(-4);
        }
        return next;
      });

      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const patchTimers = patchTimersRef.current;
    const toastTimers = toastTimersRef.current;
    return () => {
      for (const timer of patchTimers.values()) {
        clearTimeout(timer);
      }
      patchTimers.clear();
      for (const timer of toastTimers.values()) {
        clearTimeout(timer);
      }
      toastTimers.clear();
      if (noteToastTimerRef.current) {
        clearTimeout(noteToastTimerRef.current);
      }
      if (printTimerRef.current) {
        clearTimeout(printTimerRef.current);
      }
    };
  }, []);

  const persistAudits = useCallback((next: AuditRecord[]) => {
    auditsRef.current = next;
    setAudits(next);
    saveAudits(next);
  }, []);

  const syncCreateAudit = useCallback(
    async (record: AuditRecord): Promise<boolean> => {
      setCloudSyncStatus("syncing");
      try {
        const res = await fetch("/api/v1/audits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.persisted === false) {
          setCloudSyncStatus("error");
          pushToast({
            variant: "warning",
            title: "Cloud sync delayed",
            description: "Saved locally; retry cloud sync when connected.",
          });
          return false;
        }
        setCloudSyncStatus("synced");
        return true;
      } catch {
        setCloudSyncStatus("error");
        pushToast({
          variant: "warning",
          title: "Cloud sync offline",
          description: "Audit saved in local browser storage.",
        });
        return false;
      }
    },
    [pushToast]
  );

  const syncPatchAudit = useCallback(
    async (updatedAudit: AuditRecord): Promise<void> => {
      setCloudSyncStatus("syncing");
      try {
        const res = await fetch(
          `/api/v1/audits/${encodeURIComponent(updatedAudit.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              findings: updatedAudit.findings,
              healthScore: updatedAudit.healthScore,
              grade: updatedAudit.grade,
              categoryScores: updatedAudit.categoryScores,
              aiReview: updatedAudit.aiReview,
              branding: updatedAudit.branding,
            }),
          }
        );
        if (res.status === 404) {
          await syncCreateAudit(updatedAudit);
          return;
        }
        setCloudSyncStatus(res.ok ? "synced" : "error");
      } catch {
        setCloudSyncStatus("error");
      }
    },
    [syncCreateAudit]
  );

  const syncDeleteAudit = useCallback(async (id: string): Promise<void> => {
    setCloudSyncStatus("syncing");
    try {
      const res = await fetch(`/api/v1/audits/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setCloudSyncStatus(res.ok || res.status === 404 ? "synced" : "error");
    } catch {
      setCloudSyncStatus("error");
    }
  }, []);

  const loadAndMergeCloudAudits = useCallback(
    async (notify = true) => {
      setCloudSyncStatus("syncing");
      try {
        const res = await fetch("/api/v1/audits", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.source !== "supabase" || !Array.isArray(data?.audits)) {
          setCloudSyncStatus("idle");
          return;
        }

        const cloudAudits = data.audits as AuditRecord[];
        const localAudits =
          auditsRef.current.length > 0 ? auditsRef.current : loadSavedAudits();

        const mergedMap = new Map<string, AuditRecord>();
        for (const cloud of cloudAudits) {
          mergedMap.set(cloud.id, cloud);
        }

        const unsavedLocal: AuditRecord[] = [];
        for (const local of localAudits) {
          const existing = mergedMap.get(local.id);
          if (!existing) {
            mergedMap.set(local.id, local);
            unsavedLocal.push(local);
          } else {
            const localTime = Date.parse(local.updatedAt || local.createdAt) || 0;
            const cloudTime =
              Date.parse(existing.updatedAt || existing.createdAt) || 0;
            if (localTime > cloudTime) {
              mergedMap.set(local.id, local);
            }
          }
        }

        const merged = Array.from(mergedMap.values()).sort(
          (a, b) =>
            (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
        );

        persistAudits(merged);
        setActiveAuditId((prev) =>
          prev && merged.some((a) => a.id === prev) ? prev : merged[0]?.id || null
        );

        if (unsavedLocal.length > 0) {
          await Promise.allSettled(
            unsavedLocal.map((localAudit) =>
              fetch("/api/v1/audits", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(localAudit),
              })
            )
          );
        }

        setCloudSyncStatus("synced");
        if (notify) {
          pushToast({
            variant: "info",
            title: "Cloud portfolio synced",
            description: `${merged.length} audit${merged.length === 1 ? "" : "s"} synchronized with Supabase.`,
          });
        }
      } catch {
        setCloudSyncStatus("error");
        if (notify) {
          pushToast({
            variant: "warning",
            title: "Cloud sync failed",
            description: "Working with locally cached audits until reconnected.",
          });
        }
      }
    },
    [persistAudits, pushToast]
  );

  // Hydrate persisted state, health status, and Supabase auth session
  useEffect(() => {
    let mounted = true;
    const saved = loadSavedAudits();
    auditsRef.current = saved;
    setAudits(saved);
    if (saved.length > 0) {
      setActiveAuditId(saved[0].id);
    }
    setAiConfig(loadAiConfig());
    setBranding(loadBranding());

    fetch("/api/v1/health")
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return;
        if (Array.isArray(data?.ai?.configuredProviders)) {
          setServerConfiguredProviders(data.ai.configuredProviders);
        }
        if (typeof data?.supabase?.configured === "boolean") {
          setSupabaseConfigured((prev) => prev || data.supabase.configured);
        }
      })
      .catch(() => {
        // Ignore transient health check failure
      });

    const supabase = createSupabaseBrowserClient();
    let unsubscribe: (() => void) | undefined;

    if (supabase) {
      setSupabaseConfigured(true);
      supabase.auth
        .getUser()
        .then(({ data }) => {
          if (!mounted) return;
          setAuthUser(
            data.user
              ? { id: data.user.id, email: data.user.email ?? null }
              : null
          );
        })
        .catch(() => {
          // Ignore transient auth check error
        });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!mounted) return;
        setAuthUser(
          session?.user
            ? { id: session.user.id, email: session.user.email ?? null }
            : null
        );
      });
      unsubscribe = () => subscription.unsubscribe();
    }

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, []);

  // Sync cloud portfolio whenever the authenticated user changes
  useEffect(() => {
    if (!authUser?.id) {
      setCloudSyncStatus("idle");
      return;
    }
    void loadAndMergeCloudAudits(true);
  }, [authUser?.id, loadAndMergeCloudAudits]);

  const activeAudit = audits.find((a) => a.id === activeAuditId) || null;

  const openCommandPalette = useCallback(() => {
    setMobileMenuOpen(false);
    setCommandQuery("");
    setCommandActiveIndex(0);
    setCommandOpen(true);
  }, []);

  // Global Cmd/Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => {
          const next = !prev;
          if (next) {
            setMobileMenuOpen(false);
            setCommandQuery("");
            setCommandActiveIndex(0);
          }
          return next;
        });
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (!commandOpen) return;
    const raf = requestAnimationFrame(() => {
      commandInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [commandOpen]);

  const handleSignOut = async () => {
    for (const timer of patchTimersRef.current.values()) {
      clearTimeout(timer);
    }
    patchTimersRef.current.clear();

    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {
        // Ignore sign-out network errors and clear local session state
      });
    }
    setAuthUser(null);
    setCloudSyncStatus("idle");
    pushToast({
      variant: "info",
      title: "Signed out",
      description: "Switched back to local browser storage.",
    });
  };

  const notifySettingsSaved = useCallback(
    (description: string) => {
      const now = Date.now();
      if (now - lastSettingsToastAtRef.current < 150) return;
      lastSettingsToastAtRef.current = now;
      pushToast({
        variant: "success",
        title: "Studio settings saved",
        description,
      });
    },
    [pushToast]
  );

  const handleSaveAiConfig = (cfg: AiClientConfig) => {
    setAiConfig(cfg);
    saveAiConfig(cfg);
    notifySettingsSaved(
      cfg.enabled
        ? `AI route set to ${cfg.model} & branding updated.`
        : "Switched to air-gapped static offline mode."
    );
  };

  const handleSaveBranding = (b: CompanyBranding) => {
    setBranding(b);
    saveBranding(b);
    notifySettingsSaved(`White-label firm updated to ${b.companyName}.`);
  };

  const handleRunAudit = useCallback(
    async (payload: AuditRequestPayload) => {
      setIsRunningAudit(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/v1/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            branding,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || `HTTP ${res.status} audit failure`);
        }
        const record = data as AuditRecord;
        const next = [record, ...auditsRef.current.filter((a) => a.id !== record.id)];
        persistAudits(next);
        setActiveAuditId(record.id);
        setView("workbench");
        pushToast({
          variant: "success",
          title: `Audit complete — Grade ${record.grade}`,
          description: `${record.project.projectName} • Score ${record.healthScore}/100 • ${record.findings.length} findings`,
        });
        if (authUser) {
          void syncCreateAudit(record);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to run PLC audit.";
        setErrorMessage(message);
        pushToast({
          variant: "error",
          title: "PLC audit failed",
          description: message,
        });
      } finally {
        setIsRunningAudit(false);
      }
    },
    [authUser, branding, persistAudits, pushToast, syncCreateAudit]
  );

  const handleRunSampleQuick = useCallback(
    (sample: SamplePlcProject) => {
      pushToast({
        variant: "info",
        title: `Auditing ${PLATFORM_CATALOG[sample.platform].label}`,
        description: sample.fileName,
      });
      void handleRunAudit({
        fileName: sample.fileName,
        content: sample.content,
        platform: sample.platform,
        clientName: sample.clientName,
        integratorName: sample.integratorName,
        projectCode: sample.projectCode,
        machineType: sample.machineType,
        auditStage: sample.auditStage,
        ai: aiConfig,
      });
    },
    [aiConfig, handleRunAudit, pushToast]
  );

  const handleUpdateFinding = (
    findingId: string,
    patch: Partial<Pick<AuditFinding, "status" | "auditorNotes">>
  ) => {
    if (!activeAudit) return;
    const targetFinding = activeAudit.findings.find((f) => f.id === findingId);
    const updatedFindings = activeAudit.findings.map((f) =>
      f.id === findingId ? { ...f, ...patch } : f
    );
    const scores = computeAuditScores(updatedFindings);
    const updatedAudit: AuditRecord = {
      ...activeAudit,
      updatedAt: new Date().toISOString(),
      findings: updatedFindings,
      healthScore: scores.healthScore,
      grade: scores.grade,
      categoryScores: scores.categoryScores,
    };
    const next = audits.map((a) => (a.id === updatedAudit.id ? updatedAudit : a));
    persistAudits(next);

    if (patch.status !== undefined) {
      pushToast({
        variant: patch.status === "fixed" ? "success" : "info",
        title: `Finding ${STATUS_TOAST_LABELS[patch.status]}`,
        description: targetFinding
          ? `${targetFinding.ruleId} • Score now ${scores.healthScore}/100`
          : `Health score recalculated (${scores.healthScore}/100)`,
      });
    } else if (patch.auditorNotes !== undefined) {
      if (noteToastTimerRef.current) {
        clearTimeout(noteToastTimerRef.current);
      }
      noteToastTimerRef.current = setTimeout(() => {
        noteToastTimerRef.current = null;
        pushToast({
          variant: "info",
          title: "Auditor note saved",
          description: targetFinding
            ? `Updated notes for ${targetFinding.ruleId}`
            : undefined,
        });
      }, 950);
    }

    if (authUser) {
      const existingTimer = patchTimersRef.current.get(updatedAudit.id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        patchTimersRef.current.delete(updatedAudit.id);
      }
      if (patch.status !== undefined) {
        void syncPatchAudit(updatedAudit);
      } else {
        const timer = setTimeout(() => {
          patchTimersRef.current.delete(updatedAudit.id);
          void syncPatchAudit(updatedAudit);
        }, 450);
        patchTimersRef.current.set(updatedAudit.id, timer);
      }
    }
  };

  const handleRerunAiReview = async () => {
    if (!activeAudit) return;
    setIsRefreshingAi(true);
    setErrorMessage(null);
    try {
      const staticOnly = activeAudit.findings.filter((f) => f.source === "static");
      const res = await fetch("/api/v1/ai-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: activeAudit.project,
          staticFindings: staticOnly,
          clientName: activeAudit.clientName,
          integratorName: activeAudit.integratorName,
          machineType: activeAudit.machineType,
          auditStage: activeAudit.auditStage,
          ai: aiConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to refresh AI review");
      }
      const merged = [...staticOnly, ...(data.aiFindings || [])];
      const sevOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;
      merged.sort(
        (a: AuditFinding, b: AuditFinding) =>
          sevOrder[a.severity] - sevOrder[b.severity]
      );
      const scores = computeAuditScores(merged);
      const updatedAudit: AuditRecord = {
        ...activeAudit,
        updatedAt: new Date().toISOString(),
        findings: merged,
        aiReview: data,
        healthScore: scores.healthScore,
        grade: scores.grade,
        categoryScores: scores.categoryScores,
      };
      persistAudits(
        auditsRef.current.map((a) => (a.id === updatedAudit.id ? updatedAudit : a))
      );
      pushToast({
        variant: "success",
        title: "AI deep-review updated",
        description: `${data.mode === "live" ? "Live LLM" : "Preview"} • ${data.aiFindings?.length ?? 0} semantic findings • Grade ${scores.grade}`,
      });
      if (authUser) {
        void syncPatchAudit(updatedAudit);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI review failed";
      setErrorMessage(message);
      pushToast({
        variant: "error",
        title: "AI review failed",
        description: message,
      });
    } finally {
      setIsRefreshingAi(false);
    }
  };

  const handleDeleteAudit = (id: string) => {
    const removed = audits.find((a) => a.id === id);
    const existingTimer = patchTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      patchTimersRef.current.delete(id);
    }
    const next = audits.filter((a) => a.id !== id);
    persistAudits(next);
    if (activeAuditId === id) {
      setActiveAuditId(next[0]?.id || null);
      if (view === "workbench" || view === "report") {
        setView(next.length > 0 ? "workbench" : "new");
      }
    }
    pushToast({
      variant: "info",
      title: "Audit removed",
      description: removed ? removed.project.projectName : "Removed from portfolio.",
    });
    if (authUser) {
      void syncDeleteAudit(id);
    }
  };

  const openSettings = useCallback((tab: "ai" | "branding") => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  }, []);

  const triggerPrintReport = useCallback(() => {
    if (!activeAudit) return;
    const needsSwitch = view !== "report";
    if (needsSwitch) {
      setView("report");
    }
    if (printTimerRef.current) {
      clearTimeout(printTimerRef.current);
    }
    printTimerRef.current = setTimeout(
      () => {
        printTimerRef.current = null;
        window.print();
      },
      needsSwitch ? 260 : 120
    );
  }, [activeAudit, view]);

  const hasLiveAi =
    aiConfig.enabled &&
    (Boolean(aiConfig.apiKey?.trim()) ||
      serverConfiguredProviders.includes(aiConfig.provider) ||
      (aiConfig.provider === "openai-compatible" && Boolean(aiConfig.baseUrl?.trim())));

  const navItems: NavItemConfig[] = useMemo(
    () => [
      {
        id: "new",
        label: "New PLC Audit",
        shortLabel: "New Audit",
        group: "WORKSPACE",
        icon: PlusCircle,
      },
      {
        id: "workbench",
        label: "Audit Workbench",
        shortLabel: "Workbench",
        group: "WORKSPACE",
        icon: Activity,
        disabled: !activeAudit,
        badge: activeAudit ? `${activeAudit.healthScore}` : undefined,
        badgeTone: "score",
      },
      {
        id: "report",
        label: "Client PDF Report",
        shortLabel: "PDF Report",
        group: "CLIENT DELIVERY",
        icon: FileText,
        disabled: !activeAudit,
      },
      {
        id: "history",
        label: "Client Portfolio",
        shortLabel: "Portfolio",
        group: "CLIENT DELIVERY",
        icon: FolderClock,
        badge: audits.length > 0 ? String(audits.length) : undefined,
        badgeTone: "neutral",
      },
      {
        id: "business",
        label: "Business & Scoping Kit",
        shortLabel: "Business Kit",
        group: "CLIENT DELIVERY",
        icon: Briefcase,
      },
      {
        id: "api",
        label: "API Hub & Playground",
        shortLabel: "API Hub",
        group: "DEVELOPER",
        icon: Terminal,
      },
    ],
    [activeAudit, audits.length]
  );

  // Command Palette actions list
  const commandActions: CommandAction[] = useMemo(() => {
    const actions: CommandAction[] = [
      // Navigation
      {
        id: "nav-new",
        group: "Navigation",
        title: "New PLC Audit",
        subtitle: "Upload multi-file PLC exports or paste code",
        keywords: "new upload audit intake start dropzone",
        icon: PlusCircle,
        run: () => setView("new"),
      },
      {
        id: "nav-workbench",
        group: "Navigation",
        title: "Audit Workbench",
        subtitle: activeAudit
          ? `Inspect ${activeAudit.project.projectName} (${activeAudit.findings.length} findings)`
          : "Run or select an audit first",
        keywords: "workbench findings code inspector copilot tags",
        badge: activeAudit ? `${activeAudit.healthScore}/100` : undefined,
        icon: Activity,
        disabled: !activeAudit,
        run: () => setView("workbench"),
      },
      {
        id: "nav-report",
        group: "Navigation",
        title: "Client PDF Report",
        subtitle: activeAudit
          ? `White-label deliverable for ${activeAudit.clientName}`
          : "Run or select an audit first",
        keywords: "pdf report client deliverable white label print export",
        icon: FileText,
        disabled: !activeAudit,
        run: () => setView("report"),
      },
      {
        id: "nav-history",
        group: "Navigation",
        title: "Client Portfolio",
        subtitle: `Browse & manage ${audits.length} saved integrator audit${audits.length === 1 ? "" : "s"}`,
        keywords: "history portfolio clients archive audits list",
        badge: audits.length > 0 ? String(audits.length) : undefined,
        icon: FolderClock,
        run: () => setView("history"),
      },
      {
        id: "nav-business",
        group: "Navigation",
        title: "Business & Scoping Kit",
        subtitle: "Pricing calculator, AI SOW proposals & client export guides",
        keywords: "business pricing roi sow proposal scoping export guide",
        icon: Briefcase,
        run: () => setView("business"),
      },
      {
        id: "nav-api",
        group: "Navigation",
        title: "API Hub & Playground",
        subtitle: "REST endpoints, streaming AI tester & scoped API keys",
        keywords: "api rest curl playground developer keys streaming",
        icon: Terminal,
        run: () => setView("api"),
      },

      // All 6 PLC Vendor Samples (1-click run)
      ...SAMPLE_PLC_PROJECTS.map((sample) => ({
        id: `sample-${sample.id}`,
        group: "Run Vendor Sample" as const,
        title: `Run ${PLATFORM_CATALOG[sample.platform].label} Sample`,
        subtitle: `${sample.machineType} • ${sample.fileName}`,
        keywords: `sample demo run ${sample.platform} ${PLATFORM_CATALOG[sample.platform].label} ${sample.title} ${sample.fileName} ${sample.machineType}`,
        badge: sample.platform.toUpperCase(),
        icon: Play,
        disabled: isRunningAudit,
        run: () => handleRunSampleQuick(sample),
      })),

      // Studio Actions
      {
        id: "action-ai-settings",
        group: "Studio Actions",
        title: "Configure AI Provider & Keys",
        subtitle: aiConfig.enabled
          ? `Active: ${aiConfig.provider} • ${aiConfig.model}`
          : "Currently in Air-Gapped Static Offline Mode",
        keywords: "settings ai model api key openai anthropic gemini gateway ollama",
        icon: Cpu,
        run: () => openSettings("ai"),
      },
      {
        id: "action-branding",
        group: "Studio Actions",
        title: "Customize Audit Firm Branding",
        subtitle: `${branding.companyName} • ${branding.auditorName}`,
        keywords: "branding white label company letterhead auditor settings",
        icon: Building2,
        run: () => openSettings("branding"),
      },
      {
        id: "action-print-pdf",
        group: "Studio Actions",
        title: "Print / Save Active Report as PDF",
        subtitle: activeAudit
          ? `Open print dialog for ${activeAudit.project.projectName}`
          : "Select an audit first to export PDF",
        keywords: "print pdf export save report deliverable",
        icon: Printer,
        disabled: !activeAudit,
        run: () => triggerPrintReport(),
      },
      authUser
        ? {
            id: "action-cloud-sync",
            group: "Studio Actions",
            title: "Sync Cloud Portfolio Now",
            subtitle: `Signed in as ${authUser.email || "Authenticated Auditor"}`,
            keywords: "cloud sync supabase refresh pull push account",
            icon: RefreshCw,
            run: () => void loadAndMergeCloudAudits(true),
          }
        : {
            id: "action-sign-in",
            group: "Studio Actions",
            title: "Sign In / Setup Cloud Sync",
            subtitle: supabaseConfigured
              ? "Sync audits, client portals & scoped API keys"
              : "Configure Supabase Auth & cloud storage",
            keywords: "sign in login auth cloud sync supabase account",
            icon: Cloud,
            run: () => setAuthModalOpen(true),
          },

      // Recent Audits (top 4)
      ...audits.slice(0, 4).map((record) => ({
        id: `audit-${record.id}`,
        group: "Recent Audits" as const,
        title: record.project.projectName,
        subtitle: `${record.clientName} • ${record.project.platformLabel}`,
        keywords: `recent audit open ${record.project.projectName} ${record.clientName} ${record.projectCode} ${record.project.platformLabel}`,
        badge: `${record.healthScore} (${record.grade})`,
        icon: FolderClock,
        run: () => {
          setActiveAuditId(record.id);
          setView("workbench");
        },
      })),
    ];

    return actions;
  }, [
    activeAudit,
    aiConfig.enabled,
    aiConfig.model,
    aiConfig.provider,
    audits,
    authUser,
    branding.auditorName,
    branding.companyName,
    handleRunSampleQuick,
    isRunningAudit,
    loadAndMergeCloudAudits,
    openSettings,
    supabaseConfigured,
    triggerPrintReport,
  ]);

  const filteredCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return commandActions;
    const tokens = q.split(/\s+/).filter(Boolean);
    return commandActions.filter((cmd) => {
      const haystack = `${cmd.title} ${cmd.subtitle} ${cmd.keywords} ${cmd.group}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [commandActions, commandQuery]);

  const groupedCommands = useMemo(() => {
    const order: CommandAction["group"][] = [
      "Navigation",
      "Run Vendor Sample",
      "Studio Actions",
      "Recent Audits",
    ];
    const result: Array<{
      group: CommandAction["group"];
      items: Array<{ action: CommandAction; flatIndex: number }>;
    }> = [];
    let flatIndex = 0;
    for (const group of order) {
      const matched = filteredCommands.filter((c) => c.group === group);
      if (matched.length > 0) {
        result.push({
          group,
          items: matched.map((action) => ({ action, flatIndex: flatIndex++ })),
        });
      }
    }
    return result;
  }, [filteredCommands]);

  const flatVisibleCommands = useMemo(
    () => groupedCommands.flatMap((g) => g.items.map((item) => item.action)),
    [groupedCommands]
  );

  // Clamp active index and ensure an enabled item is highlighted when list changes
  useEffect(() => {
    setCommandActiveIndex((prev) => {
      if (flatVisibleCommands.length === 0) return 0;
      const clamped = Math.min(prev, flatVisibleCommands.length - 1);
      if (!flatVisibleCommands[clamped]?.disabled) return clamped;
      const firstEnabled = flatVisibleCommands.findIndex((c) => !c.disabled);
      return firstEnabled >= 0 ? firstEnabled : 0;
    });
  }, [flatVisibleCommands]);

  // Keep highlighted command row visible when navigating with arrow keys
  useEffect(() => {
    if (!commandOpen) return;
    const container = commandListRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-cmd-index="${commandActiveIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [commandActiveIndex, commandOpen]);

  const executeCommand = useCallback((action: CommandAction) => {
    if (action.disabled) return;
    setCommandOpen(false);
    action.run();
  }, []);

  const handleCommandKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setCommandOpen(false);
      return;
    }
    if (flatVisibleCommands.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCommandActiveIndex((prev) => {
        const len = flatVisibleCommands.length;
        for (let step = 1; step <= len; step++) {
          const idx = (prev + step) % len;
          if (!flatVisibleCommands[idx]?.disabled) return idx;
        }
        return prev;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCommandActiveIndex((prev) => {
        const len = flatVisibleCommands.length;
        for (let step = 1; step <= len; step++) {
          const idx = (prev - step + len) % len;
          if (!flatVisibleCommands[idx]?.disabled) return idx;
        }
        return prev;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const current = flatVisibleCommands[commandActiveIndex];
      if (current) executeCommand(current);
    }
  };

  const currentViewMeta = VIEW_META[view];
  const CurrentViewIcon = currentViewMeta.icon;

  return (
    <div className="flex min-h-screen bg-[#07090e] bg-industrial-grid text-zinc-100">
      {/* Desktop Sticky Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#080b12]/90 backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-screen">
        {/* Brand Header */}
        <div className="flex h-14 items-center gap-3 border-b border-white/[0.06] px-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/25 to-amber-600/5 text-amber-400 shadow-[0_0_24px_-6px_rgba(245,158,11,0.6),inset_0_1px_0_rgba(255,255,255,0.16)]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display truncate text-sm font-bold tracking-tight text-zinc-50">
              ScanGuard PLC
            </div>
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
              Controls Studio
            </div>
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((group) => {
            const items = navItems.filter((item) => item.group === group.id);
            return (
              <div key={group.id}>
                <div className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500/90">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = view === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={item.disabled}
                        onClick={() => setView(item.id)}
                        className={`group relative flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-all duration-150 ${
                          active
                            ? "bg-gradient-to-r from-amber-500/[0.13] via-amber-500/[0.05] to-transparent font-semibold text-zinc-50 ring-1 ring-inset ring-amber-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                            : item.disabled
                              ? "cursor-not-allowed text-zinc-600"
                              : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                        }`}
                      >
                        {active ? (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]"
                          />
                        ) : null}
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors ${
                              active
                                ? "text-amber-400"
                                : item.disabled
                                  ? "text-zinc-700"
                                  : "text-zinc-500 group-hover:text-zinc-300"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge ? (
                          <span
                            className={`ml-2 shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              item.badgeTone === "score" && activeAudit
                                ? scoreBadgeClass(activeAudit.healthScore)
                                : "border-white/[0.08] bg-white/[0.04] text-zinc-300"
                            }`}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Cloud Sync & AI Settings Cards */}
        <div className="space-y-2 border-t border-white/[0.06] bg-zinc-950/35 p-3">
          {/* Account / Cloud Sync Card */}
          {authUser ? (
            <div className="rounded-xl border border-emerald-500/25 bg-gradient-to-b from-emerald-500/[0.08] to-zinc-950/70 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                  {cloudSyncStatus === "syncing" ? (
                    <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
                  ) : (
                    <span
                      className={`h-2 w-2 rounded-full ${
                        cloudSyncStatus === "error"
                          ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]"
                          : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      }`}
                    />
                  )}
                  {cloudSyncStatus === "syncing"
                    ? "Syncing Cloud..."
                    : cloudSyncStatus === "error"
                      ? "Sync Retry Needed"
                      : "Supabase Synced"}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-zinc-950/80 px-2 py-0.5 text-[10px] font-medium text-zinc-400 transition hover:border-white/[0.16] hover:text-zinc-100"
                >
                  <LogOut className="h-2.5 w-2.5" />
                  Sign Out
                </button>
              </div>
              <div
                className="mt-1.5 truncate font-mono text-[10px] text-zinc-300"
                title={authUser.email || authUser.id}
              >
                {authUser.email || "Authenticated Auditor"}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="group flex w-full flex-col rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all hover:border-cyan-500/35 hover:bg-white/[0.045]"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  {supabaseConfigured ? (
                    <Cloud className="h-3.5 w-3.5 text-cyan-400" />
                  ) : (
                    <CloudOff className="h-3.5 w-3.5 text-zinc-400" />
                  )}
                  Sign In / Cloud Sync
                </span>
                <LogIn className="h-3.5 w-3.5 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-cyan-300" />
              </div>
              <span className="mt-1 truncate font-mono text-[10px] text-zinc-500">
                {supabaseConfigured
                  ? "Sync audits, portals & keys"
                  : "Local Mode • Setup Cloud Sync"}
              </span>
            </button>
          )}

          {/* AI Settings Card */}
          <button
            type="button"
            onClick={() => openSettings("ai")}
            className="group flex w-full flex-col rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all hover:border-amber-500/35 hover:bg-white/[0.045]"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <span
                  className={`h-2 w-2 rounded-full ${
                    !aiConfig.enabled
                      ? "bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)]"
                      : hasLiveAi
                        ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                        : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]"
                  }`}
                />
                {!aiConfig.enabled
                  ? "Static Offline Mode"
                  : hasLiveAi
                    ? "Live AI API Ready"
                    : "AI Preview Mode"}
              </span>
              <Settings className="h-3.5 w-3.5 text-zinc-500 transition group-hover:rotate-45 group-hover:text-amber-300" />
            </div>
            <span className="mt-1 truncate font-mono text-[10px] text-zinc-500">
              {aiConfig.enabled ? aiConfig.model : "Zero external calls"}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Studio Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Global Sticky Top Header Bar */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-white/[0.06] bg-zinc-950/75 px-4 backdrop-blur-xl lg:px-6">
          {/* Left: Mobile Brand + Desktop Breadcrumb + Active Project Pill */}
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Mobile Menu & Brand */}
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((m) => !m)}
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-zinc-300 transition hover:bg-white/[0.07]"
                aria-label="Toggle navigation menu"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Menu className="h-4 w-4" />
                )}
              </button>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-amber-400" />
                <span className="font-display text-sm font-bold tracking-tight text-zinc-50">
                  ScanGuard
                </span>
              </div>
            </div>

            {/* Desktop Breadcrumb */}
            <div className="hidden items-center gap-1.5 text-xs lg:flex">
              <span className="text-zinc-500">{currentViewMeta.groupLabel}</span>
              <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
              <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-100">
                <CurrentViewIcon className="h-3.5 w-3.5 text-amber-400" />
                {currentViewMeta.title}
              </span>
            </div>

            {/* Active Project Pill */}
            {activeAudit ? (
              <button
                type="button"
                onClick={() => setView("workbench")}
                title={`Active audit: ${activeAudit.project.projectName} (${activeAudit.project.platformLabel}) — Score ${activeAudit.healthScore}/100`}
                className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] py-1 pl-2.5 pr-2 text-xs transition hover:border-amber-500/35 hover:bg-white/[0.06] sm:inline-flex"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${scoreDotClass(
                    activeAudit.healthScore
                  )}`}
                />
                <span className="max-w-[140px] truncate font-medium text-zinc-200 xl:max-w-[200px]">
                  {activeAudit.project.projectName}
                </span>
                <span
                  className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${scoreBadgeClass(
                    activeAudit.healthScore
                  )}`}
                >
                  {activeAudit.healthScore}
                </span>
              </button>
            ) : null}
          </div>

          {/* Right: ⌘K Trigger + Cloud Sync + AI Status + Primary New Audit CTA */}
          <div className="flex items-center gap-2">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={openCommandPalette}
              className="group inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition hover:border-white/[0.16] hover:bg-white/[0.06] hover:text-zinc-200 sm:w-48 sm:justify-between xl:w-60"
              aria-label="Open command palette"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-amber-400" />
                <span className="hidden truncate sm:inline">
                  Jump or run sample...
                </span>
              </span>
              <kbd className="rounded-md border border-white/[0.1] bg-zinc-950/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-400 group-hover:text-zinc-200">
                ⌘K
              </kbd>
            </button>

            {/* Live Cloud Sync Badge */}
            {authUser ? (
              <button
                type="button"
                onClick={() => void loadAndMergeCloudAudits(true)}
                title={`Signed in as ${authUser.email || authUser.id} — click to sync now`}
                className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition hover:border-emerald-500/45 hover:bg-emerald-500/15 md:inline-flex"
              >
                {cloudSyncStatus === "syncing" ? (
                  <Loader2 className="h-3 w-3 animate-spin text-cyan-300" />
                ) : (
                  <Cloud className="h-3 w-3 text-emerald-400" />
                )}
                <span>
                  {cloudSyncStatus === "syncing"
                    ? "Syncing"
                    : cloudSyncStatus === "error"
                      ? "Retry Sync"
                      : "Synced"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                title={
                  supabaseConfigured
                    ? "Sign in to enable Supabase cloud sync"
                    : "Local storage mode — click to configure cloud sync"
                }
                className="hidden items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-cyan-500/40 hover:bg-white/[0.06] md:inline-flex"
              >
                {supabaseConfigured ? (
                  <Cloud className="h-3 w-3 text-cyan-400" />
                ) : (
                  <CloudOff className="h-3 w-3 text-zinc-500" />
                )}
                <span>{supabaseConfigured ? "Sign In" : "Local"}</span>
              </button>
            )}

            {/* Live AI Status Badge */}
            <button
              type="button"
              onClick={() => openSettings("ai")}
              title={
                aiConfig.enabled
                  ? `AI Provider: ${aiConfig.provider} (${aiConfig.model})`
                  : "Air-gapped static-only analysis (no external AI calls)"
              }
              className="hidden items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-amber-500/40 hover:bg-white/[0.06] md:inline-flex"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  !aiConfig.enabled
                    ? "bg-cyan-400"
                    : hasLiveAi
                      ? "bg-emerald-400 shadow-[0_0_7px_rgba(52,211,153,0.9)]"
                      : "bg-amber-400"
                }`}
              />
              <span>
                {!aiConfig.enabled
                  ? "Offline"
                  : hasLiveAi
                    ? "Live AI"
                    : "Preview AI"}
              </span>
            </button>

            {/* Primary New Audit CTA */}
            <button
              type="button"
              onClick={() => setView("new")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 shadow-[0_0_22px_-6px_rgba(245,158,11,0.75),inset_0_1px_0_rgba(255,255,255,0.4)] transition hover:from-amber-300 hover:to-amber-400"
            >
              {isRunningAudit ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              )}
              <span>{isRunningAudit ? "Auditing..." : "New Audit"}</span>
            </button>
          </div>
        </header>

        {/* Mobile Collapsible Navigation Drawer */}
        {mobileMenuOpen ? (
          <div className="no-print border-b border-white/[0.07] bg-[#0a0d14]/95 p-3 backdrop-blur-xl lg:hidden">
            <div className="space-y-3">
              {NAV_GROUPS.map((group) => {
                const items = navItems.filter((item) => item.group === group.id);
                return (
                  <div key={group.id}>
                    <div className="mb-1 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                      {group.label}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const active = view === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={item.disabled}
                            onClick={() => {
                              setView(item.id);
                              setMobileMenuOpen(false);
                            }}
                            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                              active
                                ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/35"
                                : item.disabled
                                  ? "cursor-not-allowed text-zinc-600"
                                  : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                            }`}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center gap-2 border-t border-white/[0.06] pt-2.5">
                {authUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAuthModalOpen(true);
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-semibold text-zinc-200"
                  >
                    <Cloud className="h-3.5 w-3.5 text-cyan-400" />
                    Sign In / Sync
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openSettings("ai");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-semibold text-zinc-200"
                >
                  <Settings className="h-3.5 w-3.5 text-amber-400" />
                  AI Settings
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* View Switcher */}
        <main className="flex-1 overflow-y-auto">
          {view === "new" ? (
            <NewAuditView
              aiConfig={aiConfig}
              serverConfiguredProviders={serverConfiguredProviders}
              isRunning={isRunningAudit}
              errorMessage={errorMessage}
              onRunAudit={(p) => void handleRunAudit(p)}
              onOpenSettings={() => openSettings("ai")}
            />
          ) : null}

          {view === "workbench" && activeAudit ? (
            <AuditWorkbench
              key={activeAudit.id}
              audit={activeAudit}
              aiConfig={aiConfig}
              isRefreshingAi={isRefreshingAi}
              isSignedIn={Boolean(authUser)}
              supabaseConfigured={supabaseConfigured}
              onUpdateFinding={handleUpdateFinding}
              onRerunAiReview={() => void handleRerunAiReview()}
              onOpenReport={() => setView("report")}
              onOpenSettings={() => openSettings("ai")}
              onOpenAuth={() => setAuthModalOpen(true)}
              onEnsureCloudSync={syncCreateAudit}
            />
          ) : null}

          {view === "report" && activeAudit ? (
            <ClientReportView
              audit={activeAudit}
              branding={branding}
              onBackToWorkbench={() => setView("workbench")}
              onEditBranding={() => openSettings("branding")}
            />
          ) : null}

          {view === "history" ? (
            <ClientHistoryView
              audits={audits}
              activeAuditId={activeAuditId}
              onSelectAudit={(audit, target) => {
                setActiveAuditId(audit.id);
                setView(target);
              }}
              onDeleteAudit={handleDeleteAudit}
              onNewAudit={() => setView("new")}
            />
          ) : null}

          {view === "business" ? (
            <BusinessToolkitView
              activeAudit={activeAudit}
              branding={branding}
              aiConfig={aiConfig}
              onOpenSettings={() => openSettings("ai")}
            />
          ) : null}

          {view === "api" ? (
            <ApiPlaygroundView
              aiConfig={aiConfig}
              isSignedIn={Boolean(authUser)}
              supabaseConfigured={supabaseConfigured}
              userEmail={authUser?.email ?? null}
              onOpenAuth={() => setAuthModalOpen(true)}
              onImportApiResult={(record) => {
                const next = [
                  record,
                  ...auditsRef.current.filter((a) => a.id !== record.id),
                ];
                persistAudits(next);
                setActiveAuditId(record.id);
                setView("workbench");
                pushToast({
                  variant: "success",
                  title: "Imported API audit",
                  description: `${record.project.projectName} • Score ${record.healthScore}/100`,
                });
                if (authUser) {
                  void syncCreateAudit(record);
                }
              }}
            />
          ) : null}
        </main>
      </div>

      {/* ⌘K Command Palette Modal */}
      {commandOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandOpen(false);
          }}
          onKeyDown={handleCommandKeyDown}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="glass-panel animate-scale-in relative flex max-h-[72vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/55 to-transparent"
            />

            {/* Search Input */}
            <div className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-3.5">
              <Search className="h-4 w-4 shrink-0 text-amber-400" />
              <input
                ref={commandInputRef}
                type="text"
                value={commandQuery}
                onChange={(e) => {
                  setCommandQuery(e.target.value);
                  setCommandActiveIndex(0);
                }}
                placeholder="Jump to a view, run any of the 6 PLC vendor samples, open settings..."
                className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
              {commandQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setCommandQuery("");
                    setCommandActiveIndex(0);
                    commandInputRef.current?.focus();
                  }}
                  className="rounded-md p-1 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <kbd className="rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                ESC
              </kbd>
            </div>

            {/* Command Results */}
            <div ref={commandListRef} className="flex-1 overflow-y-auto p-2">
              {groupedCommands.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Sparkles className="h-6 w-6 text-zinc-600" />
                  <p className="mt-2 text-xs font-medium text-zinc-300">
                    No matching commands for &ldquo;{commandQuery}&rdquo;
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Try searching Rockwell, Siemens, Schneider, PDF, Settings, or API
                  </p>
                </div>
              ) : (
                <div className="space-y-3 py-1">
                  {groupedCommands.map((section) => (
                    <div key={section.group}>
                      <div className="px-3 pb-1.5 pt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                        {section.group}
                      </div>
                      <div className="space-y-0.5">
                        {section.items.map(({ action, flatIndex }) => {
                          const Icon = action.icon;
                          const isSelected = flatIndex === commandActiveIndex;
                          return (
                            <button
                              key={action.id}
                              type="button"
                              data-cmd-index={flatIndex}
                              disabled={action.disabled}
                              onMouseEnter={() => setCommandActiveIndex(flatIndex)}
                              onClick={() => executeCommand(action)}
                              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                                action.disabled
                                  ? "cursor-not-allowed opacity-45"
                                  : isSelected
                                    ? "bg-amber-500/[0.12] text-zinc-50 ring-1 ring-inset ring-amber-500/35"
                                    : "text-zinc-300 hover:bg-white/[0.04]"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                                    isSelected && !action.disabled
                                      ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                                      : "border-white/[0.08] bg-white/[0.03] text-zinc-400"
                                  }`}
                                >
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold">
                                    {action.title}
                                  </div>
                                  <div className="truncate text-[11px] text-zinc-400">
                                    {action.subtitle}
                                  </div>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                {action.badge ? (
                                  <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-300">
                                    {action.badge}
                                  </span>
                                ) : null}
                                {isSelected && !action.disabled ? (
                                  <ArrowRight className="h-3.5 w-3.5 text-amber-400" />
                                ) : null}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer Hints */}
            <div className="flex items-center justify-between border-t border-white/[0.07] bg-zinc-950/60 px-4 py-2.5 text-[11px] text-zinc-500">
              <div className="flex items-center gap-3 font-mono">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-white/[0.1] bg-white/[0.04] px-1 py-0.5 text-[10px] text-zinc-300">
                    ↑↓
                  </kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="inline-flex items-center rounded border border-white/[0.1] bg-white/[0.04] px-1 py-0.5 text-[10px] text-zinc-300">
                    <CornerDownLeft className="h-2.5 w-2.5" />
                  </kbd>
                  Execute
                </span>
              </div>
              <span className="font-mono text-[10px] text-zinc-500">
                {SAMPLE_PLC_PROJECTS.length} vendor samples ready
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating Toast Notification Stack */}
      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="no-print pointer-events-none fixed bottom-5 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2.5"
        >
          {toasts.map((toast) => {
            const accent =
              toast.variant === "success"
                ? {
                    bar: "bg-emerald-400",
                    icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
                    ring: "border-emerald-500/25",
                  }
                : toast.variant === "error"
                  ? {
                      bar: "bg-red-400",
                      icon: <AlertCircle className="h-4 w-4 text-red-400" />,
                      ring: "border-red-500/30",
                    }
                  : toast.variant === "warning"
                    ? {
                        bar: "bg-amber-400",
                        icon: <AlertTriangle className="h-4 w-4 text-amber-400" />,
                        ring: "border-amber-500/30",
                      }
                    : {
                        bar: "bg-cyan-400",
                        icon: <Info className="h-4 w-4 text-cyan-400" />,
                        ring: "border-cyan-500/25",
                      };

            return (
              <div
                key={toast.id}
                role="status"
                className={`glass-panel animate-toast-in pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl border p-3.5 ${accent.ring}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-1 ${accent.bar}`}
                />
                <div className="mt-0.5 shrink-0 pl-1">{accent.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zinc-100">
                    {toast.title}
                  </div>
                  {toast.description ? (
                    <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                      {toast.description}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="shrink-0 rounded-lg p-1 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
                  aria-label="Dismiss notification"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Auth Modal */}
      {authModalOpen ? (
        <AuthModal
          open={authModalOpen}
          supabaseConfigured={supabaseConfigured}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={(user) => {
            setAuthUser(user);
            pushToast({
              variant: "success",
              title: "Signed in to Cloud Sync",
              description: user.email || "Syncing your PLC audit portfolio.",
            });
          }}
        />
      ) : null}

      {/* Settings Modal */}
      {settingsOpen ? (
        <SettingsModal
          open={settingsOpen}
          initialTab={settingsInitialTab}
          aiConfig={aiConfig}
          branding={branding}
          serverConfiguredProviders={serverConfiguredProviders}
          onSaveAiConfig={handleSaveAiConfig}
          onSaveBranding={handleSaveBranding}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  );
}
