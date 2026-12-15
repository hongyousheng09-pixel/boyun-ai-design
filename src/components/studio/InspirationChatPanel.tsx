import React, { useState } from 'react';
import { Sparkles, Send, ArrowRight, Copy, Check, Lightbulb } from 'lucide-react';
import type { DesignTask } from '../../types';
import { api } from '../../api';

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  suggestedPrompt?: string;
  meta?: string;
}

interface InspirationChatPanelProps {
  task: DesignTask;
  onApplyPrompt: (prompt: string) => void;
  onAiCallCompleted?: () => void;
  onNotify: (msg: string) => void;
}

const buildSmartReply = (query: string, task: DesignTask): { content: string; suggestedPrompt: string } => {
  const q = query.toLowerCase();
  if (q.includes('品类') || q.includes('年轻') || q.includes('拓展') || q.includes('衍生')) {
    return {
      content: `围绕「${task.artifactName}（${task.dynasty}）」可延展 3 个适合年轻消费群体的高频文创方向：\n\n1. **案头解压磁吸摆件 / 香插**：提取核心纹样做多层浮雕冷珐琅，兼具冰箱贴与线香底座双功能（客单价 49–79 元）；\n2. **日常轻量化穿戴配饰**：微缩纹样做哑光古金胸针 / 手机背夹吊坠，克制去繁复，通勤百搭；\n3. **节气伴手礼盒联名**：特种压纹纸 + 哑光烫金题字，适合博物馆文创店及企业伴手礼。`,
      suggestedPrompt: `${task.dynasty}${task.artifactName}灵感轻量化案头文创，提取核心纹样做多层金属浮雕与半透冷珐琅，搭配哑光古金描边，极简现代东方美学，高级暖米白棚拍，柔和漫反射光影`,
    };
  }
  if (q.includes('配色') || q.includes('材质') || q.includes('工艺')) {
    return {
      content: `针对「${task.title}」的材质与配色工艺建议：\n\n· **主色基调**：以文物原色为主视觉，降低 10% 饱和度更耐看（当前材质方向：${task.materials.join('、')}）；\n· **金属收边**：建议 1.5–1.8mm 仿古哑光金电镀边框，避开高反光镜面金带来的廉价感；\n· **层次表现**：采用「底层金属压铸 + 表层半透冷珐琅滴胶」形成温润玉质感，保留阴影微浮雕。`,
      suggestedPrompt: `${task.artifactName}文创产品精细材质表现，${task.materials.join('、')}，半透明玉质釉面微光泽，1.8mm 仿古哑光拉丝金描边，微距质感细节，博物馆展柜柔光布光`,
    };
  }
  if (q.includes('英文') || q.includes('提示词') || q.includes('prompt')) {
    return {
      content: `已将当前「${task.title}」的设计要点转译为高精度中英双语出图提示词，可直接导入 Liblib / 即梦 / 豆包生成概念稿：`,
      suggestedPrompt: `Museum cultural creative product inspired by ${task.dynasty} ${task.artifactName}, ${task.category}, crafted in ${task.materials.join(', ')}, refined relief motif, translucent celadon glaze with matte antique gold trim, minimalist editorial studio photography, soft diffused lighting, clean warm ivory backdrop, ultra detailed`,
    };
  }
  return {
    content: `关于「${task.museum} · ${task.artifactName}」的文化寓意与造型转译建议：\n\n· **文化内核**：提取${task.dynasty}器物最具辨识度的几何轮廓与礼器秩序感，赋予「器以载道、雅致入微」的当代生活情绪价值；\n· **视觉锚点**：保留核心纹样对称比例，将立面弧度转译为平面浮雕层级，便于后续在 Illustrator 精修线稿及 Photoshop 分层调色；\n· **适用卖点文案**：「把${task.dynasty}风雅置于掌心，一器两用，静享宋韵日常」。`,
    suggestedPrompt: `${task.museum}馆藏${task.artifactName}灵感文创，${task.category}，完整保留核心纹样对称比例，${task.materials.join('、')}，东方宋韵克制美学，高端文创产品摄影，暖光纯净底色`,
  };
};

