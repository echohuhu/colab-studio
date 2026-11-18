import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Coins,
  Cpu,
  Flame,
  Play,
  Rocket,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import { useState } from "react";
import { api, formatCountdown, pickText, type AppStateSnapshot, type PluginRun } from "../api";
import type { Accelerator } from "../types.ts";

interface Props {
  state: AppStateSnapshot;
  onNavigate: (tab: "overview" | "deploy" | "playground" | "sessions" | "accounts" | "settings") => void;
  onSelectRunForPlayground: (runId: string) => void;
  onError: (msg: string) => void;
  onAskStop: (params: { sessionName?: string; endpoint?: string; accountId?: string; label: string }) => void;
}

export function OverviewPage({
  state,
  onNavigate,
  onSelectRunForPlayground,
  onError,
  onAskStop,
}: Props) {
  const [quickRepo, setQuickRepo] = useState("JonathanColetti/Qwen3.8-27B-Uncensored-GGUF");
  const [quickGpu, setQuickGpu] = useState<Accelerator>("A100");
  const [quickMinVram, setQuickMinVram] = useState(0);
  const [quickMmproj, setQuickMmproj] = useState(true);
  const [quickPublic, setQuickPublic] = useState(false);
  const [deploying, setDeploying] = useState(false);

  const activeAcc = state.accounts.find((a) => a.id === state.activeAccountId);
  const usage = activeAcc?.usage;
  const orphans = state.sessions.filter((s) => s.isOrphan);
  const readyRuns = state.runs.filter((r) => r.state === "ready");
  const activeRuns = state.runs.filter(
    (r) => r.state === "running" || r.state === "starting",
  );

  const handleQuickDeploy = async () => {
    setDeploying(true);
    try {
      await api.startRun({
        pluginId: "llama-cpp",
        provision: {
          accelerator: quickGpu,
          minVramMib: quickMinVram,
          autoStopMinutes: state.settings.defaultAutoStopMinutes,
          idleStopMinutes: state.settings.defaultIdleStopMinutes,
        },
        inputs: {
          repo: quickRepo.trim(),
          quant: "auto",
          ctx: 0,
          port: 8000,
          kv: "auto",
          mmproj: quickMmproj ? "auto" : "none",
          mtp: "auto",
        },
        autoForwardLocal: true,
        openPublicTunnel: quickPublic,
      });
      onNavigate("deploy");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Orphan / Cost Guard Alerts */}
      {orphans.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <h3 className="text-sm font-semibold text-amber-200">
                  发现 {orphans.length} 个非本工具启动的 Colab 运行时（正在持续计费）
                </h3>
                <p className="mt-1 text-xs text-amber-200/80">
                  通常来自浏览器打开的 Notebook 或未清理的 CLI 历史会话。只要运行时存在，Google 就会持续扣除 Compute Units。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {orphans.map((o) => (
                <button
                  key={o.endpoint}
                  onClick={() =>
                    onAskStop({
                      endpoint: o.endpoint,
                      accountId: o.accountId,
                      label: `未纳管实例 ${o.endpoint} (${o.accelerator})`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                >
                  <Square className="h-3 w-3 fill-current" />
                  停止 {o.accelerator} ({o.endpoint.slice(0, 12)})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Top Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>当前账号算力余额</span>
            <Coins className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-zinc-100">
              {usage ? usage.balance.toFixed(1) : "—"}
            </span>
            <span className="text-xs text-zinc-400">CU</span>
            {activeAcc && (
              <span className="ml-auto rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                {activeAcc.tier}
              </span>
            )}
          </div>
          <div className="mt-1.5 truncate text-xs text-zinc-500">
            {activeAcc ? activeAcc.email : "未纳管任何 Google 账号"}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>实时燃烧速率</span>
            <Flame className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-zinc-100">
              {usage ? usage.rate.toFixed(2) : "0.00"}
            </span>
            <span className="text-xs text-zinc-400">CU / 小时</span>
          </div>
          <div className="mt-1.5 text-xs text-zinc-500">
            预计剩余可用:{" "}
            {usage?.estimatedHoursLeft != null
              ? `${usage.estimatedHoursLeft.toFixed(1)} 小时`
              : "无计费中会话"}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>运行中 VM 实例</span>
            <Cpu className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-zinc-100">
              {state.sessions.length}
            </span>
            <span className="text-xs text-zinc-400">台</span>
          </div>
          <div className="mt-1.5 text-xs text-zinc-500">
            本地隧道: {state.localTunnels.length} · 公网隧道:{" "}
            {state.publicTunnels.length}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>安全看门狗守护</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-zinc-100">
              {state.settings.defaultAutoStopMinutes}
            </span>
            <span className="text-xs text-zinc-400">分钟自动释放</span>
          </div>
          <div className="mt-1.5 text-xs text-zinc-500">
            空闲停机: {state.settings.defaultIdleStopMinutes}m · 本地已保存密钥:{" "}
            {state.hasHfToken ? "HF Token ✓" : "未设置"}
          </div>
        </div>
      </div>

      {/* Featured Quick Deploy Card */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-zinc-900/90 to-zinc-900 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              预置精选 · Qwen3.8-27B 混合注意力 + MTP + 视觉多模态
            </div>
            <h2 className="text-lg font-bold text-zinc-100">
              一键在 Colab GPU 部署 GGUF 大模型并映射到本地 API
            </h2>
            <p className="text-xs leading-relaxed text-zinc-400">
              自动跳过 10 分钟编译（直接拉取 CUDA 预编译 llama.cpp）、根据分配到的 GPU 显存（T4 选 IQ3_M · L4 选 Q4_K_M · A100 选 Q8_0）自动匹配最佳量化，并部署 VM 看门狗与本地 127.0.0.1 SSH 隧道。
            </p>
          </div>
          <button
            onClick={() => onNavigate("deploy")}
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200"
          >
            打开完整插件表单 &amp; 显存矩阵 <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="mb-1 block text-xs text-zinc-400">
              Hugging Face 模型仓库
            </label>
            <input
              value={quickRepo}
              onChange={(e) => setQuickRepo(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs text-zinc-400">
              目标 GPU 机型
            </label>
            <select
              value={`${quickGpu}:${quickMinVram}`}
              onChange={(e) => {
                const [g, mv] = e.target.value.split(":");
                setQuickGpu(g as Accelerator);
                setQuickMinVram(Number(mv));
              }}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              <option value="T4:0">T4 · 15GB（Free 可用，跑 IQ3_M）</option>
              <option value="L4:0">L4 · 22.5GB（跑 Q4_K_M / IQ4_XS）</option>
              <option value="A100:0">A100 · 40G/80G 随机（跑 Q8_0）</option>
              <option value="A100:70000">A100 · 锁定 80GB（自动重抽 40G）</option>
              <option value="H100:0">H100 · 80GB（Pro+ 旗舰极速）</option>
            </select>
          </div>

          <div className="flex flex-col justify-end gap-1.5 md:col-span-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={quickMmproj}
                onChange={(e) => setQuickMmproj(e.target.checked)}
                className="rounded border-zinc-600 accent-amber-500"
              />
              加载 mmproj 识图
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={quickPublic}
                onChange={(e) => setQuickPublic(e.target.checked)}
                className="rounded border-zinc-600 accent-amber-500"
              />
              同时开临时公网 URL
            </label>
          </div>

          <div className="flex items-end md:col-span-2">
            <button
              onClick={() => void handleQuickDeploy()}
              disabled={deploying || !quickRepo.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <Rocket className="h-4 w-4" />
              {deploying ? "启动中..." : "一键部署"}
            </button>
          </div>
        </div>
      </div>

      {/* Ready / Running Deployments & Active Sessions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Activity className="h-4 w-4 text-emerald-400" />
              已就绪 / 进行中的模型部署
            </h3>
            <button
              onClick={() => onNavigate("deploy")}
              className="text-xs text-amber-400 hover:underline"
            >
              全部部署 →
            </button>
          </div>

          {[...activeRuns, ...readyRuns].length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              暂无模型部署任务，点击上方「一键部署」即可启动。
            </div>
          ) : (
            <div className="space-y-2.5">
              {[...activeRuns, ...readyRuns].map((run: PluginRun) => (
                <div
                  key={run.runId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          run.state === "ready"
                            ? "bg-emerald-400"
                            : "animate-pulse bg-amber-400"
                        }`}
                      />
                      <span className="text-sm font-medium text-zinc-100">
                        {String(run.outputs?.model_id || pickText(run.pluginName, state.settings.language))}
                      </span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                        {run.sessionName}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-zinc-400">{run.message}</div>
                  </div>

                  {run.state === "ready" && (
                    <button
                      onClick={() => {
                        onSelectRunForPlayground(run.runId);
                        onNavigate("playground");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/30"
                    >
                      <Play className="h-3.5 w-3.5" /> 去测试对话
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Cpu className="h-4 w-4 text-sky-400" />
              活跃算力实例
            </h3>
            <button
              onClick={() => onNavigate("sessions")}
              className="text-xs text-amber-400 hover:underline"
            >
              管理与端口转发 →
            </button>
          </div>

          {state.sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              当前没有运行中的 Colab 实例（未产生任何计费）。
            </div>
          ) : (
            <div className="space-y-2.5">
              {state.sessions.map((s) => (
                <div
                  key={`${s.accountId}:${s.endpoint}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-100">
                        {s.isOrphan ? `[未纳管] ${s.endpoint}` : s.name}
                      </span>
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                        {s.gpuName || s.accelerator}
                      </span>
                      {s.watchdog && (
                        <span className="text-[11px] text-zinc-400">
                          看门狗: {formatCountdown(s.watchdog.deadlineEpoch)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      {s.accountEmail || s.accountId} · {s.shape}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onAskStop({
                        sessionName: s.isOrphan ? undefined : s.name,
                        endpoint: s.endpoint,
                        accountId: s.accountId,
                        label: s.isOrphan ? s.endpoint : s.name,
                      })
                    }
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                  >
                    停止并结束计费
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
