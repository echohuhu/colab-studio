import { AlertTriangle, CheckCircle2, Cpu, ExternalLink, Eye, ShieldAlert, Sparkles } from "lucide-react";
import { formatBytes, type HfRepoInspection } from "../api";

interface Props {
  inspection: HfRepoInspection | null;
  loading: boolean;
  error: string | null;
  hasHfToken?: boolean;
  onSelectQuant?: (quant: string) => void;
  onSwitchRepo?: (repo: string) => void;
  onGoAccounts?: () => void;
}

export function QuantMatrix({
  inspection,
  loading,
  error,
  hasHfToken,
  onSelectQuant,
  onSwitchRepo,
  onGoAccounts,
}: Props) {
  if (loading) {
    return (
      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 text-sm text-zinc-400">
        正在解析 Hugging Face 仓库 GGUF 文件列表与模型头元数据（含国内镜像自动回退）...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <div>{error}</div>
      </div>
    );
  }

  if (!inspection) return null;

  return (
    <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-amber-400" />
          <span className="text-sm font-semibold text-zinc-100">
            Colab GPU 显存自适应预测矩阵
          </span>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
            数据源: {inspection.source}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          {inspection.metadata.architecture && (
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-300">
              arch: {inspection.metadata.architecture}
            </span>
          )}
          {inspection.metadata.contextLength && (
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-300">
              max_ctx: {inspection.metadata.contextLength.toLocaleString()}
            </span>
          )}
          {inspection.metadata.hasMtp && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
              <Sparkles className="h-3 w-3" /> MTP 投机解码
            </span>
          )}
          {inspection.selectedMmproj && (
            <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-sky-300">
              <Eye className="h-3 w-3" /> 视觉: {inspection.selectedMmproj}
            </span>
          )}
        </div>
      </div>

      {inspection.gated && (
        <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <div className="font-semibold text-rose-200">
                {inspection.repo} 为受限门禁仓库 (Gated Repo · 下载需授权)
              </div>
              <div className="mt-1 text-rose-200/80">
                {hasHfToken
                  ? "你已保存 HF Token，但当前 Token 尚未获得该仓库的访问许可（HTTP 401/403），请先在网页端同意协议，或直接改用下方免 Token 同款公开仓库。"
                  : "当前尚未保存 HF Token，直接下载会被 Hugging Face 拒绝 (HTTP 401)。请先同意协议并保存 HF Token，或一键切换至免 Token 同款公开仓库。"}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            <a
              href={`https://huggingface.co/${inspection.repo}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-zinc-800"
            >
              前往 HF 同意访问协议 <ExternalLink className="h-3 w-3" />
            </a>
            {onGoAccounts && (
              <button
                type="button"
                onClick={onGoAccounts}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
              >
                去填写 HF Token
              </button>
            )}
            {onSwitchRepo &&
              inspection.repo.toLowerCase().includes("qwen3.8-27b") && (
                <button
                  type="button"
                  onClick={() =>
                    onSwitchRepo("JonathanColetti/Qwen3.8-27B-Uncensored-GGUF")
                  }
                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  一键切换免 Token 同款公开仓库 (JonathanColetti)
                </button>
              )}
          </div>
        </div>
      )}

      {inspection.warning && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          {inspection.warning}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {inspection.gpuMatrix.map((cell) => (
          <div
            key={cell.gpuLabel}
            className={`rounded-lg border p-3 ${
              cell.fit
                ? "border-emerald-500/25 bg-emerald-500/5"
                : "border-zinc-800 bg-zinc-950/60"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-medium text-zinc-300">
              <span>{cell.gpuLabel}</span>
              {cell.fit ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-zinc-500" />
              )}
            </div>
            {cell.fit ? (
              <div className="mt-1.5 space-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-sm font-bold text-emerald-300">
                    {cell.fit.quant}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    KV {cell.fit.kv} · {Math.round(cell.fit.ctx / 1024)}K ctx
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  ≈ {(cell.fit.estimateMib / 1024).toFixed(1)} /{" "}
                  {(cell.fit.budgetMib / 1024).toFixed(1)} GiB
                </div>
              </div>
            ) : (
              <div className="mt-2 text-xs text-zinc-500">
                {cell.error || "显存不足"}
              </div>
            )}
          </div>
        ))}
      </div>

      {inspection.variants.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
          <span className="mr-1 text-zinc-400">可用量化文件:</span>
          {inspection.variants.map((v) => (
            <button
              key={v.quant}
              type="button"
              onClick={() => onSelectQuant?.(v.quant)}
              className="rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2 py-0.5 font-mono text-[11px] text-zinc-200 transition hover:border-amber-500/60 hover:text-amber-300"
              title="点击选用此量化版本"
            >
              {v.quant} ({formatBytes(v.size)})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
