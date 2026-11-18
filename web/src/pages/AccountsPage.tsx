import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Shield,
  Terminal,
  Trash2,
  UserCheck,
  UserPlus,
  Wrench,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { api, type AppStateSnapshot, type EnvironmentReport } from "../api";

interface Props {
  state: AppStateSnapshot;
  env: EnvironmentReport | null;
  onRefreshEnv: () => Promise<void>;
  onError: (msg: string) => void;
}

export function AccountsPage({ state, env, onRefreshEnv, onError }: Props) {
  const [adoptLabel, setAdoptLabel] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [hfTokenInput, setHfTokenInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [switchConfirmId, setSwitchConfirmId] = useState<string | null>(null);

  const runAction = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Host Toolchain Checklist */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-zinc-100">
              <Wrench className="h-4 w-4 text-amber-400" />
              本机环境引导自检 (Guided Setup)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              所有云端操作均复用官方 google-colab-cli 与原生 OpenSSH，本地 MCP 服务地址:{" "}
              <span className="font-mono text-amber-300">{env?.localMcpUrl}</span>
            </p>
          </div>
          <button
            onClick={() => void onRefreshEnv()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> 重新检测
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">google-colab-cli</span>
              {env?.colabFound ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-400" />
              )}
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-zinc-400">
              {env?.colabFound ? `v${env.colabVersion || "installed"}` : "未安装"}
            </div>
            {!env?.colabFound && (
              <button
                onClick={() =>
                  void runAction("install-cli", async () => {
                    await api.installCli();
                    await onRefreshEnv();
                  })
                }
                disabled={busy === "install-cli"}
                className="mt-2 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950"
              >
                {busy === "install-cli" ? "安装中..." : "一键安装 colab CLI"}
              </button>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">Ed25519 SSH 密钥</span>
              {env?.sshKeyFound ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 text-amber-400" />
              )}
            </div>
            <div className="mt-1.5 truncate font-mono text-[11px] text-zinc-400">
              {env?.sshKeyPath || "缺少 ~/.ssh/id_ed25519.pub"}
            </div>
            {!env?.sshKeyFound && (
              <button
                onClick={() =>
                  void runAction("ssh-keygen", async () => {
                    await api.generateSshKey();
                    await onRefreshEnv();
                  })
                }
                disabled={busy === "ssh-keygen"}
                className="mt-2 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950"
              >
                生成 SSH 密钥
              </button>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">系统钥匙串 Keyring</span>
              {env?.keyringStatus === "unavailable" ? (
                <XCircle className="h-4 w-4 text-rose-400" />
              ) : (
                <Shield className="h-4 w-4 text-emerald-400" />
              )}
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-400">
              {env?.keyringStatus === "ready"
                ? "已就绪（OAuth 凭证仅存系统钥匙串）"
                : env?.keyringStatus === "unavailable"
                  ? env.keyringDetail || "钥匙串不可用"
                  : "尚未校验"}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">uv / OpenSSH / 代理</span>
              <Terminal className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-zinc-400">
              uv: {env?.uvFound ? "✓" : "✗"} · ssh: {env?.sshFound ? "✓" : "✗"}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
              代理: {env?.detectedProxy || "直连"}
            </div>
          </div>
        </div>
      </div>

      {/* Accounts Section */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-zinc-100">
              多 Google 账号保险库与算力配额
            </h2>
            <p className="text-xs text-zinc-400">
              无需切换当前账号即可并发查看所有账号余额（/tun/m/ccu-info）与订阅硬件权限（Official Colab v1beta API）。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                void runAction("refresh", () => api.refreshUsage())
              }
              disabled={busy === "refresh"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-700"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busy === "refresh" ? "animate-spin" : ""}`}
              />
              刷新全部余额与配额
            </button>
            <button
              onClick={() =>
                void runAction("adopt", () =>
                  api.adoptAccount(adoptLabel.trim() || undefined),
                )
              }
              disabled={busy === "adopt"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-700"
            >
              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
              纳管当前 CLI 已登录账号
            </button>
            <button
              onClick={() =>
                void runAction("begin-add", () => api.beginAddAccount())
              }
              disabled={busy === "begin-add" || Boolean(state.pendingAdd)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              添加新 Google 账号
            </button>
          </div>
        </div>

        {/* Pending OAuth Flow */}
        {state.pendingAdd && (
          <div className="mb-5 space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-amber-200">
                等待完成 Google OAuth 登录授权
              </div>
              <a
                href={state.pendingAdd.authUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                打开登录链接 <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <p className="text-xs text-amber-100/80">
              在浏览器完成授权后，将得到的 Authorization Code 粘贴到下方；如果中途取消，系统会自动回滚恢复你原有的账号凭证。
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                value={authCode}
                onChange={(e) => setAuthCode(e.target.value)}
                placeholder="粘贴授权码 (Authorization Code)"
                className="min-w-64 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100"
              />
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="备注名（可选）"
                className="w-40 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
              />
              <button
                onClick={() =>
                  void runAction("submit-code", async () => {
                    await api.submitAddCode(
                      state.pendingAdd!.flowId,
                      authCode,
                      newLabel.trim() || undefined,
                    );
                    setAuthCode("");
                    setNewLabel("");
                  })
                }
                disabled={!authCode.trim() || busy === "submit-code"}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                完成绑定
              </button>
              <button
                onClick={() =>
                  void runAction("cancel-add", () => api.cancelAddAccount())
                }
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs text-zinc-300"
              >
                取消并回滚
              </button>
            </div>
          </div>
        )}

        {/* Accounts Table */}
        <div className="space-y-2.5">
          {state.accounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
              尚未纳管任何 Google 账号。若本机已运行过 `colab`，请点击右上角「纳管当前 CLI 已登录账号」。
            </div>
          ) : (
            state.accounts.map((acc) => {
              const eligibleGpus = acc.eligibleSpecs
                .filter((s) => s.eligible && s.accelerator !== "NONE")
                .map((s) => s.accelerator);
              const uniqueGpus = Array.from(new Set(eligibleGpus));

              return (
                <div
                  key={acc.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                    acc.isActive
                      ? "border-amber-500/50 bg-amber-500/5"
                      : "border-zinc-800 bg-zinc-950/60"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-100">
                        {acc.email}
                      </span>
                      {acc.label && (
                        <span className="text-xs text-zinc-400">({acc.label})</span>
                      )}
                      {acc.isActive && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          当前激活
                        </span>
                      )}
                      <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                        {acc.tier}
                      </span>
                      <span className="rounded bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400">
                        {acc.apiStatus === "ok"
                          ? "Official API ✓"
                          : acc.apiStatus === "fallback_cli"
                            ? "CLI 回退模式"
                            : "未校验 API"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                      <span>
                        余额:{" "}
                        <strong className="font-mono text-zinc-200">
                          {acc.usage ? `${acc.usage.balance.toFixed(1)} CU` : "—"}
                        </strong>
                      </span>
                      <span>
                        速率:{" "}
                        <strong className="font-mono text-zinc-200">
                          {acc.usage ? `${acc.usage.rate.toFixed(2)}/h` : "—"}
                        </strong>
                      </span>
                      <span>
                        可用加速卡:{" "}
                        <strong className="font-mono text-emerald-300">
                          {uniqueGpus.length > 0
                            ? uniqueGpus.join(" / ")
                            : acc.apiStatus === "fallback_cli"
                              ? "由 CLI 实时尝试判定"
                              : "CPU"}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!acc.isActive && (
                      <button
                        onClick={() => setSwitchConfirmId(acc.id)}
                        className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                      >
                        切换至此账号
                      </button>
                    )}
                    {!acc.isActive && (
                      <button
                        onClick={() =>
                          void runAction(`rm-${acc.id}`, () =>
                            api.removeAccount(acc.id),
                          )
                        }
                        className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                        title="从保险库移除"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* HF Token Secret Vault */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
              <KeyRound className="h-4 w-4 text-amber-400" />
              Hugging Face Token 保险库（可选）
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              用于加速下载或访问 Gated/私有模型。Token 存储在系统钥匙串中，仅在启动任务时以内存环境变量注入 VM，并自动脱敏本地 CLI 历史。
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              state.hasHfToken
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-zinc-800 text-zinc-400"
            }`}
          >
            {state.hasHfToken ? "已保存 HF Token ✓" : "未保存"}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            value={hfTokenInput}
            onChange={(e) => setHfTokenInput(e.target.value)}
            placeholder="hf_xxxxxxxxxxxxxxxxxxxx"
            className="min-w-64 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100"
          />
          <button
            onClick={() =>
              void runAction("save-hf", async () => {
                await api.setSecret("hf_token", hfTokenInput.trim());
                setHfTokenInput("");
              })
            }
            disabled={!hfTokenInput.trim() || busy === "save-hf"}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            存入钥匙串
          </button>
          {state.hasHfToken && (
            <button
              onClick={() =>
                void runAction("del-hf", () => api.deleteSecret("hf_token"))
              }
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/20"
            >
              删除 Token
            </button>
          )}
        </div>
      </div>

      {/* Account Switch Confirmation Modal */}
      {switchConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
            <h3 className="text-base font-semibold text-zinc-100">
              确认切换当前 Google 账号？
            </h3>
            <ul className="list-disc space-y-1.5 pl-4 text-xs text-zinc-300">
              <li>本机所有当前打开的 SSH 本地隧道将被关闭。</li>
              <li>旧账号下仍在运行的 Colab VM 不会被停止，将继续受其 VM 端看门狗保护并计费。</li>
              <li>`google-colab-cli` 全局活动凭据将切换为目标账号。</li>
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setSwitchConfirmId(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs text-zinc-200"
              >
                取消
              </button>
              <button
                onClick={() =>
                  void runAction("use", async () => {
                    const id = switchConfirmId;
                    setSwitchConfirmId(null);
                    await api.useAccount(id);
                  })
                }
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                确认切换
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
