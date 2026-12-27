// AI 圓桌會議室 v2.0 - 通用型 AI 平台目錄與角色人設庫 (providers.js)
// 使用者可從內建主流平台自由挑選任意組合，或自行新增任何網頁版 AI 聊天室

window.AI_PROVIDER_CATALOG = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    vendor: 'OpenAI',
    url: 'https://chatgpt.com/',
    loginUrl: 'https://chatgpt.com/auth/login',
    newChatUrl: 'https://chatgpt.com/',
    matchHosts: ['chatgpt.com', 'chat.openai.com'],
    color: '#10b981',
    desc: 'OpenAI 官方網頁版'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    vendor: 'Google',
    url: 'https://gemini.google.com/app',
    loginUrl: 'https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fgemini.google.com%2Fapp',
    newChatUrl: 'https://gemini.google.com/app',
    matchHosts: ['gemini.google.com'],
    color: '#a855f7',
    desc: 'Google Gemini 網頁版'
  },
  {
    id: 'claude',
    name: 'Claude',
    vendor: 'Anthropic',
    url: 'https://claude.ai/new',
    loginUrl: 'https://claude.ai/login',
    newChatUrl: 'https://claude.ai/new',
    matchHosts: ['claude.ai'],
    color: '#f97316',
    desc: 'Anthropic Claude 網頁版'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    vendor: '深度求索',
    url: 'https://chat.deepseek.com/',
    loginUrl: 'https://chat.deepseek.com/sign_in',
    newChatUrl: 'https://chat.deepseek.com/',
    matchHosts: ['chat.deepseek.com'],
    color: '#3b82f6',
    desc: 'DeepSeek 官方對話網頁'
  },
  {
    id: 'grok',
    name: 'Grok',
    vendor: 'xAI',
    url: 'https://grok.com/',
    loginUrl: 'https://grok.com/',
    newChatUrl: 'https://grok.com/',
    matchHosts: ['grok.com'],
    color: '#e2e8f0',
    desc: 'xAI Grok 網頁版'
  },
  {
    id: 'muse',
    name: 'Meta Muse',
    vendor: 'Meta',
    url: 'https://muse.ai/',
    loginUrl: 'https://muse.ai/',
    newChatUrl: 'https://muse.ai/',
    matchHosts: ['muse.ai'],
    color: '#38bdf8',
    desc: 'Meta Muse 個人 AI 網頁版'
  },
  {
    id: 'meta_ai',
    name: 'Meta AI',
    vendor: 'Meta',
    url: 'https://www.meta.ai/',
    loginUrl: 'https://www.meta.ai/',
    newChatUrl: 'https://www.meta.ai/',
    matchHosts: ['meta.ai'],
    color: '#0ea5e9',
    desc: 'Meta AI 聊天室'
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    vendor: 'Perplexity AI',
    url: 'https://www.perplexity.ai/',
    loginUrl: 'https://www.perplexity.ai/',
    newChatUrl: 'https://www.perplexity.ai/',
    matchHosts: ['perplexity.ai'],
    color: '#2dd4bf',
    desc: 'AI 聯網搜尋與問答'
  },
  {
    id: 'copilot',
    name: 'Microsoft Copilot',
    vendor: 'Microsoft',
    url: 'https://copilot.microsoft.com/',
    loginUrl: 'https://copilot.microsoft.com/',
    newChatUrl: 'https://copilot.microsoft.com/',
    matchHosts: ['copilot.microsoft.com'],
    color: '#60a5fa',
    desc: '微軟 Copilot 網頁版'
  },
  {
    id: 'qwen',
    name: 'Qwen (通義千問)',
    vendor: 'Alibaba',
    url: 'https://chat.qwen.ai/',
    loginUrl: 'https://chat.qwen.ai/',
    newChatUrl: 'https://chat.qwen.ai/',
    matchHosts: ['chat.qwen.ai', 'tongyi.aliyun.com', 'qianwen.com'],
    color: '#818cf8',
    desc: 'Qwen Chat 國際/網頁版'
  },
  {
    id: 'kimi',
    name: 'Kimi',
    vendor: '月之暗面',
    url: 'https://kimi.moonshot.cn/',
    loginUrl: 'https://kimi.moonshot.cn/',
    newChatUrl: 'https://kimi.moonshot.cn/',
    matchHosts: ['kimi.moonshot.cn', 'kimi.com'],
    color: '#f43f5e',
    desc: 'Kimi 長文本智慧助手'
  },
  {
    id: 'mistral',
    name: 'Mistral Le Chat',
    vendor: 'Mistral AI',
    url: 'https://chat.mistral.ai/chat',
    loginUrl: 'https://chat.mistral.ai/',
    newChatUrl: 'https://chat.mistral.ai/chat',
    matchHosts: ['chat.mistral.ai'],
    color: '#fb923c',
    desc: 'Mistral 官方聊天室'
  },
  {
    id: 'poe',
    name: 'Poe',
    vendor: 'Quora',
    url: 'https://poe.com/',
    loginUrl: 'https://poe.com/login',
    newChatUrl: 'https://poe.com/',
    matchHosts: ['poe.com'],
    color: '#c084fc',
    desc: '多模型聚合平台網頁版'
  }
];

window.PERSONA_PRESETS = [
  {
    id: 'neutral',
    label: '⚖️ 中立客觀專家（預設）',
    prompt: ''
  },
  {
    id: 'optimist',
    label: '🚀 突破與機會派',
    prompt: '請扮演【突破與機會派】：專注挖掘創新潛力、新興機會與大膽可行的突破方案，用具體案例支撐正向價值。'
  },
  {
    id: 'critic',
    label: '🔍 魔鬼代言人（挑錯與風險）',
    prompt: '請扮演【魔鬼代言人／挑錯官】：嚴格審視邏輯漏洞、潛在風險、隱藏成本與極端反例，挑戰所有過度樂觀的假設。'
  },
  {
    id: 'pragmatist',
    label: '🛠️ 實務架構與落地派',
    prompt: '請扮演【實務架構與執行派】：聚焦技術與現實限制、落地執行步驟、資源取捨與可行性，拒絕空泛理論。'
  },
  {
    id: 'business',
    label: '📊 商業與 ROI 分析師',
    prompt: '請扮演【商業與投資回報分析師】：從成本效益（ROI）、市場競爭、變現能力與長期護城河角度切入評估。'
  },
  {
    id: 'user_advocate',
    label: '👤 終端用戶體驗代表',
    prompt: '請扮演【終端使用者代表】：站在一般用戶的直覺、學習門檻、真實痛點與體驗流暢度立場提出質疑與建議。'
  },
  {
    id: 'custom',
    label: '✍️ 自訂角色人設...',
    prompt: ''
  }
];
