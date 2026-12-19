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
  Cloud,
  CloudOff,
  CornerDownLeft,
  Cpu,
  FileCode,
  FileText,
  FolderClock,
  PanelLeft,
  Info,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Play,
  PlusCircle,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { RaMark } from "./RaMark";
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
type MenuId = "file" | "audit" | "tools" | "settings" | "help";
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
  { id: "WORKSPACE", label: "Workspace" },
  { id: "CLIENT DELIVERY", label: "Client Delivery" },
  { id: "DEVELOPER", label: "Developer" },
];

const STATUS_TOAST_LABELS: Record<FindingStatus, string> = {
  open: "reopened",
  confirmed: "confirmed",
  fixed: "marked as fixed",
  dismissed: "dismissed",
};

function scoreLedClass(score: number): string {
  if (score >= 85) return "bg-[#008000] border-[#004d00]";
  if (score >= 70) return "bg-[#315e85] border-[#194469]";
  if (score >= 50) return "bg-[#cc6600] border-[#804000]";
  return "bg-[#cc0000] border-[#660000]";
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

  // Studio UI state
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);

  // Command Dialog (Ctrl+K) state
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [commandActiveIndex, setCommandActiveIndex] = useState(0);

  // Notifications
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

  const mainRef = useRef<HTMLElement | null>(null);
  const menuBarRef = useRef<HTMLDivElement | null>(null);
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

  // Reset main pane scroll to top whenever switching views or active audit
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, left: 0 });
    if (window.matchMedia("(max-width: 1023px)").matches) window.scrollTo(0, 0);
  }, [view, activeAuditId]);

  // Close studio menu dropdowns on click-outside or Escape
  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKey);
    };
  }, [openMenu]);

  // Close About dialog on Escape
  useEffect(() => {
    if (!aboutOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAboutOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [aboutOpen]);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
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
  }, []);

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
    setOpenMenu(null);
    setMobileMenuOpen(false);
    setCommandQuery("");
    setCommandActiveIndex(0);
    setCommandOpen(true);
  }, []);

  // Global Cmd/Ctrl+K shortcut for Studio "Run..." Command Dialog
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpenMenu(null);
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
        title: "System properties saved",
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
    setOpenMenu(null);
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  }, []);

  const triggerPrintReport = useCallback(() => {
    if (!activeAudit) return;
    setOpenMenu(null);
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
        shortLabel: "Client PDF",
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

  // Command Dialog actions list
  const commandActions: CommandAction[] = useMemo(() => {
    const actions: CommandAction[] = [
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

  useEffect(() => {
    setCommandActiveIndex((prev) => {
      if (flatVisibleCommands.length === 0) return 0;
      const clamped = Math.min(prev, flatVisibleCommands.length - 1);
      if (!flatVisibleCommands[clamped]?.disabled) return clamped;
      const firstEnabled = flatVisibleCommands.findIndex((c) => !c.disabled);
      return firstEnabled >= 0 ? firstEnabled : 0;
    });
  }, [flatVisibleCommands]);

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
  const aiStatusLabel = !aiConfig.enabled
    ? "Offline"
    : hasLiveAi
      ? "Live API"
      : "Preview";
  const supabaseStatusLabel = authUser
    ? cloudSyncStatus === "syncing"
      ? "Syncing..."
      : cloudSyncStatus === "error"
        ? "Sync Retry"
        : "Cloud Synced"
    : "Local Mode";

  const liveStatusText = isRunningAudit
    ? "Analyzing PLC logic export..."
    : isRefreshingAi
      ? "Running AI semantic deep-review..."
      : activeAudit
        ? `Ready — ${currentViewMeta.title} [${activeAudit.project.projectName}]`
        : `Ready — ${currentViewMeta.title}`;

  const runMenuAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  return (
    <div className="sg-desktop min-h-screen lg:h-dvh lg:overflow-hidden print:h-auto print:overflow-visible">
      <div className="sg-shell flex min-h-screen w-full flex-col lg:h-full lg:min-h-0 print:block print:h-auto print:min-h-0">
        <header className="no-print sg-mast">
          <RaMark />
          <span className="sg-name">ScanGuard PLC</span>
          <div className="sg-menu" ref={menuBarRef}>
            <div className="flex items-center" role="menubar">
              {/* FILE MENU */}
              <div className="relative">
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={openMenu === "file"}
                  onClick={() => setOpenMenu((m) => (m === "file" ? null : "file"))}
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu("file");
                  }}
                  className={`px-2 py-0.5 text-[13px] ${
                    openMenu === "file"
                      ? "bg-carbon text-white"
                      : "text-ink hover:bg-carbon hover:text-white"
                  }`}
                >
                  File
                </button>
                {openMenu === "file" ? (
                  <div className="sg-window absolute left-0 top-full z-50 mt-0.5 min-w-[205px] p-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setView("new"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>New PLC Audit...</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activeAudit}
                      onClick={() => runMenuAction(triggerPrintReport)}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent"
                    >
                      <span>Print / Save Client PDF...</span>
                      <span className="font-mono text-[12px]">Ctrl+P</span>
                    </button>
                    <div className="sg-divider my-1" />
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setView("history"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>Open Client Portfolio</span>
                      <span className="font-mono text-[12px]">{audits.length}</span>
                    </button>
                  </div>
                ) : null}
              </div>

              {/* AUDIT MENU */}
              <div className="relative">
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={openMenu === "audit"}
                  onClick={() => setOpenMenu((m) => (m === "audit" ? null : "audit"))}
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu("audit");
                  }}
                  className={`px-2 py-0.5 text-[13px] ${
                    openMenu === "audit"
                      ? "bg-carbon text-white"
                      : "text-ink hover:bg-carbon hover:text-white"
                  }`}
                >
                  Audit
                </button>
                {openMenu === "audit" ? (
                  <div className="sg-window absolute left-0 top-full z-50 mt-0.5 min-w-[225px] p-1 text-[13px]">
                    <button
                      type="button"
                      disabled={!activeAudit}
                      onClick={() => runMenuAction(() => setView("workbench"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent"
                    >
                      <span>Audit Workbench</span>
                      {activeAudit ? (
                        <span className="font-mono text-[12px]">
                          {activeAudit.healthScore}/100
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      disabled={!activeAudit}
                      onClick={() => runMenuAction(() => setView("report"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent"
                    >
                      <span>Client PDF Report</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setView("history"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>Client Portfolio ({audits.length})</span>
                    </button>
                    <div className="sg-divider my-1" />
                    <div className="px-2.5 py-0.5 font-mono text-[12px] font-bold uppercase text-muted">
                      Quick-Run Vendor Sample
                    </div>
                    {SAMPLE_PLC_PROJECTS.slice(0, 3).map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        disabled={isRunningAudit}
                        onClick={() => runMenuAction(() => handleRunSampleQuick(sample))}
                        className="flex w-full items-center justify-between gap-2 px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white disabled:text-muted"
                      >
                        <span className="truncate">
                          {PLATFORM_CATALOG[sample.platform].label}
                        </span>
                        <span className="font-mono text-[11px] uppercase">RUN</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* TOOLS MENU */}
              <div className="relative">
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={openMenu === "tools"}
                  onClick={() => setOpenMenu((m) => (m === "tools" ? null : "tools"))}
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu("tools");
                  }}
                  className={`px-2 py-0.5 text-[13px] ${
                    openMenu === "tools"
                      ? "bg-carbon text-white"
                      : "text-ink hover:bg-carbon hover:text-white"
                  }`}
                >
                  Tools
                </button>
                {openMenu === "tools" ? (
                  <div className="sg-window absolute left-0 top-full z-50 mt-0.5 min-w-[220px] p-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setView("business"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>Business &amp; Scoping Kit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setView("api"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>API Hub &amp; Playground</span>
                    </button>
                    <div className="sg-divider my-1" />
                    <button
                      type="button"
                      onClick={() => runMenuAction(openCommandPalette)}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>Run Command...</span>
                      <span className="font-mono text-[12px]">Ctrl+K</span>
                    </button>
                  </div>
                ) : null}
              </div>

              {/* SETTINGS MENU */}
              <div className="relative">
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={openMenu === "settings"}
                  onClick={() =>
                    setOpenMenu((m) => (m === "settings" ? null : "settings"))
                  }
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu("settings");
                  }}
                  className={`px-2 py-0.5 text-[13px] ${
                    openMenu === "settings"
                      ? "bg-carbon text-white"
                      : "text-ink hover:bg-carbon hover:text-white"
                  }`}
                >
                  Settings
                </button>
                {openMenu === "settings" ? (
                  <div className="sg-window absolute left-0 top-full z-50 mt-0.5 min-w-[225px] p-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => openSettings("ai"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>AI API Provider...</span>
                      <span className="font-mono text-[12px]">{aiStatusLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => openSettings("branding"))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>Audit Firm Branding...</span>
                    </button>
                    <div className="sg-divider my-1" />
                    {authUser ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            runMenuAction(() => void loadAndMergeCloudAudits(true))
                          }
                          className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                        >
                          <span>Sync Cloud Portfolio Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => runMenuAction(() => void handleSignOut())}
                          className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                        >
                          <span>Sign Out ({authUser.email || "Account"})</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => runMenuAction(() => setAuthModalOpen(true))}
                        className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                      >
                        <span>Sign In / Cloud Sync...</span>
                      </button>
                    )}
                  </div>
                ) : null}
              </div>

              {/* HELP MENU */}
              <div className="relative">
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={openMenu === "help"}
                  onClick={() => setOpenMenu((m) => (m === "help" ? null : "help"))}
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu("help");
                  }}
                  className={`px-2 py-0.5 text-[13px] ${
                    openMenu === "help"
                      ? "bg-carbon text-white"
                      : "text-ink hover:bg-carbon hover:text-white"
                  }`}
                >
                  Help
                </button>
                {openMenu === "help" ? (
                  <div className="sg-window absolute left-0 top-full z-50 mt-0.5 min-w-[205px] p-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => runMenuAction(() => setAboutOpen(true))}
                      className="flex w-full items-center justify-between px-2.5 py-1 text-left text-ink hover:bg-carbon hover:text-white"
                    >
                      <span>About ScanGuard PLC...</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          <div className="sg-utilities">
            <button
              type="button"
              className="flex"
              onClick={openCommandPalette}
              aria-label="Open command palette"
              title="Run a command or launch a sample (Ctrl+K)"
            >
              <Search size={17} />
              <span className="hidden xl:inline">Search</span>
              <kbd className="hidden lg:inline">Ctrl+K</kbd>
            </button>
            <button type="button" className="flex" onClick={() => openSettings("ai")} title="AI Settings" aria-label="AI Settings">
              <Settings size={17} />
              <span className="hidden xl:inline">AI Settings</span>
            </button>
            <button
              type="button"
              className="hidden lg:flex"
              onClick={() => setSidebarHidden((m) => !m)}
              aria-label="Toggle project sidebar"
              aria-expanded={!sidebarHidden}
              title="Toggle project sidebar"
            >
              <PanelLeft size={17} />
            </button>
            <button
              type="button"
              className="flex lg:hidden"
              onClick={() => setMobileMenuOpen((m) => !m)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>

        {/* Mobile project navigation */}
        {mobileMenuOpen ? (
          <div className="no-print border-b-2 border-line bg-paper p-2 lg:hidden">
            <div className="sg-sheet space-y-2 p-2">
              {NAV_GROUPS.map((group) => {
                const items = navItems.filter((item) => item.group === group.id);
                return (
                  <div key={group.id}>
                    <div className="mb-1 font-mono text-[12px] font-bold uppercase text-muted">
                      {group.label}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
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
                            className={`flex items-center gap-1.5 px-2 py-1 text-left text-[13px] ${
                              active
                                ? "bg-carbon font-bold text-white"
                                : item.disabled
                                  ? "cursor-not-allowed text-muted"
                                  : "text-ink hover:bg-surface"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{item.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div className="sg-divider my-1" />

              <div className="flex items-center gap-1.5">
                {authUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="sg-btn inline-flex flex-1 items-center justify-center gap-1 px-2 py-1 text-[13px]"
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
                    className="sg-btn inline-flex flex-1 items-center justify-center gap-1 px-2 py-1 text-[13px]"
                  >
                    <Cloud className="h-3.5 w-3.5 text-ink" />
                    Sign In / Sync
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openSettings("ai");
                  }}
                  className="sg-btn inline-flex flex-1 items-center justify-center gap-1 px-2 py-1 text-[13px]"
                >
                  <Settings className="h-3.5 w-3.5" />
                  AI Settings
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 print:block">
          <aside className={`no-print sg-sidebar hidden w-60 shrink-0 flex-col gap-3 ${sidebarHidden ? "" : "lg:flex"}`}>
            <nav aria-label="Project Explorer Navigation" className="min-h-0 flex-1 overflow-y-auto">
              <div>
                {NAV_GROUPS.map((group) => {
                  const items = navItems.filter((item) => item.group === group.id);
                  return (
                    <div key={group.id} className="sg-nav-section">
                      <div className="sg-label">{group.label}</div>
                      <div>
                        {items.map((item) => {
                          const Icon = item.icon;
                          const active = view === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              disabled={item.disabled}
                              onClick={() => setView(item.id)}
                              aria-current={active ? "page" : undefined}
                            >
                              <Icon size={16} />
                              <span>{item.label}</span>
                              {item.badge ? <small>{item.badge}</small> : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                <div className="border-t border-line pt-4">
                  <div className="sg-label">Recent audits ({audits.length})</div>
                  <div>
                    {audits.length === 0 ? (
                      <div className="px-1.5 py-1 text-[12px] italic text-[#666666]">
                        (No saved audits yet)
                      </div>
                    ) : (
                      audits.slice(0, 6).map((record) => {
                        const isSelected =
                          activeAuditId === record.id &&
                          (view === "workbench" || view === "report");
                        return (
                          <button
                            key={record.id}
                            type="button"
                            onClick={() => {
                              setActiveAuditId(record.id);
                              setView("workbench");
                            }}
                            title={`${record.project.projectName} — ${record.clientName} (${record.healthScore}/100)`}
                            className={`flex w-full items-center justify-between gap-1 px-1.5 py-1 text-left ${
                              isSelected
                                ? "bg-carbon font-bold text-white"
                                : "text-ink hover:bg-surface"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <FileCode
                                className={`h-3 w-3 shrink-0 ${
                                  isSelected ? "text-[#ff8955]" : "text-muted"
                                }`}
                              />
                              <span
                                className={`h-2 w-2 shrink-0 border ${scoreLedClass(
                                  record.healthScore
                                )}`}
                              />
                              <span className="truncate">
                                {record.project.projectName}
                              </span>
                            </span>
                            <span
                              className={`shrink-0 font-mono text-[12px] font-bold tabular-nums ${
                                isSelected ? "text-[#ff8955]" : "text-muted"
                              }`}
                            >
                              {record.healthScore}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </nav>

            {/* Bottom Recessed Cloud Sync & AI Mode Cards */}
            <div className="space-y-1.5">
              {/* Cloud Sync Card */}
              {authUser ? (
                <div className="sg-inset p-2 text-[13px]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                      {cloudSyncStatus === "syncing" ? (
                        <Loader2 className="h-3 w-3 animate-spin text-ink" />
                      ) : (
                        <span
                          className={`h-2 w-2 border ${
                            cloudSyncStatus === "error"
                              ? "border-[#804000] bg-[#cc6600]"
                              : "border-[#004d00] bg-[#00a000]"
                          }`}
                        />
                      )}
                      {cloudSyncStatus === "syncing"
                        ? "Syncing..."
                        : cloudSyncStatus === "error"
                          ? "Retry Sync"
                          : "Supabase Synced"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="sg-btn inline-flex items-center gap-1 px-1.5 py-0.5 text-[12px]"
                    >
                      <LogOut className="h-2.5 w-2.5" />
                      Out
                    </button>
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-[12px] text-muted"
                    title={authUser.email || authUser.id}
                  >
                    {authUser.email || "Authenticated Auditor"}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="sg-inset flex w-full flex-col p-2 text-left hover:bg-surface"
                >
                  <div className="flex items-center justify-between text-[13px] font-bold text-ink">
                    <span className="flex items-center gap-1.5">
                      {supabaseConfigured ? (
                        <Cloud className="h-3.5 w-3.5 text-ink" />
                      ) : (
                        <CloudOff className="h-3.5 w-3.5 text-muted" />
                      )}
                      Sign In / Cloud Sync
                    </span>
                    <LogIn className="h-3 w-3 text-muted" />
                  </div>
                  <span className="mt-0.5 truncate font-mono text-[12px] text-muted">
                    {supabaseConfigured
                      ? "Sync audits, portals & keys"
                      : "Local Mode • Setup Cloud"}
                  </span>
                </button>
              )}

              {/* AI Engine Mode Card */}
              <button
                type="button"
                onClick={() => openSettings("ai")}
                className="sg-inset flex w-full flex-col p-2 text-left hover:bg-surface"
              >
                <div className="flex items-center justify-between text-[13px] font-bold text-ink">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 border ${
                        !aiConfig.enabled
                          ? "border-[#004d4d] bg-[#008080]"
                          : hasLiveAi
                            ? "border-[#004d00] bg-[#00a000]"
                            : "border-[#805500] bg-[#cc8800]"
                      }`}
                    />
                    {!aiConfig.enabled
                      ? "Static Offline Mode"
                      : hasLiveAi
                        ? "Live AI API Ready"
                        : "AI Preview Mode"}
                  </span>
                  <Settings className="h-3 w-3 text-muted" />
                </div>
                <span className="mt-0.5 truncate font-mono text-[12px] text-muted">
                  {aiConfig.enabled ? aiConfig.model : "Zero external calls"}
                </span>
              </button>
            </div>
          </aside>

          {/* Main Active View Pane */}
          <main
            ref={mainRef}
            className="sg-main min-w-0 flex-1 overflow-y-auto print:overflow-visible print:bg-white"
          >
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

        {/* 5. Studio Bottom Status Bar */}
        <footer className="no-print sg-status flex flex-wrap items-center gap-1 border-t border-line px-3 py-1 text-xs">
          <div className="sg-status-cell flex min-w-[160px] flex-1 items-center gap-1.5 truncate px-2 py-0.5">
            {isRunningAudit || isRefreshingAi ? (
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-ink" />
            ) : (
              <span className="h-2 w-2 shrink-0 border border-[#004d00] bg-[#00a000]" />
            )}
            <span className="truncate">{liveStatusText}</span>
          </div>

          <button
            type="button"
            onClick={() => openSettings("ai")}
            className="sg-status-cell inline-flex items-center gap-1.5 px-2 py-0.5 hover:bg-surface"
            title="Click to configure AI provider"
          >
            <span
              className={`h-2 w-2 shrink-0 border ${
                !aiConfig.enabled
                  ? "border-[#004d4d] bg-[#008080]"
                  : hasLiveAi
                    ? "border-[#004d00] bg-[#00a000]"
                    : "border-[#805500] bg-[#cc8800]"
              }`}
            />
            <span>AI: {aiStatusLabel}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              authUser ? void loadAndMergeCloudAudits(true) : setAuthModalOpen(true)
            }
            className="sg-status-cell inline-flex items-center gap-1.5 px-2 py-0.5 hover:bg-surface"
            title={
              authUser
                ? "Click to sync cloud portfolio now"
                : "Click to sign in to Supabase Cloud Sync"
            }
          >
            {authUser ? (
              <Cloud className="h-3 w-3 text-ink" />
            ) : (
              <CloudOff className="h-3 w-3 text-muted" />
            )}
            <span>{supabaseStatusLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => setView("history")}
            className="sg-status-cell inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[12px] hover:bg-surface"
            title="Open Client Portfolio"
          >
            Audits: {audits.length}
          </button>

        </footer>
      </div>

      {/* Studio "Run..." Command Dialog (Cmd/Ctrl+K) */}
      {commandOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-[10vh]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandOpen(false);
          }}
          onKeyDown={handleCommandKeyDown}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Run command dialog"
            className="sg-window flex max-h-[76vh] w-full max-w-xl flex-col"
          >
            {/* Dialog Title Bar */}
            <div className="sg-title flex items-center justify-between px-2 py-1 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-white">
                <Search className="h-3.5 w-3.5 text-[#ff8955]" />
                Run Command — ScanGuard PLC
              </span>
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="sg-btn flex h-[18px] w-[18px] items-center justify-center p-0 text-ink"
                aria-label="Close run dialog"
              >
                <X className="h-3 w-3 stroke-[2.75]" />
              </button>
            </div>

            {/* Dialog Body */}
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 bg-paper p-3">
              <div className="flex items-start gap-2.5 text-[13px] text-ink">
                <span className="sg-panel flex h-8 w-8 shrink-0 items-center justify-center bg-surface">
                  <Terminal className="h-4 w-4 text-ink" />
                </span>
                <p className="leading-snug">
                  Type the name of a view, any of the {SAMPLE_PLC_PROJECTS.length} PLC vendor samples, a recent audit, or a studio command, and ScanGuard PLC will open it immediately.
                </p>
              </div>

              {/* Search Input Row */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="win98-run-input"
                  className="shrink-0 text-[13px] font-bold text-ink"
                >
                  Open:
                </label>
                <div className="relative flex-1">
                  <input
                    id="win98-run-input"
                    ref={commandInputRef}
                    type="text"
                    value={commandQuery}
                    onChange={(e) => {
                      setCommandQuery(e.target.value);
                      setCommandActiveIndex(0);
                    }}
                    placeholder="Rockwell, Siemens, Schneider, Workbench, PDF, Settings, API..."
                    className="sg-input w-full pr-7 text-xs"
                  />
                  {commandQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCommandQuery("");
                        setCommandActiveIndex(0);
                        commandInputRef.current?.focus();
                      }}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-muted hover:text-ink"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Sunken White Command Listbox */}
              <div
                ref={commandListRef}
                className="sg-sheet min-h-[200px] flex-1 overflow-y-auto p-1"
              >
                {groupedCommands.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <AlertCircle className="h-5 w-5 text-muted" />
                    <p className="mt-2 text-xs font-bold text-ink">
                      No matching commands for &ldquo;{commandQuery}&rdquo;
                    </p>
                    <p className="mt-1 text-[13px] text-muted">
                      Try searching Rockwell, Siemens, Schneider, PDF, Settings, or API
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {groupedCommands.map((section) => (
                      <div key={section.group}>
                        <div className="border-y border-[#c0c0c0] bg-surface px-2 py-0.5 font-mono text-[12px] font-bold uppercase text-muted">
                          {section.group}
                        </div>
                        <div>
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
                                className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left ${
                                  action.disabled
                                    ? "cursor-not-allowed text-muted"
                                    : isSelected
                                      ? "bg-carbon text-white"
                                      : "text-ink hover:bg-surface"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <Icon
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      action.disabled
                                        ? "text-muted"
                                        : isSelected
                                          ? "text-[#ff8955]"
                                          : "text-ink"
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-bold leading-tight">
                                      {action.title}
                                    </div>
                                    <div
                                      className={`truncate text-[12px] ${
                                        isSelected && !action.disabled
                                          ? "text-[#dbeafe]"
                                          : "text-muted"
                                      }`}
                                    >
                                      {action.subtitle}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {action.badge ? (
                                    <span
                                      className={`border px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                                        isSelected && !action.disabled
                                          ? "border-[#ffffff]/60 bg-carbon text-[#ff8955]"
                                          : "border-line bg-surface text-ink"
                                      }`}
                                    >
                                      {action.badge}
                                    </span>
                                  ) : null}
                                  {isSelected && !action.disabled ? (
                                    <ArrowRight className="h-3.5 w-3.5 text-[#ff8955]" />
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

              {/* Footer Hints & OK / Cancel Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2.5 font-mono text-[12px] text-muted">
                  <span className="inline-flex items-center gap-1">
                    <kbd className="border border-line bg-white px-1">↑↓</kbd>
                    Select
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <kbd className="inline-flex items-center border border-line bg-white px-1 py-0.5">
                      <CornerDownLeft className="h-2.5 w-2.5" />
                    </kbd>
                    Run
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <kbd className="border border-line bg-white px-1">ESC</kbd>
                    Close
                  </span>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      !flatVisibleCommands[commandActiveIndex] ||
                      flatVisibleCommands[commandActiveIndex]?.disabled
                    }
                    onClick={() => {
                      const current = flatVisibleCommands[commandActiveIndex];
                      if (current) executeCommand(current);
                    }}
                    className="sg-btn-primary min-w-[74px] px-3 py-1 text-xs"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommandOpen(false)}
                    className="sg-btn min-w-[74px] px-3 py-1 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Studio "About ScanGuard PLC" Dialog */}
      {aboutOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAboutOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="about-scanguard-title"
            className="sg-window w-full max-w-md"
          >
            <div className="sg-title flex items-center justify-between px-2 py-1 text-xs">
              <span id="about-scanguard-title" className="font-bold text-white">
                About ScanGuard PLC
              </span>
              <button
                type="button"
                onClick={() => setAboutOpen(false)}
                className="sg-btn flex h-[18px] w-[18px] items-center justify-center p-0 text-ink"
                aria-label="Close about dialog"
              >
                <X className="h-3 w-3 stroke-[2.75]" />
              </button>
            </div>
            <div className="space-y-3 bg-paper p-4 text-xs text-ink">
              <div className="sg-sheet flex items-center gap-3 p-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-ink bg-carbon text-[#ff8955]">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-sm font-bold text-ink">
                    ScanGuard PLC Studio
                  </div>
                  <div className="font-mono text-[12px] text-muted">
                    Industrial controls audit studio
                  </div>
                </div>
              </div>
              <p className="leading-relaxed">
                Deterministic IEC 61131-3 static analyzer and AI semantic code reviewer engineered for industrial system integrators and commissioning engineers.
              </p>
              <div className="sg-inset p-2 font-mono text-[12px] text-ink">
                Supported Ecosystems: Rockwell Studio 5000, Siemens TIA Portal, Beckhoff TwinCAT 3, CODESYS, Schneider EcoStruxure, Omron Sysmac, Mitsubishi GX Works3.
              </div>
              <div className="sg-divider" />
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-muted">
                  Firm {branding.companyName}
                </span>
                <button
                  type="button"
                  onClick={() => setAboutOpen(false)}
                  className="sg-btn-primary min-w-[78px] px-4 py-1 text-xs"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Notifications */}
      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="no-print pointer-events-none fixed bottom-9 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
        >
          {toasts.map((toast) => {
            const icon =
              toast.variant === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-[#008000]" />
              ) : toast.variant === "error" ? (
                <AlertCircle className="h-4 w-4 text-[#cc0000]" />
              ) : toast.variant === "warning" ? (
                <AlertTriangle className="h-4 w-4 text-[#cc6600]" />
              ) : (
                <Info className="h-4 w-4 text-ink" />
              );

            return (
              <div
                key={toast.id}
                role="status"
                className="sg-notice animate-toast-in pointer-events-auto flex items-start gap-2.5 p-2.5 text-ink"
              >
                <div className="mt-0.5 shrink-0">{icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold leading-snug text-ink">
                    {toast.title}
                  </div>
                  {toast.description ? (
                    <div className="mt-0.5 truncate text-[13px] text-muted">
                      {toast.description}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="sg-btn flex h-4 w-4 shrink-0 items-center justify-center p-0 text-ink"
                  aria-label="Dismiss notification"
                >
                  <X className="h-2.5 w-2.5 stroke-[2.75]" />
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