export const InspirationChatPanel: React.FC<InspirationChatPanelProps> = ({
  task,
  onApplyPrompt,
  onAiCallCompleted,
  onNotify,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content: `你好，我是博韵创意灵感助手（ChatGPT）。已自动载入当前项目上下文：\n· 馆藏原型：${task.museum} · ${task.artifactName}（${task.dynasty}）\n· 品类与材质：${task.category} / ${task.materials.join('、')}\n\n你可以直接提问文化寓意、衍生品类、配色工艺或让我帮你写高精度出图提示词。`,
    },
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const quickPrompts = [
    '提炼文物文化寓意与卖点文案',
    '拓展 3 款面向年轻人的文创品类',
    '拆解材质工艺与高级感配色方案',
    '转译为高精度双语出图提示词',
  ];

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || thinking) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setThinking(true);
    try {
      const res = await api.aiChat({
        taskId: task.id,
        taskTitle: task.title,
        museum: task.museum,
        artifactName: task.artifactName,
        dynasty: task.dynasty,
        category: task.category,
        modelId: 'chatgpt',
        messages: nextHistory
          .filter((m) => m.id !== 'welcome')
          .map((m) => ({ role: m.role, content: m.content })),
      });
      const promptMatch = /提示词[：:]\s*([^\n]+)/.exec(res.reply);
      const suggestedPrompt = promptMatch?.[1]?.trim();
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          suggestedPrompt,
          meta: `${res.executionMode === 'live' ? '云端实时模型' : '本地文创策略引擎'} · ${res.latencyMs}ms`,
        },
      ]);
      onAiCallCompleted?.();
    } catch (err) {
      const fallback = buildSmartReply(clean, task);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: `${fallback.content}\n\n（后端提示：${err instanceof Error ? err.message : '网络异常'}）`,
          suggestedPrompt: fallback.suggestedPrompt,
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  return (
    <div className="flex-1 bg-studio-grid p-6 overflow-y-auto flex justify-center">
      <div className="w-full max-w-[1280px] studio-card rounded-[22px] flex flex-col overflow-hidden min-h-[580px] h-[calc(100vh-150px)]">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-black/[0.06] flex items-center justify-between bg-[#FAFBFD]">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-[#108962] text-white text-[11px] font-semibold flex items-center justify-center">
              GPT
            </span>
            <div>
              <div className="text-xs font-semibold text-[#111318]">
                AI 创意灵感与文化寓意助手
              </div>
              <div className="text-[11px] text-[#868C98]">
                已关联：{task.museum} · {task.artifactName}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setMessages((prev) => prev.slice(0, 1));
                  onNotify('已清空对话历史');
                }}
                className="text-[11px] text-[#7A756D] hover:text-[#B91C1C] px-2.5 py-1 rounded-lg hover:bg-[#FEF2F2] cursor-pointer transition-colors"
              >
                清空对话
              </button>
            )}
            <span className="text-[11px] text-[#108962] bg-[#ECFDF5] px-2.5 py-1 rounded-full font-medium">
              ChatGPT · 创意发散
            </span>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-[#111318] text-white'
                    : 'bg-[#F7F8FA] text-[#111318] border border-black/[0.05]'
                }`}
              >
                <div>{m.content}</div>
                {m.suggestedPrompt && (
                  <div className="mt-3 p-3 rounded-xl bg-white border border-black/[0.08] space-y-2">
                    <div className="text-[10px] font-semibold text-[#0F5F5B] flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> 推荐出图提示词
                    </div>
                    <div className="text-[11px] text-[#525866] leading-relaxed">
                      {m.suggestedPrompt}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onApplyPrompt(m.suggestedPrompt!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-[11px] font-medium cursor-pointer transition-colors"
                      >
                        填入提示词并去生图 <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(m.suggestedPrompt!);
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId(null), 1500);
                          onNotify('已复制推荐提示词');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-black/[0.1] text-[#525866] hover:text-[#111318] text-[11px] cursor-pointer"
                      >
                        {copiedId === m.id ? (
                          <>
                            <Check className="w-3 h-3 text-[#0F5F5B]" /> 已复制
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> 复制
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {thinking && (
            <div className="flex justify-start">
              <div className="px-4 py-2.5 rounded-2xl bg-[#F7F8FA] text-xs text-[#868C98] animate-pulse">
                ChatGPT 正在结合文物资料构思方案...
              </div>
            </div>
          )}
        </div>

        {/* Quick Chips + Input Bar */}
        <div className="p-4 border-t border-black/[0.06] bg-[#FAFBFD] space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5 text-[#A97C36] shrink-0" />
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => sendMessage(qp)}
                className="px-2.5 py-1 rounded-full bg-white border border-black/[0.08] hover:border-[#0F5F5B]/50 hover:text-[#0F5F5B] text-[11px] text-[#525866] cursor-pointer transition-colors"
              >
                {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入你想发散的方向，例如：如果做成七夕礼盒怎么结合这件文物的纹样？"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
            />
            <button
              type="submit"
              disabled={thinking || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#111318] hover:bg-[#0F5F5B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              发送
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
