import {
  CheckCircle2,
  ExternalLink,
  FolderPlus,
  Globe,
  Link2,
  Loader2,
  Play,
  Rocket,
  Search,
  Sparkles,
  Terminal,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  api,
  pickText,
  type AppStateSnapshot,
  type HfRepoInspection,
  type PluginManifest,
  type PluginRun,
} from "../api";
import { ClientSnippets } from "../components/ClientSnippets";
import { QuantMatrix } from "../components/QuantMatrix";
import type { Accelerator } from "../types.ts";

interface Props {
  state: AppStateSnapshot;
  localMcpUrl: string;
  onNavigatePlayground: (runId: string) => void;
  onNavigateAccounts: () => void;
  onError: (msg: string) => void;
}

export function DeployPage({
  state,
  localMcpUrl,
  onNavigatePlayground,
  onNavigateAccounts,
  onError,
}: Props) {
  const lang = state.settings.language;
  const [selectedPluginId, setSelectedPluginId] = useState<string>("llama-cpp");
  const plugin: PluginManifest | undefined =
    state.plugins.find((p) => p.id === selectedPluginId) || state.plugins[0];

  const [inputs, setInputs] = useState<Record<string, string | number | boolean>>({});
  const [sessionMode, setSessionMode] = useState<"new" | "existing">("new");
  const [existingSession, setExistingSession] = useState<string>("");
  const [accelerator, setAccelerator] = useState<Accelerator>("A100");
  const [minVramMib, setMinVramMib] = useState<number>(0);
  const [highMem, setHighMem] = useState<boolean>(false);
  const [autoStopMinutes, setAutoStopMinutes] = useState<number>(
    state.settings.defaultAutoStopMinutes,
  );
  const [idleStopMinutes, setIdleStopMinutes] = useState<number>(
    state.settings.defaultIdleStopMinutes,
  );
  const [autoForwardLocal, setAutoForwardLocal] = useState<boolean>(true);
  const [openPublicTunnel, setOpenPublicTunnel] = useState<boolean>(false);

  const [hfInspection, setHfInspection] = useState<HfRepoInspection | null>(null);
  const [hfLoading, setHfLoading] = useState(false);
  const [hfError, setHfError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<
    Array<{ id: string; downloads: number; likes: number }>
  >([]);

  const [submitting, setSubmitting] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(
    state.runs[state.runs.length - 1]?.runId ?? null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [importPath, setImportPath] = useState("");
  const [snippetRun, setSnippetRun] = useState<PluginRun | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  // Sync defaults when switching plugins
  useEffect(() => {
    if (!plugin) return;
    const next: Record<string, string | number | boolean> = {};
    for (const def of plugin.inputs) {
      if (def.default !== undefined) {
        next[def.id] = def.default;
      }
    }
    setInputs(next);
    setAccelerator(plugin.provision.accelerator);
    setMinVramMib(plugin.provision.min_vram_mib);
    setHighMem(plugin.provision.high_mem);
  }, [plugin?.id]);

  // Inspect HF repo whenever llama-cpp repo / quant / ctx / kv / mmproj changes
  const hfRepoVal =
    plugin?.id === "llama-cpp" ? String(inputs.repo || "") : "";
  useEffect(() => {
    if (plugin?.id !== "llama-cpp" || !hfRepoVal.includes("/")) {
      setHfInspection(null);
      return;
    }
    const timer = setTimeout(async () => {
      setHfLoading(true);
      setHfError(null);
      try {
        const res = await api.inspectHf({
          repo: hfRepoVal.trim(),
          quant: String(inputs.quant || "auto"),
          ctx: Number(inputs.ctx || 0),
          kv: String(inputs.kv || "auto"),
          mmproj: String(inputs.mmproj || "auto"),
        });
        setHfInspection(res);
      } catch (err) {
        setHfError(err instanceof Error ? err.message : String(err));
        setHfInspection(null);
      } finally {
        setHfLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [
    plugin?.id,
    hfRepoVal,
    inputs.quant,
    inputs.ctx,
    inputs.kv,
    inputs.mmproj,
  ]);

  const activeRun =
    state.runs.find((r) => r.runId === activeRunId) ||
    state.runs[state.runs.length - 1] ||
    null;

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeRun?.logs.length]);

  const activeAcc = state.accounts.find((a) => a.id === state.activeAccountId);
  const managedSessions = state.sessions.filter((s) => !s.isOrphan);
  const initializedSessionMode = useRef(false);

  // If there's already an active managed session with no running/ready service (e.g. after a failed attempt), default to reusing it
  useEffect(() => {
    if (initializedSessionMode.current || managedSessions.length === 0) return;
    initializedSessionMode.current = true;
    const idleSession = managedSessions.find(
      (s) =>
        !state.runs.some(
          (r) =>
            r.sessionName === s.name &&
            (r.state === "ready" || r.state === "running"),
        ),
    );
    if (idleSession) {
      setSessionMode("existing");
      setExistingSession(idleSession.name);
    }
  }, [managedSessions.length]);

  const isAccelEligible = (acc: Accelerator): boolean | null => {
    if (!activeAcc || activeAcc.eligibleSpecs.length === 0) return null;
    const match = activeAcc.eligibleSpecs.find((s) => s.accelerator === acc);
    return match ? match.eligible : null;
  };

  const handleSearchHf = async (query: string) => {
    try {
      const res = await api.searchHf(query);
      setSearchResults(res.models);
    } catch {
      setSearchResults([]);
    }
  };

  const handleStart = async () => {
    if (!plugin) return;
    setSubmitting(true);
    try {
      const run = await api.startRun({
        pluginId: plugin.id,
        sessionName:
          sessionMode === "existing" && existingSession
            ? existingSession
            : undefined,
        provision:
          sessionMode === "new"
            ? {
                accelerator,
                minVramMib,
                highMem,
                autoStopMinutes,
                idleStopMinutes,
                maxAttempts: 4,
              }
            : undefined,
        inputs,
        autoForwardLocal,
        openPublicTunnel,
      });
      setActiveRunId(run.runId);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportPlugin = async () => {
    if (!importPath.trim()) return;
    try {
      const manifest = await api.importPlugin(importPath.trim());
      setSelectedPluginId(manifest.id);
      setImportOpen(false);
      setImportPath("");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const selectedRunManifest = state.plugins.find(
    (p) => p.id === activeRun?.pluginId,
  );

  return (
    <div className="space-y-6">
      {/* Plugin Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {state.plugins.map((p) => (
            <button
              key={p.id}
              onClick={() => setSelectedPluginId(p.id)}
              className={`rounded-xl border px-3.5 py-2 text-left transition ${
                plugin?.id === p.id
                  ? "border-amber-500/70 bg-amber-500/15 text-amber-200"
                  : "border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700"
              }`}
            >
              <div className="text-xs font-semibold">{pickText(p.name, lang)}</div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-400">
                {p.id} · v{p.version}
              </div>
            </button>
          ))}
        </div>

        <button
          onClick={() => setImportOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
        >
          <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
          导入本地插件目录
        </button>
      </div>

      {importOpen && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
          <input
            value={importPath}
            onChange={(e) => setImportPath(e.target.value)}
            placeholder="/path/to/my-plugin (需包含 plugin.toml + worker.py)"
            className="min-w-64 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
          />
          <button
            onClick={() => void handleImportPlugin()}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            校验并安装
          </button>
        </div>
      )}

      {/* Main Grid: Form + Live Run View */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Manifest Form + Provision Target */}
        {plugin && (
          <div className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 xl:col-span-7">
            <div>
              <h2 className="text-base font-bold text-zinc-100">
                {pickText(plugin.name, lang)}
              </h2>
              {plugin.description && (
                <p className="mt-1 text-xs text-zinc-400">
                  {pickText(plugin.description, lang)}
                </p>
              )}
            </div>

            {/* Dynamic Inputs */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {plugin.inputs.map((def) => {
                const val = inputs[def.id] ?? "";
                const isWide =
                  def.type === "hf-model" ||
                  def.id === "model" ||
                  def.id === "checkpoint_url" ||
                  def.id === "extra_args";
                return (
                  <div
                    key={def.id}
                    className={isWide ? "sm:col-span-2" : undefined}
                  >
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-300">
                      <span>
                        {pickText(def.label, lang)}
                        {def.required && (
                          <span className="ml-1 text-rose-400">*</span>
                        )}
                      </span>
                      {def.type === "hf-model" && (
                        <button
                          type="button"
                          onClick={() => void handleSearchHf(String(val || "Qwen3"))}
                          className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:underline"
                        >
                          <Search className="h-3 w-3" /> 搜索 HF GGUF
                        </button>
                      )}
                    </label>

                    {def.type === "select" ? (
                      <select
                        value={String(val)}
                        onChange={(e) =>
                          setInputs((prev) => ({
                            ...prev,
                            [def.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                      >
                        {(def.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : def.type === "bool" ? (
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200">
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) =>
                            setInputs((prev) => ({
                              ...prev,
                              [def.id]: e.target.checked,
                            }))
                          }
                          className="accent-amber-500"
                        />
                        启用
                      </label>
                    ) : (
                      <input
                        type={
                          def.type === "number"
                            ? "number"
                            : def.type === "secret"
                              ? "password"
                              : "text"
                        }
                        min={def.min}
                        max={def.max}
                        value={String(val)}
                        onChange={(e) =>
                          setInputs((prev) => ({
                            ...prev,
                            [def.id]:
                              def.type === "number"
                                ? Number(e.target.value)
                                : e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                      />
                    )}

                    {def.help && (
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {pickText(def.help, lang)}
                      </p>
                    )}

                    {def.type === "hf-model" && searchResults.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {searchResults.slice(0, 6).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setInputs((prev) => ({ ...prev, [def.id]: m.id }));
                              setSearchResults([]);
                            }}
                            className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-200 hover:border-amber-500"
                          >
                            {m.id}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {plugin.id === "llama-cpp" && (
              <QuantMatrix
                inspection={hfInspection}
                loading={hfLoading}
                error={hfError}
                hasHfToken={state.hasHfToken}
                onSelectQuant={(q) =>
                  setInputs((prev) => ({ ...prev, quant: q }))
                }
                onSwitchRepo={(repo) =>
                  setInputs((prev) => ({ ...prev, repo }))
                }
                onGoAccounts={onNavigateAccounts}
              />
            )}

            {/* Target Session & Cost Guard Section */}
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">
                  运行目标与算力看门狗
                </span>
                <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSessionMode("new")}
                    className={`rounded-md px-2.5 py-1 ${
                      sessionMode === "new"
                        ? "bg-amber-500 font-semibold text-zinc-950"
                        : "text-zinc-400"
                    }`}
                  >
                    新建 GPU 会话
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSessionMode("existing");
                      if (!existingSession && managedSessions[0]) {
                        setExistingSession(managedSessions[0].name);
                      }
                    }}
                    className={`rounded-md px-2.5 py-1 ${
                      sessionMode === "existing"
                        ? "bg-amber-500 font-semibold text-zinc-950"
                        : "text-zinc-400"
                    }`}
                  >
                    复用现有会话 ({managedSessions.length})
                  </button>
                </div>
              </div>

              {sessionMode === "new" ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      GPU / TPU 规格
                    </label>
                    <select
                      value={accelerator}
                      onChange={(e) =>
                        setAccelerator(e.target.value as Accelerator)
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                    >
                      {(["T4", "L4", "A100", "H100", "G4", "NONE"] as Accelerator[]).map(
                        (acc) => {
                          const ok = isAccelEligible(acc);
                          const tag =
                            ok === true ? " ✓可用" : ok === false ? " (无权限)" : "";
                          return (
                            <option key={acc} value={acc}>
                              {acc === "NONE" ? "CPU" : acc}
                              {tag}
                            </option>
                          );
                        },
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      最低显存要求 (MiB, 自动重试)
                    </label>
                    <select
                      value={minVramMib}
                      onChange={(e) => setMinVramMib(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                    >
                      <option value={0}>不限制 (0 MiB)</option>
                      <option value={20000}>&ge; 20 GB (L4 / A100)</option>
                      <option value={38000}>&ge; 38 GB (A100 40G+)</option>
                      <option value={70000}>&ge; 70 GB (仅保留 A100 80G)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      看门狗自动释放 (分钟)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={autoStopMinutes}
                      onChange={(e) => setAutoStopMinutes(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                    />
                  </div>
                </div>
              ) : (
                <select
                  value={existingSession}
                  onChange={(e) => setExistingSession(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                >
                  {managedSessions.length === 0 ? (
                    <option value="">暂无可用会话，请切换为「新建 GPU 会话」</option>
                  ) : (
                    managedSessions.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} — {s.gpuName || s.accelerator}{" "}
                        {s.vramTotalMib ? `(${s.vramTotalMib} MiB)` : ""}
                      </option>
                    ))
                  )}
                </select>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={autoForwardLocal}
                      onChange={(e) => setAutoForwardLocal(e.target.checked)}
                      className="accent-amber-500"
                    />
                    就绪后自动开本地 SSH 端口转发
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={openPublicTunnel}
                      onChange={(e) => setOpenPublicTunnel(e.target.checked)}
                      className="accent-amber-500"
                    />
                    同时创建临时公网 URL (Cloudflare)
                  </label>
                </div>

                <button
                  onClick={() => void handleStart()}
                  disabled={
                    submitting ||
                    (sessionMode === "existing" && !existingSession)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Rocket className="h-4 w-4" />
                  )}
                  {submitting ? "正在启动..." : "开始部署到 Colab"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right: Live Run View */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                实时部署进度与端点
              </h3>
              <p className="text-xs text-zinc-400">
                支持重启工具后在「算力与隧道」扫描恢复任务
              </p>
            </div>
            {state.runs.length > 1 && (
              <select
                value={activeRun?.runId || ""}
                onChange={(e) => setActiveRunId(e.target.value)}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-200"
              >
                {state.runs.map((r) => (
                  <option key={r.runId} value={r.runId}>
                    {r.runId} ({r.state})
                  </option>
                ))}
              </select>
            )}
          </div>

          {!activeRun ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-xs text-zinc-500">
              尚未运行任务，请在左侧确认参数后点击「开始部署到 Colab」。
            </div>
          ) : (
            <div className="space-y-4">
              {/* Status banner */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {activeRun.state === "ready" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : activeRun.state === "failed" ||
                      activeRun.state === "cancelled" ? (
                      <XCircle className="h-4 w-4 text-rose-400" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                    )}
                    <span className="font-mono text-xs font-semibold text-zinc-100">
                      {activeRun.sessionName}
                    </span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                      {activeRun.state.toUpperCase()}
                    </span>
                    {activeRun.reattached && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                        断点重连
                      </span>
                    )}
                  </div>
                  {(activeRun.state === "running" ||
                    activeRun.state === "starting") && (
                    <button
                      onClick={() => void api.cancelRun(activeRun.runId)}
                      className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/25"
                    >
                      取消并清理
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-zinc-300">{activeRun.message}</p>
                {activeRun.progress !== null && (
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full transition-all duration-300 ${
                        activeRun.state === "ready"
                          ? "bg-emerald-500"
                          : "bg-amber-500"
                      }`}
                      style={{
                        width: `${Math.round(activeRun.progress * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Stages */}
              {selectedRunManifest && (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {selectedRunManifest.stages.map((st, idx) => {
                    const activeIdx = selectedRunManifest.stages.findIndex(
                      (x) => x.id === activeRun.stage,
                    );
                    const done =
                      activeRun.state === "ready" || idx < activeIdx;
                    const cur =
                      activeRun.state !== "ready" && idx === activeIdx;
                    return (
                      <div
                        key={st.id}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                          done
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : cur
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                              : "border-zinc-800 bg-zinc-950/40 text-zinc-500"
                        }`}
                      >
                        {idx + 1}. {pickText(st.label, lang)}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ready Outputs & Actions */}
              {activeRun.state === "ready" && (
                <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {activeRun.outputs.quant !== undefined && (
                      <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-emerald-300">
                        量化: {String(activeRun.outputs.quant)}
                      </span>
                    )}
                    {activeRun.outputs.n_ctx !== undefined && (
                      <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-zinc-200">
                        ctx: {String(activeRun.outputs.n_ctx)}
                      </span>
                    )}
                    {activeRun.outputs.tok_per_s !== undefined && (
                      <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-amber-300">
                        {String(activeRun.outputs.tok_per_s)} tok/s
                      </span>
                    )}
                    {activeRun.outputs.mmproj !== undefined &&
                      activeRun.outputs.mmproj !== null && (
                        <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-sky-300">
                          mmproj ✓
                        </span>
                      )}
                  </div>

                  {/* Endpoint URLs */}
                  <div className="space-y-1.5">
                    {activeRun.endpoints.map((ep) => (
                      <div
                        key={ep.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-zinc-200">
                            {pickText(ep.label, lang)}{" "}
                            <span className="font-mono text-[10px] text-zinc-500">
                              (VM :{ep.vmPort})
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-emerald-400">
                            {ep.localUrl || "尚未开启本地转发"}
                          </div>
                          {ep.publicUrl && (
                            <div className="font-mono text-[11px] text-sky-400">
                              {ep.publicUrl}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          {!ep.localUrl ? (
                            <button
                              onClick={() =>
                                void api
                                  .openLocalTunnel({
                                    sessionName: activeRun.sessionName,
                                    vmPort: ep.vmPort,
                                  })
                                  .catch((e) =>
                                    onError(
                                      e instanceof Error ? e.message : String(e),
                                    ),
                                  )
                              }
                              className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                            >
                              <Link2 className="h-3 w-3" /> 本地转发
                            </button>
                          ) : (
                            <a
                              href={ep.localUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                            >
                              <ExternalLink className="h-3 w-3" /> 打开
                            </a>
                          )}
                          {!ep.publicUrl && (
                            <button
                              onClick={() =>
                                void api
                                  .openPublicTunnel({
                                    sessionName: activeRun.sessionName,
                                    vmPort: ep.vmPort,
                                  })
                                  .catch((e) =>
                                    onError(
                                      e instanceof Error ? e.message : String(e),
                                    ),
                                  )
                              }
                              className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-2 py-1 text-[11px] text-sky-300 hover:bg-sky-500/30"
                            >
                              <Globe className="h-3 w-3" /> 开公网 URL
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {activeRun.endpoints.some((e) => e.kind === "openai") && (
                      <button
                        onClick={() => onNavigatePlayground(activeRun.runId)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                      >
                        <Play className="h-3.5 w-3.5" /> 在 Playground 测试
                      </button>
                    )}
                    <button
                      onClick={() => setSnippetRun(activeRun)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" /> 客户端接入代码
                    </button>
                  </div>
                </div>
              )}

              {/* Live Log Terminal */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Terminal className="h-3.5 w-3.5" /> VM 执行日志 (run.log)
                </div>
                <div className="max-h-56 overflow-y-auto font-mono text-[11px] leading-relaxed text-zinc-300">
                  {activeRun.logs.length === 0 ? (
                    <span className="text-zinc-600">等待 VM 日志输出...</span>
                  ) : (
                    activeRun.logs.map((line, i) => <div key={i}>{line}</div>)
                  )}
                  <div ref={logEndRef} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {snippetRun && (
        <ClientSnippets
          run={snippetRun}
          localMcpUrl={localMcpUrl}
          onClose={() => setSnippetRun(null)}
        />
      )}
    </div>
  );
}
