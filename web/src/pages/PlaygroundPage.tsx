import {
  Bot,
  ChevronDown,
  ChevronRight,
  Code2,
  ImagePlus,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AppStateSnapshot, PluginRun } from "../api";
import { ClientSnippets } from "../components/ClientSnippets";

interface Props {
  state: AppStateSnapshot;
  selectedRunId: string | null;
  localMcpUrl: string;
  onSelectRun: (runId: string) => void;
  onError: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
  tokPerS?: number;
}

function splitThinking(raw: string): { think: string; answer: string } {
  const openIdx = raw.indexOf("<think>");
  if (openIdx === -1) return { think: "", answer: raw };
  const closeIdx = raw.indexOf("</think>", openIdx);
  if (closeIdx === -1) {
    return {
      think: raw.slice(openIdx + 7),
      answer: raw.slice(0, openIdx),
    };
  }
  const think = raw.slice(openIdx + 7, closeIdx);
  const answer = (raw.slice(0, openIdx) + raw.slice(closeIdx + 8)).trimStart();
  return { think, answer };
}

export function PlaygroundPage({
  state,
  selectedRunId,
  localMcpUrl,
  onSelectRun,
  onError,
}: Props) {
  const readyRuns = state.runs.filter(
    (r) => r.state === "ready" && r.endpoints.some((e) => e.kind === "openai"),
  );
  const activeRun: PluginRun | null =
    readyRuns.find((r) => r.runId === selectedRunId) || readyRuns[0] || null;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [systemPrompt, setSystemPrompt] = useState(
    "You are a helpful AI assistant.",
  );
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(1024);
  const [streaming, setStreaming] = useState(false);
  const [openThinkIds, setOpenThinkIds] = useState<Record<string, boolean>>({});
  const [snippetsOpen, setSnippetsOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleImagePick = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async () => {
    if (!activeRun || streaming) return;
    if (!inputText.trim() && !imageDataUrl) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: inputText.trim(),
      imageDataUrl: imageDataUrl || undefined,
    };
    const asstId = `a-${Date.now() + 1}`;
    const nextHistory = [...messages, userMsg];
    setMessages([
      ...nextHistory,
      { id: asstId, role: "assistant", content: "" },
    ]);
    setInputText("");
    setImageDataUrl(null);
    setStreaming(true);

    try {
      const apiMessages = [
        ...(systemPrompt.trim()
          ? [{ role: "system", content: systemPrompt.trim() }]
          : []),
        ...nextHistory.map((m) => {
          if (m.imageDataUrl) {
            return {
              role: m.role,
              content: [
                { type: "text", text: m.content || "请描述并分析这张图片。" },
                { type: "image_url", image_url: { url: m.imageDataUrl } },
              ],
            };
          }
          return { role: m.role, content: m.content };
        }),
      ];

      const res = await fetch(`/api/runs/${activeRun.runId}/proxy/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: String(activeRun.outputs?.model_id || "default"),
          messages: apiMessages,
          temperature,
          max_tokens: maxTokens,
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let accContent = "";
      let accThink = "";
      let tps: number | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === "[DONE]") continue;
          try {
            const chunk = JSON.parse(payloadStr) as {
              choices?: Array<{
                delta?: { content?: string; reasoning_content?: string };
              }>;
              timings?: { predicted_per_second?: number };
            };
            const delta = chunk.choices?.[0]?.delta;
            if (delta?.reasoning_content) {
              accThink += delta.reasoning_content;
            }
            if (delta?.content) {
              accContent += delta.content;
            }
            if (chunk.timings?.predicted_per_second) {
              tps = Math.round(chunk.timings.predicted_per_second * 10) / 10;
            }
            const combined = accThink
              ? `<think>${accThink}</think>\n${accContent}`
              : accContent;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId ? { ...m, content: combined, tokPerS: tps } : m,
              ),
            );
          } catch {
            // ignore incomplete chunk
          }
        }
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-9.5rem)] flex-col gap-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-semibold text-zinc-200">测试目标:</span>
            <select
              value={activeRun?.runId || ""}
              onChange={(e) => onSelectRun(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100"
            >
              {readyRuns.length === 0 ? (
                <option value="">暂无就绪的模型服务</option>
              ) : (
                readyRuns.map((r) => (
                  <option key={r.runId} value={r.runId}>
                    {String(r.outputs?.model_id || r.pluginId)} ({r.sessionName})
                  </option>
                ))
              )}
            </select>
          </div>

          {activeRun && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
              {Boolean(activeRun.outputs?.quant) && (
                <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-emerald-300">
                  {String(activeRun.outputs.quant)}
                </span>
              )}
              {Boolean(activeRun.outputs?.tok_per_s) && (
                <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-amber-300">
                  {String(activeRun.outputs.tok_per_s)} tok/s
                </span>
              )}
              {Boolean(activeRun.outputs?.mmproj) && (
                <span className="rounded bg-sky-500/15 px-2 py-0.5 text-sky-300">
                  多模态视觉就绪
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMessages([])}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> 清空对话
          </button>
          <button
            onClick={() => setSnippetsOpen(true)}
            disabled={!activeRun}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <Code2 className="h-3.5 w-3.5" /> 外部客户端接入
          </button>
        </div>
      </div>

      {/* Chat Area */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex min-h-0 flex-col rounded-2xl border border-zinc-800 bg-zinc-900/50 lg:col-span-9">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-zinc-500">
                <Bot className="h-8 w-8 text-zinc-600" />
                <p>
                  {activeRun
                    ? `已连接 ${String(activeRun.outputs?.model_id || activeRun.pluginId)}，发送消息或上传图片测试多模态推理`
                    : "请先在「部署与插件」页面启动一个模型服务。"}
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const { think, answer } =
                  m.role === "assistant"
                    ? splitThinking(m.content)
                    : { think: "", answer: m.content };
                const thinkOpen = openThinkIds[m.id] ?? false;

                return (
                  <div
                    key={m.id}
                    className={`flex gap-3 ${
                      m.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {m.role === "assistant" && (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-300">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}
                    <div
                      className={`max-w-[82%] space-y-2 rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        m.role === "user"
                          ? "bg-amber-500 text-zinc-950"
                          : "border border-zinc-800 bg-zinc-950/90 text-zinc-100"
                      }`}
                    >
                      {m.imageDataUrl && (
                        <img
                          src={m.imageDataUrl}
                          alt="uploaded"
                          className="max-h-48 rounded-lg object-contain"
                        />
                      )}
                      {think && (
                        <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs text-zinc-400">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenThinkIds((prev) => ({
                                ...prev,
                                [m.id]: !thinkOpen,
                              }))
                            }
                            className="flex w-full items-center gap-1 font-medium text-amber-300/90"
                          >
                            {thinkOpen ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            思考过程 (Thinking)
                          </button>
                          {thinkOpen && (
                            <div className="mt-1.5 whitespace-pre-wrap border-t border-zinc-800 pt-1.5 text-zinc-400">
                              {think}
                            </div>
                          )}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{answer}</div>
                      {m.tokPerS && (
                        <div className="text-[10px] text-zinc-500">
                          生成速度: {m.tokPerS} tok/s
                        </div>
                      )}
                    </div>
                    {m.role === "user" && (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Bar */}
          <div className="border-t border-zinc-800 p-3">
            {imageDataUrl && (
              <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 p-1.5">
                <img
                  src={imageDataUrl}
                  alt="preview"
                  className="h-12 w-12 rounded object-cover"
                />
                <button
                  onClick={() => setImageDataUrl(null)}
                  className="rounded p-1 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <label className="cursor-pointer rounded-xl border border-zinc-700 bg-zinc-950 p-2.5 text-zinc-400 hover:border-amber-500/60 hover:text-amber-300">
                <ImagePlus className="h-4 w-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImagePick(e.target.files?.[0])}
                />
              </label>
              <textarea
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="输入测试消息（Enter 发送，Shift+Enter 换行）..."
                className="flex-1 resize-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                onClick={() => void handleSend()}
                disabled={!activeRun || streaming}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                发送
              </button>
            </div>
          </div>
        </div>

        {/* Side Parameters */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 lg:col-span-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            采样参数
          </h3>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              System Prompt
            </label>
            <textarea
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-2.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs text-zinc-300">
              <span>Temperature</span>
              <span className="font-mono text-amber-300">{temperature}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-300">
              Max Tokens
            </label>
            <input
              type="number"
              min={64}
              max={16384}
              value={maxTokens}
              onChange={(e) => setMaxTokens(Number(e.target.value))}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
            />
          </div>
        </div>
      </div>

      {snippetsOpen && (
        <ClientSnippets
          run={activeRun}
          localMcpUrl={localMcpUrl}
          onClose={() => setSnippetsOpen(false)}
        />
      )}
    </div>
  );
}
