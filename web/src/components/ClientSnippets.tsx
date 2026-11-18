import { Check, Copy, X } from "lucide-react";
import { useState } from "react";
import type { PluginRun } from "../api";

interface Props {
  run: PluginRun | null;
  localMcpUrl: string;
  onClose: () => void;
}

type ClientTab =
  | "cherry"
  | "chatbox"
  | "sillytavern"
  | "cursor"
  | "curl"
  | "python"
  | "mcp";

export function ClientSnippets({ run, localMcpUrl, onClose }: Props) {
  const [tab, setTab] = useState<ClientTab>("cherry");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const apiEp = run?.endpoints.find((e) => e.kind === "openai") || run?.endpoints[0];
  const baseUrl =
    apiEp?.localUrl ||
    apiEp?.publicUrl ||
    (run ? `http://127.0.0.1:4780/api/runs/${run.runId}/proxy/v1` : "http://127.0.0.1:18000/v1");
  const modelId = String(run?.outputs?.model_id || "qwen3.8-27b-uncensored");
  const apiKey = "not-needed-or-your-key";

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const snippets: Record<ClientTab, { title: string; guide: string; code: string }> = {
    cherry: {
      title: "Cherry Studio",
      guide: "设置 → 模型服务 → 添加 OpenAI 兼容提供商，填入以下 Base URL 与模型 ID：",
      code: `API 地址 (Base URL): ${baseUrl.replace(/\/v1$/, "")}\nAPI 密钥: ${apiKey}\n模型 ID: ${modelId}\n\n提示: Cherry Studio 会自动拼接 /v1/chat/completions，如带 /v1 请按界面提示调整。`,
    },
    chatbox: {
      title: "Chatbox",
      guide: "设置 → 模型提供方 → Custom / OpenAI API Compatible：",
      code: `API Host: ${baseUrl}\nAPI Path: /chat/completions\nAPI Key: ${apiKey}\nModel: ${modelId}`,
    },
    sillytavern: {
      title: "SillyTavern",
      guide: "API Connections → Chat Completion → Custom (OpenAI-compatible)：",
      code: `Custom Endpoint (Base URL): ${baseUrl}\nAPI Key: ${apiKey}\nCustom Model ID: ${modelId}\n建议开启: Streaming + Show Reasoning (支持 Qwen3.8 <think> 思考块)`,
    },
    cursor: {
      title: "Cursor / Cline / Roo Code",
      guide: "Settings → Models / API Provider → OpenAI Compatible：",
      code: `Base URL: ${baseUrl}\nAPI Key: ${apiKey}\nModel Name: ${modelId}`,
    },
    curl: {
      title: "cURL 命令行",
      guide: "直接向本地隧道或 Colab Studio 代理发送流式请求：",
      code: `curl ${baseUrl}/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer ${apiKey}" \\\n  -d '${JSON.stringify(
        {
          model: modelId,
          messages: [{ role: "user", content: "你好，请介绍一下你的能力。" }],
          stream: true,
        },
        null,
        2,
      )}'`,
    },
    python: {
      title: "Python (OpenAI SDK)",
      guide: "使用官方 openai Python 包直连：",
      code: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${baseUrl}",\n    api_key="${apiKey}",\n)\n\nresp = client.chat.completions.create(\n    model="${modelId}",\n    messages=[{"role": "user", "content": "用三句话解释 Qwen3.8 混合注意力"}],\n    stream=True,\n)\nfor chunk in resp:\n    print(chunk.choices[0].delta.content or "", end="", flush=True)`,
    },
    mcp: {
      title: "AI Agent MCP 接入",
      guide:
        "支持本地 Colab Studio MCP（带成本看门狗+一键部署）以及 Google 官方托管 MCP（https://colaboratory.googleapis.com/mcp）：",
      code: JSON.stringify(
        {
          mcpServers: {
            "colab-studio-local": {
              url: localMcpUrl,
              description: "本地控制面：账号配额、看门狗防超支开机、一键部署 GGUF/vLLM/Ollama",
            },
            "google-colab-official": {
              url: "https://colaboratory.googleapis.com/mcp",
              description: "Google 官方托管 MCP（需 GCP OAuth Scope: https://www.googleapis.com/auth/colaboratory）",
            },
          },
        },
        null,
        2,
      ),
    },
  };

  const active = snippets[tab];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              外部客户端 &amp; MCP 接入配置
            </h3>
            <p className="text-xs text-zinc-400">
              当前模型: <span className="font-mono text-amber-300">{modelId}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {(Object.keys(snippets) as ClientTab[]).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                tab === k
                  ? "bg-amber-500 text-zinc-950"
                  : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
              }`}
            >
              {snippets[k].title}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs text-zinc-300">{active.guide}</p>
          <div className="relative">
            <pre className="max-h-72 overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-200">
              {active.code}
            </pre>
            <button
              onClick={() => void copyText(tab, active.code)}
              className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
            >
              {copiedKey === tab ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> 已复制
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> 复制
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
