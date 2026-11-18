import {
  AlertTriangle,
  Cpu,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Rocket,
  Server,
  Settings,
  Sun,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, type AppStateSnapshot, type EnvironmentReport } from "./api";
import { AccountsPage } from "./pages/AccountsPage";
import { DeployPage } from "./pages/DeployPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PlaygroundPage } from "./pages/PlaygroundPage";
import { SessionsPage } from "./pages/SessionsPage";
import { SettingsPage } from "./pages/SettingsPage";

type TabId =
  | "overview"
  | "deploy"
  | "playground"
  | "sessions"
  | "accounts"
  | "settings";

export default function App() {
  const [tab, setTab] = useState<TabId>("overview");
  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [env, setEnv] = useState<EnvironmentReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playgroundRunId, setPlaygroundRunId] = useState<string | null>(null);
  const [stopModal, setStopModal] = useState<{
    sessionName?: string;
    endpoint?: string;
    accountId?: string;
    label: string;
  } | null>(null);

  const refreshEnv = async () => {
    try {
      const e = await api.getEnv();
      setEnv(e);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void api.getState().then(setState).catch((err) => setError(String(err)));
    void refreshEnv();

    const es = new EventSource("/api/events");
    es.addEventListener("state", (evt) => {
      try {
        setState(JSON.parse(evt.data) as AppStateSnapshot);
      } catch {
        // ignore parse error
      }
    });
    return () => es.close();
  }, []);

  useEffect(() => {
    const theme = state?.settings.theme || "dark";
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.remove("dark");
      root.classList.add("light");
    } else {
      root.classList.remove("light");
      root.classList.add("dark");
    }
  }, [state?.settings.theme]);

  const handleConfirmStop = async () => {
    if (!stopModal) return;
    const target = stopModal;
    setStopModal(null);
    try {
      await api.stopSession({
        sessionName: target.sessionName,
        endpoint: target.endpoint,
        accountId: target.accountId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
    { id: "overview", label: "总览面板", icon: LayoutDashboard },
    { id: "deploy", label: "模型与插件部署", icon: Rocket },
    { id: "playground", label: "Playground 对话", icon: MessageSquare },
    { id: "sessions", label: "算力与隧道", icon: Server },
    { id: "accounts", label: "账号与环境", icon: Users },
    { id: "settings", label: "看门狗与设置", icon: Settings },
  ];

  const activeAcc = state?.accounts.find((a) => a.id === state.activeAccountId);

  return (
    <div className="flex min-h-screen bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/90 p-4 md:flex">
        <div className="flex items-center gap-2.5 px-2 pb-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20">
            <Zap className="h-5 w-5 fill-current" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-zinc-100">
              Colab Studio
            </div>
            <div className="text-[11px] text-zinc-500">
              API/MCP · GGUF Ops
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                  active
                    ? "bg-amber-500/15 text-amber-300"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-[11px] text-zinc-400">
          <div className="flex items-center justify-between">
            <span>Local MCP</span>
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          </div>
          <div className="truncate font-mono text-[10px] text-zinc-300">
            {env?.localMcpUrl || "http://127.0.0.1:4780/mcp"}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950/85 px-5 py-3 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2">
            {/* Mobile nav selector */}
            <select
              value={tab}
              onChange={(e) => setTab(e.target.value as TabId)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 md:hidden"
            >
              {navItems.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Colab 实盘已连接
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {activeAcc && (
              <button
                onClick={() => setTab("accounts")}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:border-zinc-700"
              >
                <Cpu className="h-3.5 w-3.5 text-amber-400" />
                <span className="max-w-36 truncate">{activeAcc.email}</span>
                {activeAcc.usage && (
                  <span className="font-mono text-emerald-300">
                    {activeAcc.usage.balance.toFixed(1)} CU
                  </span>
                )}
              </button>
            )}

            {state && (
              <button
                onClick={() =>
                  void api.updateSettings({
                    theme: state.settings.theme === "dark" ? "light" : "dark",
                  })
                }
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 hover:text-zinc-100"
                title="切换明暗主题"
              >
                {state.settings.theme === "dark" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            )}
          </div>
        </header>

        {/* Global Error Banner */}
        {error && (
          <div className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
            <button
              onClick={() => setError(null)}
              className="rounded p-1 hover:bg-rose-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 p-5">
          {!state ? (
            <div className="p-8 text-sm text-zinc-400">正在加载控制台状态...</div>
          ) : tab === "overview" ? (
            <OverviewPage
              state={state}
              onNavigate={setTab}
              onSelectRunForPlayground={(id) => setPlaygroundRunId(id)}
              onError={setError}
              onAskStop={setStopModal}
            />
          ) : tab === "deploy" ? (
            <DeployPage
              state={state}
              localMcpUrl={env?.localMcpUrl || "http://127.0.0.1:4780/mcp"}
              onNavigatePlayground={(id) => {
                setPlaygroundRunId(id);
                setTab("playground");
              }}
              onNavigateAccounts={() => setTab("accounts")}
              onError={setError}
            />
          ) : tab === "playground" ? (
            <PlaygroundPage
              state={state}
              selectedRunId={playgroundRunId}
              localMcpUrl={env?.localMcpUrl || "http://127.0.0.1:4780/mcp"}
              onSelectRun={setPlaygroundRunId}
              onError={setError}
            />
          ) : tab === "sessions" ? (
            <SessionsPage
              state={state}
              onError={setError}
              onAskStop={setStopModal}
            />
          ) : tab === "accounts" ? (
            <AccountsPage
              state={state}
              env={env}
              onRefreshEnv={refreshEnv}
              onError={setError}
            />
          ) : (
            <SettingsPage state={state} onError={setError} />
          )}
        </main>
      </div>

      {/* Stop Runtime Confirmation Dialog */}
      {stopModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-100">
              确认停止运行并结束计费？
            </h3>
            <p className="text-xs leading-relaxed text-zinc-300">
              目标实例：<span className="font-mono text-amber-300">{stopModal.label}</span>
              <br />
              停机后该 VM 上的内存、未持久化模型与临时文件将被销毁，同时立即停止 Compute Units 扣费。
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setStopModal(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs text-zinc-200"
              >
                保留运行
              </button>
              <button
                onClick={() => void handleConfirmStop()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                停止并结束计费
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
