// AI 圓桌會議室 v2.0 - Content Bridge (通用型跨平台 DOM 自動化、登入狀態偵測與智慧擷取引擎)
// 原生支援 ChatGPT、Gemini、Claude、DeepSeek、Grok、Meta Muse、Meta AI、Perplexity、Copilot、Qwen、Kimi、Mistral、Poe 及任意自訂 AI 聊天網頁

(function () {
  if (window.__AI_ROUNDTABLE_BRIDGE_V2_1__) {
    return;
  }
  window.__AI_ROUNDTABLE_BRIDGE_V2_1__ = true;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  let activeSession = null;
  let calibrationCleanup = null;

  function detectPlatform() {
    const host = (location.hostname || '').toLowerCase();
    if (host.includes('chatgpt.com') || host.includes('openai.com')) return 'chatgpt';
    if (host.includes('gemini.google.com')) return 'gemini';
    if (host.includes('claude.ai')) return 'claude';
    if (host.includes('deepseek.com')) return 'deepseek';
    if (host.includes('grok.com')) return 'grok';
    if (host.includes('muse.ai')) return 'muse';
    if (host.includes('meta.ai')) return 'meta_ai';
    if (host.includes('perplexity.ai')) return 'perplexity';
    if (host.includes('copilot.microsoft.com')) return 'copilot';
    if (host.includes('qwen.ai') || host.includes('qianwen.com') || host.includes('tongyi.aliyun.com')) return 'qwen';
    if (host.includes('moonshot.cn') || host.includes('kimi.com')) return 'kimi';
    if (host.includes('mistral.ai')) return 'mistral';
    if (host.includes('poe.com')) return 'poe';
    return 'generic';
  }

  function isVisible(el) {
    if (!el || !(el instanceof Element)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  }

  function normalizeText(str) {
    return (str || '').replace(/\s+/g, ' ').trim();
  }

  // ==================== 登入狀態智慧偵測 ====================
  function detectAuthStatus(inputEl) {
    const host = (location.hostname || '').toLowerCase();
    const path = (location.pathname || '').toLowerCase();

    // OAuth / 獨立登入網域或明確登入路由
    const isAuthDomain =
      host.includes('accounts.google.com') ||
      host.includes('auth.openai.com') ||
      host.includes('auth0.com') ||
      host.includes('login.live.com') ||
      host.includes('login.microsoftonline.com') ||
      host.includes('appleid.apple.com') ||
      (host.includes('facebook.com') && path.includes('login'));

    const isAuthPath =
      /\/(login|signin|sign_in|sign-in|auth|oauth|sso)(\/|$|\?)/i.test(path);

    if (isAuthDomain || (isAuthPath && !inputEl)) {
      return 'login_required';
    }

    // 檢查畫面上是否有明顯的「登入 / Sign in / 密碼輸入框」元件
    const hasPasswordOrEmailInput = Array.from(
      document.querySelectorAll('input[type="password"], input[type="email"], input[name="username"]')
    ).some(isVisible);

    const loginBtnRegex = /^(log\s*in|sign\s*in|登入|登录|以\s*google\s*繼續|continue\s+with\s+google|เข้าสู่ระบบ)$/i;
    const hasVisibleLoginButton = Array.from(
      document.querySelectorAll('a, button, div[role="button"], span[role="button"]')
    ).some((el) => {
      if (!isVisible(el)) return false;
      const txt = normalizeText(el.textContent);
      const aria = normalizeText(el.getAttribute('aria-label') || '');
      return loginBtnRegex.test(txt) || loginBtnRegex.test(aria);
    });

    if (!inputEl) {
      if (hasPasswordOrEmailInput || hasVisibleLoginButton || isAuthPath) {
        return 'login_required';
      }
      return 'needs_calibration';
    }

    // 若已有可用輸入框，但右上角或頂部仍有明顯的「登入 / Log in」按鈕，提示為訪客模式（可用但建議登入正式帳號）
    if (hasVisibleLoginButton) {
      return 'ready_guest';
    }

    return 'ready';
  }

  // ==================== 清理擷取文字 ====================
  function extractCleanText(rootEl) {
    if (!rootEl) return '';
    const clone = rootEl.cloneNode(true);
    const junkSelectors = [
      'script',
      'style',
      'svg',
      'button',
      '[role="button"]',
      'nav',
      'header',
      'footer',
      '[aria-hidden="true"]',
      '.sr-only',
      '.visually-hidden',
      'mat-icon',
      'code-block-header',
      '.code-block-decoration'
    ];
    junkSelectors.forEach((sel) => {
      clone.querySelectorAll(sel).forEach((n) => n.remove());
    });

    clone.querySelectorAll('p, div, li, h1, h2, h3, h4, pre, blockquote, tr, br').forEach((el) => {
      if (el.tagName === 'BR') {
        el.replaceWith('\n');
      } else {
        el.append('\n');
      }
    });

    let text = (clone.textContent || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    text = text
      .replace(/^(ChatGPT|Gemini|Claude|DeepSeek|Grok|Muse|Copilot|Perplexity|Kimi|Qwen)\s*(said|說|说)\s*[:：]?\s*/i, '')
      .trim();

    return text;
  }

  function isTransientThinkingText(text) {
    const clean = normalizeText(text).toLowerCase();
    if (!clean) return true;
    if (clean.length > 100) return false;
    const patterns = [
      /^thinking\.{0,3}$/i,
      /^thought\s+for\s+\d+\s*s(econds)?\.{0,3}$/i,
      /^reasoning\.{0,3}$/i,
      /^searching(\s+the\s+web)?\.{0,3}$/i,
      /^generating\.{0,3}$/i,
      /^just\s+a\s+(second|moment)\.{0,3}$/i,
      /^思考中[。\.…]*$/,
      /^深度思考中[。\.…]*$/,
      /^正在(思考|搜尋|搜索|生成|處理|分析|聯網).*$/,
      /^請稍候[。\.…]*$/
    ];
    return patterns.some((re) => re.test(clean));
  }

  // ==================== 1. 尋找各平台聊天輸入框 ====================
  function findInputElement(customConfig) {
    if (customConfig && customConfig.inputSelector) {
      try {
        const customEl = document.querySelector(customConfig.inputSelector);
        if (customEl && isVisible(customEl)) return customEl;
      } catch (_) {}
    }

    const platform = detectPlatform();
    const candidateSelectors = [];

    if (platform === 'chatgpt') {
      candidateSelectors.push(
        '#prompt-textarea',
        'div.ProseMirror[contenteditable="true"]',
        'textarea[name="prompt-textarea"]'
      );
    } else if (platform === 'gemini') {
      candidateSelectors.push(
        'rich-textarea .ql-editor[contenteditable="true"]',
        '.ql-editor[contenteditable="true"]',
        'rich-textarea [contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]'
      );
    } else if (platform === 'claude') {
      candidateSelectors.push(
        'fieldset div.ProseMirror[contenteditable="true"]',
        'div.ProseMirror[contenteditable="true"]',
        'div[contenteditable="true"][aria-label*="Write" i]'
      );
    } else if (platform === 'deepseek') {
      candidateSelectors.push(
        'textarea#chat-input',
        'textarea[placeholder]'
      );
    } else if (platform === 'perplexity') {
      candidateSelectors.push(
        '#ask-input',
        'textarea[placeholder]',
        'div[contenteditable="true"]'
      );
    } else if (platform === 'copilot') {
      candidateSelectors.push(
        'textarea#userInput',
        'textarea[placeholder]'
      );
    } else if (platform === 'muse' || platform === 'meta_ai') {
      candidateSelectors.push(
        'div[data-lexical-editor="true"][contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"]',
        'textarea[placeholder]'
      );
    } else if (platform === 'poe') {
      candidateSelectors.push(
        'textarea[class*="GrowingTextArea"]',
        'textarea'
      );
    } else if (platform === 'kimi' || platform === 'qwen' || platform === 'grok' || platform === 'mistral') {
      candidateSelectors.push(
        'div.chat-input-editor[contenteditable="true"]',
        'textarea#chat-input',
        'div[role="textbox"][contenteditable="true"]',
        'div.ProseMirror[contenteditable="true"]',
        'textarea[placeholder]'
      );
    }

    // 通用後備選擇器（排除搜尋框、登入帳號密碼框）
    candidateSelectors.push(
      '#prompt-textarea',
      'textarea#chat-input',
      '#ask-input',
      'div[data-lexical-editor="true"][contenteditable="true"]',
      'div.ProseMirror[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]',
      'div[contenteditable="true"]',
      'textarea:not([readonly]):not([disabled])'
    );

    for (const sel of candidateSelectors) {
      try {
        const matches = Array.from(document.querySelectorAll(sel)).filter((el) => {
          if (!isVisible(el)) return false;
          if (el.getAttribute('aria-disabled') === 'true') return false;
          return true;
        });
        if (matches.length > 0) {
          matches.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
          return matches[0];
        }
      } catch (_) {}
    }
    return null;
  }

  function getInputCurrentText(inputEl) {
    if (!inputEl) return '';
    if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
      return inputEl.value || '';
    }
    return inputEl.innerText || inputEl.textContent || '';
  }

  // ==================== 2. 寫入文字至富文本 / React 輸入框 ====================
  async function insertTextIntoEditor(inputEl, text) {
    inputEl.scrollIntoView({ block: 'center', behavior: 'instant' });
    inputEl.focus();
    inputEl.click();
    await sleep(60);

    if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
      const proto =
        inputEl.tagName === 'TEXTAREA'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) {
        nativeSetter.call(inputEl, '');
      } else {
        inputEl.value = '';
      }
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));

      if (nativeSetter) {
        nativeSetter.call(inputEl, text);
      } else {
        inputEl.value = text;
      }
      inputEl.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text
        })
      );
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    inputEl.focus();
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(inputEl);
      sel.removeAllRanges();
      sel.addRange(range);
      if (normalizeText(getInputCurrentText(inputEl)).length > 0) {
        document.execCommand('delete', false, null);
        await sleep(50);
      }
    }

    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      inputEl.dispatchEvent(pasteEvent);
    } catch (_) {}

    await sleep(100);
    if (normalizeText(getInputCurrentText(inputEl)).length >= Math.min(8, normalizeText(text).length)) {
      return;
    }

    inputEl.focus();
    try {
      document.execCommand('insertText', false, text);
    } catch (_) {}

    await sleep(90);
    if (normalizeText(getInputCurrentText(inputEl)).length >= Math.min(8, normalizeText(text).length)) {
      return;
    }

    inputEl.innerHTML = '';
    text.split('\n').forEach((line) => {
      const p = document.createElement('p');
      p.textContent = line || '\u200B';
      inputEl.appendChild(p);
    });
    inputEl.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: text
      })
    );
  }

  // ==================== 2.5 跨平台免對話框自動上載 .md / .txt 檔案 ====================
  function isImageOnlyAccept(acceptStr) {
    if (!acceptStr) return false;
    const lower = acceptStr.toLowerCase().trim();
    if (!lower || lower.includes('*/*') || lower.includes('text/') || lower.includes('.md') || lower.includes('.txt') || lower.includes('.pdf')) {
      return false;
    }
    // 若僅允許 image/*、video/*、audio/*，則不可用來上傳 .md 文字檔
    const parts = lower.split(',').map((s) => s.trim());
    return parts.every(
      (p) =>
        p.startsWith('image/') ||
        p.startsWith('video/') ||
        p.startsWith('audio/') ||
        /^\.(png|jpe?g|gif|webp|bmp|svg|mp4|mp3|wav)$/.test(p)
    );
  }

  function findBestFileInput(inputEl) {
    const allInputs = Array.from(document.querySelectorAll('input[type="file"]:not([disabled])')).filter(
      (el) => !isImageOnlyAccept(el.getAttribute('accept'))
    );
    if (allInputs.length === 0) return null;

    // 優先選擇與聊天輸入框同一個表單或鄰近容器內的 input[type="file"]
    let container = inputEl?.closest('form, fieldset') || inputEl?.parentElement;
    for (let d = 0; d < 6 && container && container !== document.body; d++) {
      const localMatch = allInputs.find((fi) => container.contains(fi));
      if (localMatch) return localMatch;
      container = container.parentElement;
    }
    return allInputs[allInputs.length - 1];
  }

  function getComposerContainer(inputEl) {
    return (
      inputEl?.closest('form, fieldset') ||
      inputEl?.parentElement?.parentElement?.parentElement ||
      inputEl?.parentElement ||
      document.body
    );
  }

  function isComposerUploading(composerRoot) {
    if (!composerRoot) return false;
    const busySelectors = [
      '[role="progressbar"]',
      '[aria-busy="true"]',
      'mat-progress-spinner',
      'mat-spinner',
      '.animate-spin'
    ];
    for (const sel of busySelectors) {
      try {
        const found = Array.from(composerRoot.querySelectorAll(sel)).some(isVisible);
        if (found) return true;
      } catch (_) {}
    }
    return false;
  }

  async function attachFileToComposer(inputEl, fileAttachment) {
    if (!fileAttachment || !fileAttachment.content) {
      return { attached: false, reason: '無檔案內容' };
    }

    const fileName = fileAttachment.name || 'roundtable_context.md';
    // 使用 text/plain 相容性最高，可同時通過 text/*、text/plain 及 .md/.txt 副檔名白名單檢查
    const mimeType = fileAttachment.mimeType || 'text/plain';
    const fileObj = new File([fileAttachment.content], fileName, {
      type: mimeType,
      lastModified: Date.now()
    });

    const composerRoot = getComposerContainer(inputEl);
    const beforeSnapshotLen = (composerRoot.innerHTML || '').length;
    const baseNameNoExt = fileName.replace(/\.[^.]+$/, '');

    const hasAttachmentAppeared = () => {
      const currentHtml = composerRoot.innerHTML || '';
      if (composerRoot.textContent && composerRoot.textContent.includes(baseNameNoExt)) {
        return true;
      }
      return Math.abs(currentHtml.length - beforeSnapshotLen) > 120;
    };

    // 策略 1：直接注入現有的 <input type="file">
    const fileInput = findBestFileInput(inputEl);
    if (fileInput) {
      try {
        const dt = new DataTransfer();
        dt.items.add(fileObj);
        const nativeFilesSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'files'
        )?.set;
        if (nativeFilesSetter) {
          nativeFilesSetter.call(fileInput, dt.files);
        } else {
          fileInput.files = dt.files;
        }
        fileInput.dispatchEvent(new Event('input', { bubbles: true }));
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(650);
        if (hasAttachmentAppeared() || isComposerUploading(composerRoot)) {
          return { attached: true, method: 'file_input' };
        }
      } catch (_) {}
    }

    // 策略 2：模擬拖放檔案 (Drag & Drop) 至輸入框與外層 Dropzone
    try {
      const dtDrop = new DataTransfer();
      dtDrop.items.add(fileObj);
      const targets = [inputEl, composerRoot].filter(Boolean);
      for (const target of targets) {
        ['dragenter', 'dragover', 'drop'].forEach((evtName) => {
          const evt = new DragEvent(evtName, {
            bubbles: true,
            cancelable: true,
            dataTransfer: dtDrop
          });
          target.dispatchEvent(evt);
        });
        await sleep(550);
        if (hasAttachmentAppeared() || isComposerUploading(composerRoot)) {
          return { attached: true, method: 'drag_drop' };
        }
      }
    } catch (_) {}

    // 策略 3：模擬剪貼簿貼上檔案 (Clipboard Paste File)
    try {
      inputEl.focus();
      const dtPaste = new DataTransfer();
      dtPaste.items.add(fileObj);
      const pasteEvt = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dtPaste
      });
      inputEl.dispatchEvent(pasteEvt);
      await sleep(600);
      if (hasAttachmentAppeared() || isComposerUploading(composerRoot)) {
        return { attached: true, method: 'clipboard_paste' };
      }
    } catch (_) {}

    return { attached: false, reason: '此網頁介面未接受自動檔案注入' };
  }

  async function waitForUploadAndSendReady(platform, inputEl, customConfig, maxWaitMs = 12000) {
    const composerRoot = getComposerContainer(inputEl);
    // 先給予至少 900ms 讓前端啟動上傳狀態
    await sleep(900);
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      const uploading = isComposerUploading(composerRoot);
      const sendBtn = findSendButton(platform, inputEl, customConfig);
      if (!uploading && sendBtn) {
        return sendBtn;
      }
      await sleep(350);
    }
    return findSendButton(platform, inputEl, customConfig);
  }

  // ==================== 3. 尋找並點擊「送出」按鈕（含自我修復驗證） ====================
  function findSendButton(platform, inputEl, customConfig) {
    if (customConfig && customConfig.sendSelector) {
      try {
        const customBtn = document.querySelector(customConfig.sendSelector);
        if (customBtn && isVisible(customBtn) && !customBtn.disabled) return customBtn;
      } catch (_) {}
    }

    const selectors = [];
    if (platform === 'chatgpt') {
      selectors.push(
        'button[data-testid="send-button"]',
        'button[aria-label*="Send prompt" i]'
      );
    } else if (platform === 'gemini') {
      selectors.push(
        'button.send-button',
        'button[aria-label*="Send message" i]',
        'button[aria-label*="傳送訊息"]'
      );
    } else if (platform === 'claude') {
      selectors.push(
        'button[aria-label*="Send Message" i]',
        'fieldset button[aria-label*="Send" i]'
      );
    } else if (platform === 'copilot') {
      selectors.push('button[data-testid="submit-button"]', 'button[aria-label*="Submit" i]');
    } else if (platform === 'perplexity') {
      selectors.push('button[aria-label*="Submit" i]');
    }

    selectors.push(
      'button[data-testid*="send" i]',
      'button[data-testid*="submit" i]',
      'button[aria-label*="Send" i]',
      'div[role="button"][aria-label*="Send" i]',
      'button[aria-label*="Submit" i]',
      'button[aria-label*="傳送"]',
      'div[role="button"][aria-label*="傳送"]',
      'button[aria-label*="發送"]',
      'div[role="button"][aria-label*="發送"]',
      'button[aria-label*="发送"]',
      'div[role="button"][aria-label*="发送"]',
      'button[type="submit"]'
    );

    for (const sel of selectors) {
      try {
        const btns = Array.from(document.querySelectorAll(sel)).filter((b) => {
          if (!isVisible(b)) return false;
          if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
          const label = (
            (b.getAttribute('aria-label') || '') +
            ' ' +
            (b.getAttribute('data-testid') || '')
          ).toLowerCase();
          if (
            label.includes('stop') ||
            label.includes('停止') ||
            label.includes('voice') ||
            label.includes('mic') ||
            label.includes('attach') ||
            label.includes('upload')
          ) {
            return false;
          }
          return true;
        });
        if (btns.length > 0) return btns[0];
      } catch (_) {}
    }

    let container = inputEl?.closest('form, fieldset') || inputEl?.parentElement;
    for (let depth = 0; depth < 5 && container && container !== document.body; depth++) {
      const buttons = Array.from(container.querySelectorAll('button, div[role="button"]')).filter(
        (b) => {
          if (!isVisible(b)) return false;
          if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
          const label = (
            (b.getAttribute('aria-label') || '') +
            ' ' +
            (b.textContent || '')
          ).toLowerCase();
          if (
            label.includes('attach') ||
            label.includes('upload') ||
            label.includes('plus') ||
            label.includes('mic') ||
            label.includes('voice') ||
            label.includes('search') ||
            label.includes('think') ||
            label.includes('新增') ||
            label.includes('上傳') ||
            label.includes('語音') ||
            label.includes('模型') ||
            label.includes('model') ||
            label.includes('深度思考') ||
            label.includes('聯網')
          ) {
            return false;
          }
          return b.querySelector('svg') !== null || b.type === 'submit';
        }
      );
      if (buttons.length > 0) {
        buttons.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
        const inputRect = inputEl.getBoundingClientRect();
        const rightCandidates = buttons.filter(
          (b) => b.getBoundingClientRect().right >= inputRect.left + inputRect.width * 0.4
        );
        if (rightCandidates.length > 0) return rightCandidates[0];
      }
      container = container.parentElement;
    }
    return null;
  }

  function triggerHumanClick(el) {
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function triggerEnterKey(inputEl) {
    inputEl.focus();
    const keyOpts = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    };
    inputEl.dispatchEvent(new KeyboardEvent('keydown', keyOpts));
    inputEl.dispatchEvent(new KeyboardEvent('keypress', keyOpts));
    inputEl.dispatchEvent(new KeyboardEvent('keyup', keyOpts));
  }

  function hasInputCleared(inputEl, sentText) {
    const current = normalizeText(getInputCurrentText(inputEl));
    if (current.length === 0) return true;
    const targetPrefix = normalizeText(sentText).slice(0, 30);
    return !current.includes(targetPrefix) && current.length < Math.max(10, sentText.length * 0.2);
  }

  // ==================== 4. 判斷生成中狀態 & 擷取最新 AI 回覆 ====================
  function findStopIndicator(platform) {
    const stopSelectors = [
      'button[data-testid="stop-button"]',
      'button[aria-label*="Stop generating" i]',
      'button[aria-label*="Stop response" i]',
      'button[aria-label*="Stop Response" i]',
      'button[aria-label*="Stop streaming" i]',
      'button[aria-label="Stop" i]',
      'div[role="button"][aria-label*="Stop" i]',
      'button[aria-label*="停止生成"]',
      'button[aria-label*="停止回應"]',
      'button[aria-label*="停止回答"]',
      'button[aria-label="停止"]',
      'div[role="button"][aria-label*="停止"]',
      '.result-streaming',
      '[data-is-streaming="true"]'
    ];
    if (platform === 'gemini') {
      stopSelectors.push('button.stop-button', '.blue-circle.stop-icon');
    }

    for (const sel of stopSelectors) {
      try {
        const matches = Array.from(document.querySelectorAll(sel)).filter(isVisible);
        if (matches.length > 0) return true;
      } catch (_) {}
    }
    return false;
  }

  function getKnownAssistantNodes(platform, customConfig) {
    if (customConfig && customConfig.replySelector) {
      try {
        const nodes = Array.from(document.querySelectorAll(customConfig.replySelector)).filter(isVisible);
        if (nodes.length > 0) return nodes;
      } catch (_) {}
    }

    const selectors = [];
    if (platform === 'chatgpt') {
      selectors.push('[data-message-author-role="assistant"]');
    } else if (platform === 'gemini') {
      selectors.push('model-response message-content', 'message-content', '.model-response-text');
    } else if (platform === 'claude') {
      selectors.push('.font-claude-message', '.font-claude-response');
    } else if (platform === 'deepseek') {
      selectors.push('.ds-markdown');
    } else if (platform === 'copilot') {
      selectors.push('[data-content="ai-message"]');
    } else if (platform === 'perplexity') {
      selectors.push('.prose');
    } else if (platform === 'poe') {
      selectors.push('[class*="Message_botMessageBubble"]');
    } else if (platform === 'muse' || platform === 'meta_ai') {
      selectors.push(
        '[data-message-author-role="assistant"]',
        '[data-testid*="assistant-message" i]',
        '[data-testid*="agent-message" i]',
        '[data-testid*="bot-message" i]'
      );
    }

    selectors.push(
      '[data-message-author-role="assistant"]',
      '[data-message-author-role="model"]',
      '.font-claude-message',
      '.ds-markdown',
      '[data-content="ai-message"]'
    );

    for (const sel of selectors) {
      try {
        const nodes = Array.from(document.querySelectorAll(sel)).filter(isVisible);
        if (nodes.length > 0) return nodes;
      } catch (_) {}
    }
    return [];
  }

  function looksLikeSentPrompt(candidateText, sentPrompt) {
    const a = normalizeText(candidateText);
    const b = normalizeText(sentPrompt);
    if (!a || !b) return false;
    if (a === b) return true;
    const head = b.slice(0, Math.min(70, b.length));
    const tail = b.slice(Math.max(0, b.length - 70));
    if (head.length >= 16 && a.includes(head) && Math.abs(a.length - b.length) < Math.max(80, b.length * 0.28)) {
      return true;
    }
    if (head.length >= 25 && tail.length >= 25 && a.startsWith(head) && a.endsWith(tail)) {
      return true;
    }
    return false;
  }

  function startTrackingSession(sentPrompt, inputEl, customConfig) {
    if (activeSession && activeSession.observer) {
      activeSession.observer.disconnect();
    }

    const platform = detectPlatform();
    const knownBefore = getKnownAssistantNodes(platform, customConfig);
    const lastKnownTextBefore =
      knownBefore.length > 0 ? extractCleanText(knownBefore[knownBefore.length - 1]) : '';

    const preExistingBlocks = new Set();
    const preExistingTextCheck = [];
    document
      .querySelectorAll('p, li, pre, article, section, message-content, [role="article"], [role="listitem"], div')
      .forEach((el) => {
        preExistingBlocks.add(el);
        if (
          (el.tagName === 'P' || el.tagName === 'ARTICLE' || el.getAttribute('role') === 'listitem') &&
          isVisible(el) &&
          normalizeText(el.textContent).length > 12
        ) {
          preExistingTextCheck.push(el);
        }
      });

    const mutatedNodes = new Set();
    const inputContainer =
      inputEl?.closest('form, fieldset') || inputEl?.parentElement?.parentElement || inputEl;

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target.parentElement) {
          mutatedNodes.add(m.target.parentElement);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => {
            if (n instanceof Element) {
              mutatedNodes.add(n);
            } else if (n.parentElement) {
              mutatedNodes.add(n.parentElement);
            }
          });
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    activeSession = {
      platform,
      sentPrompt,
      sendTime: Date.now(),
      inputEl,
      inputContainer,
      knownCountBefore: knownBefore.length,
      lastKnownTextBefore,
      preExistingBlocks,
      preExistingTextCheck: preExistingTextCheck.slice(-30),
      mutatedNodes,
      observer
    };
  }

  function extractViaMutationDiff(session) {
    const { sentPrompt, inputEl, inputContainer, preExistingBlocks, preExistingTextCheck, mutatedNodes } =
      session;
    if (!mutatedNodes || mutatedNodes.size === 0) return '';

    const activeElements = [];
    mutatedNodes.forEach((el) => {
      if (!el || !el.isConnected) return;
      if (!isVisible(el)) return;
      if (inputEl && (el === inputEl || inputEl.contains(el) || el.contains(inputEl))) return;
      if (inputContainer && inputContainer.contains(el)) return;
      if (el.closest('nav, aside, header, [role="navigation"], #ai-rt-calibration-banner')) return;
      activeElements.push(el);
    });

    if (activeElements.length === 0) return '';

    const userPromptRoots = [];
    for (const el of activeElements) {
      if (preExistingBlocks.has(el)) continue;
      const txt = extractCleanText(el);
      if (looksLikeSentPrompt(txt, sentPrompt)) {
        userPromptRoots.push(el);
      }
    }

    const candidateRoots = new Set();

    for (const el of activeElements) {
      const rawTxt = extractCleanText(el);
      if (!rawTxt || looksLikeSentPrompt(rawTxt, sentPrompt) || isTransientThinkingText(rawTxt)) {
        continue;
      }
      if (userPromptRoots.some((u) => u.contains(el))) continue;

      let curr = el;
      let best = preExistingBlocks.has(el) ? null : el;

      while (curr.parentElement && curr.parentElement !== document.body) {
        const parent = curr.parentElement;
        if (parent.matches('main, [role="main"], body, html')) break;
        if (inputEl && parent.contains(inputEl)) break;
        if (inputContainer && parent.contains(inputContainer)) break;
        if (userPromptRoots.some((u) => parent.contains(u))) break;
        if (preExistingTextCheck.some((oldEl) => oldEl.isConnected && parent.contains(oldEl))) break;

        const parentTxt = extractCleanText(parent);
        if (looksLikeSentPrompt(parentTxt, sentPrompt)) break;

        best = parent;
        curr = parent;
      }

      if (best && isVisible(best)) {
        candidateRoots.add(best);
      }
    }

    if (candidateRoots.size === 0) return '';

    const rootsArray = Array.from(candidateRoots);
    const topRoots = rootsArray.filter(
      (node) => !rootsArray.some((other) => other !== node && other.contains(node))
    );

    topRoots.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);

    const pieces = [];
    for (const root of topRoots) {
      const txt = extractCleanText(root);
      if (!txt || looksLikeSentPrompt(txt, sentPrompt) || isTransientThinkingText(txt)) continue;
      pieces.push(txt);
    }

    return pieces.join('\n\n').trim();
  }

  function extractLatestReply(customConfig) {
    const platform = activeSession ? activeSession.platform : detectPlatform();

    if (activeSession) {
      const knownNow = getKnownAssistantNodes(platform, customConfig);
      if (knownNow.length > activeSession.knownCountBefore) {
        const newNodes = knownNow.slice(activeSession.knownCountBefore);
        const texts = newNodes
          .map((n) => extractCleanText(n))
          .filter(
            (t) => t && !looksLikeSentPrompt(t, activeSession.sentPrompt) && !isTransientThinkingText(t)
          );
        if (texts.length > 0) {
          return texts.join('\n\n').trim();
        }
      } else if (knownNow.length > 0 && knownNow.length === activeSession.knownCountBefore) {
        const latestText = extractCleanText(knownNow[knownNow.length - 1]);
        if (
          latestText &&
          latestText !== activeSession.lastKnownTextBefore &&
          !looksLikeSentPrompt(latestText, activeSession.sentPrompt) &&
          !isTransientThinkingText(latestText)
        ) {
          return latestText;
        }
      }

      const diffText = extractViaMutationDiff(activeSession);
      if (diffText) return diffText;
    }

    return '';
  }

  // 強制立即抓取畫面上最後一則可見的 AI 回覆（供「📥 立即抓取」救援按鈕使用）
  function forceGrabAnyLatestReply(customConfig) {
    const tracked = extractLatestReply(customConfig);
    if (tracked) return tracked;

    const platform = detectPlatform();
    const known = getKnownAssistantNodes(platform, customConfig);
    if (known.length > 0) {
      return extractCleanText(known[known.length - 1]);
    }

    // 通用救援：取頁面上最後一個大型 markdown / prose 段落區塊
    const fallbacks = Array.from(
      document.querySelectorAll('.markdown, .prose, .markdown-body, message-content, article')
    ).filter(isVisible);
    if (fallbacks.length > 0) {
      return extractCleanText(fallbacks[fallbacks.length - 1]);
    }
    return '';
  }

  // ==================== 5. 互動式「點選校正」元素選擇器 ====================
  function buildResilientSelector(el, mode) {
    if (!el || !(el instanceof Element)) return '';

    if (mode === 'input') {
      if (el.id && !/\d{4,}/.test(el.id)) return `#${CSS.escape(el.id)}`;
      if (el.getAttribute('data-lexical-editor') === 'true') {
        return `${el.tagName.toLowerCase()}[data-lexical-editor="true"][contenteditable="true"]`;
      }
      if (el.getAttribute('data-testid')) {
        return `${el.tagName.toLowerCase()}[data-testid="${CSS.escape(el.getAttribute('data-testid'))}"]`;
      }
      if (el.getAttribute('role') === 'textbox' && el.getAttribute('contenteditable') === 'true') {
        return `${el.tagName.toLowerCase()}[role="textbox"][contenteditable="true"]`;
      }
      if (el.getAttribute('contenteditable') === 'true') {
        return `${el.tagName.toLowerCase()}[contenteditable="true"]`;
      }
      if (el.tagName === 'TEXTAREA') return 'textarea';
    }

    if (el.getAttribute('data-message-author-role')) {
      return `[data-message-author-role="${CSS.escape(el.getAttribute('data-message-author-role'))}"]`;
    }
    if (el.getAttribute('data-content')) {
      return `[data-content="${CSS.escape(el.getAttribute('data-content'))}"]`;
    }
    if (el.getAttribute('data-testid') && !/\d{3,}/.test(el.getAttribute('data-testid'))) {
      return `[data-testid="${CSS.escape(el.getAttribute('data-testid'))}"]`;
    }
    const tag = el.tagName.toLowerCase();
    if (tag.includes('-')) return tag;

    const classes = Array.from(el.classList).filter(
      (c) => c.length > 1 && !/^hover|^focus|^active/.test(c)
    );
    if (classes.length > 0) {
      const topClasses = classes.slice(0, 3).map((c) => `.${CSS.escape(c)}`).join('');
      return `${tag}${topClasses}`;
    }
    if (el.getAttribute('role')) {
      return `${tag}[role="${CSS.escape(el.getAttribute('role'))}"]`;
    }
    return tag;
  }

  function startInteractiveCalibration(calibKey) {
    if (calibrationCleanup) calibrationCleanup();

    let step = 1;
    let currentTarget = null;
    let savedInputSelector = '';

    const banner = document.createElement('div');
    banner.id = 'ai-rt-calibration-banner';
    Object.assign(banner.style, {
      position: 'fixed',
      top: '14px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '2147483647',
      background: 'linear-gradient(135deg, #0f172a, #1e293b)',
      color: '#f8fafc',
      padding: '12px 20px',
      borderRadius: '12px',
      boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
      border: '1px solid #38bdf8',
      fontFamily: 'system-ui, -apple-system, "Microsoft JhengHei", sans-serif',
      fontSize: '14px',
      lineHeight: '1.5',
      textAlign: 'center',
      pointerEvents: 'none'
    });

    const highlightBox = document.createElement('div');
    highlightBox.id = 'ai-rt-calibration-box';
    Object.assign(highlightBox.style, {
      position: 'fixed',
      zIndex: '2147483646',
      border: '2px solid #38bdf8',
      background: 'rgba(56, 189, 248, 0.14)',
      borderRadius: '6px',
      pointerEvents: 'none',
      transition: 'all 60ms ease-out',
      display: 'none'
    });

    function updateBannerText() {
      if (step === 1) {
        banner.innerHTML =
          '<strong style="color:#38bdf8">🎯 點選校正（步驟 1 / 2）</strong><br>請將滑鼠移到<strong>「聊天輸入框」</strong>並點擊一下（按 Esc 取消）';
        highlightBox.style.borderColor = '#38bdf8';
        highlightBox.style.background = 'rgba(56, 189, 248, 0.14)';
      } else {
        banner.innerHTML =
          '<strong style="color:#34d399">🎯 點選校正（步驟 2 / 2）</strong><br>請移到<strong>「整段 AI 回覆區塊」</strong>點擊（按 <b>↑ / ↓</b> 鍵可擴大/縮小綠框範圍，Esc 取消）';
        highlightBox.style.borderColor = '#34d399';
        highlightBox.style.background = 'rgba(52, 211, 153, 0.14)';
      }
    }

    function updateHighlight(el) {
      if (!el || !(el instanceof Element)) {
        highlightBox.style.display = 'none';
        return;
      }
      const rect = el.getBoundingClientRect();
      highlightBox.style.display = 'block';
      highlightBox.style.left = `${rect.left}px`;
      highlightBox.style.top = `${rect.top}px`;
      highlightBox.style.width = `${rect.width}px`;
      highlightBox.style.height = `${rect.height}px`;
    }

    function onMouseMove(e) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === banner || banner.contains(el)) return;
      if (step === 1) {
        currentTarget =
          el.closest('textarea, input, [contenteditable="true"], [role="textbox"]') || el;
      } else {
        currentTarget = el;
      }
      updateHighlight(currentTarget);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        cleanup();
        return;
      }
      if (step === 2 && currentTarget) {
        if (
          e.key === 'ArrowUp' &&
          currentTarget.parentElement &&
          currentTarget.parentElement !== document.body
        ) {
          e.preventDefault();
          currentTarget = currentTarget.parentElement;
          updateHighlight(currentTarget);
        } else if (e.key === 'ArrowDown' && currentTarget.firstElementChild) {
          e.preventDefault();
          currentTarget = currentTarget.firstElementChild;
          updateHighlight(currentTarget);
        }
      }
    }

    function onClick(e) {
      if (!currentTarget) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (step === 1) {
        savedInputSelector = buildResilientSelector(currentTarget, 'input');
        step = 2;
        updateBannerText();
      } else {
        const replySelector = buildResilientSelector(currentTarget, 'reply');
        const payload = {
          inputSelector: savedInputSelector,
          replySelector,
          host: location.hostname,
          updatedAt: Date.now()
        };
        chrome.runtime
          .sendMessage({
            type: 'CALIBRATION_SAVED',
            calibKey,
            calibration: payload
          })
          .catch(() => {});

        banner.style.borderColor = '#22c55e';
        banner.innerHTML = `<strong style="color:#4ade80">✅ 校正完成！</strong><br><span style="font-size:12px;opacity:0.9">輸入框：<code>${savedInputSelector}</code> ｜ 回覆區：<code>${replySelector}</code></span>`;
        highlightBox.style.display = 'none';
        removeListeners();
        setTimeout(() => banner.remove(), 2400);
      }
    }

    function removeListeners() {
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKeyDown, true);
    }

    function cleanup() {
      removeListeners();
      banner.remove();
      highlightBox.remove();
      calibrationCleanup = null;
    }

    calibrationCleanup = cleanup;
    updateBannerText();
    document.body.appendChild(banner);
    document.body.appendChild(highlightBox);

    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
  }

  // ==================== 6. 接收主持人控制台指令 ====================
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.action) return false;

    if (msg.action === 'PING') {
      const platform = detectPlatform();
      const inputEl = findInputElement(msg.customConfig);
      const authState = detectAuthStatus(inputEl);
      sendResponse({
        ok: true,
        platform,
        hasInput: Boolean(inputEl),
        authState,
        url: location.href,
        title: document.title
      });
      return false;
    }

    if (msg.action === 'START_CALIBRATION') {
      startInteractiveCalibration(msg.calibKey || location.hostname);
      sendResponse({ ok: true });
      return false;
    }

    if (msg.action === 'FORCE_GRAB_LATEST') {
      const text = forceGrabAnyLatestReply(msg.customConfig);
      sendResponse({ ok: true, text });
      return false;
    }

    if (msg.action === 'ATTACH_FILE_ONLY') {
      (async () => {
        try {
          const inputEl = findInputElement(msg.customConfig);
          if (!inputEl) {
            sendResponse({ ok: false, error: '找不到聊天輸入框，請先登入或點選校正' });
            return;
          }
          const attachRes = await attachFileToComposer(inputEl, msg.fileAttachment);
          sendResponse({
            ok: attachRes.attached,
            method: attachRes.method,
            error: attachRes.attached ? null : attachRes.reason
          });
        } catch (err) {
          sendResponse({ ok: false, error: err?.message || String(err) });
        }
      })();
      return true;
    }

    if (msg.action === 'PREPARE_AND_SEND') {
      (async () => {
        try {
          const platform = detectPlatform();
          const inputEl = findInputElement(msg.customConfig);
          if (!inputEl) {
            const authState = detectAuthStatus(null);
            const reason =
              authState === 'login_required'
                ? '該網頁尚未登入帳號，請先點擊「🔑 登入」完成登入'
                : '找不到聊天輸入框（請確認已登入，或點擊「🎯 校正」對準輸入框）';
            sendResponse({ ok: false, authState, error: reason });
            return;
          }

          let finalPromptText = msg.text || '';
          let fileAttached = false;
          let fallbackEmbedded = false;

          // 若本輪帶有 .md / .txt 檔案附件，先執行自動掛載檔案
          if (msg.fileAttachment && msg.fileAttachment.content) {
            const attachRes = await attachFileToComposer(inputEl, msg.fileAttachment);
            fileAttached = attachRes.attached;
            if (!fileAttached) {
              // 優雅降級：若該網站不支援檔案上傳，自動將檔案內容附於提示詞內，確保討論不中斷
              fallbackEmbedded = true;
              finalPromptText = `${finalPromptText}\n\n--- 附件內容 (${msg.fileAttachment.name || 'context.md'}) ---\n${msg.fileAttachment.content}`;
            }
          }

          startTrackingSession(finalPromptText, inputEl, msg.customConfig);

          await insertTextIntoEditor(inputEl, finalPromptText);

          // 若有上傳檔案，等待檔案上傳進度完成且送出按鈕可用後再點擊送出
          let sendBtn = null;
          if (fileAttached) {
            sendBtn = await waitForUploadAndSendReady(platform, inputEl, msg.customConfig, 14000);
          } else {
            await sleep(280);
            sendBtn = findSendButton(platform, inputEl, msg.customConfig);
          }

          if (sendBtn) {
            triggerHumanClick(sendBtn);
            await sleep(500);
          }

          if (!hasInputCleared(inputEl, finalPromptText)) {
            triggerEnterKey(inputEl);
            await sleep(500);
          }

          if (!hasInputCleared(inputEl, finalPromptText)) {
            const retryBtn = findSendButton(platform, inputEl, msg.customConfig);
            if (retryBtn) {
              triggerHumanClick(retryBtn);
              await sleep(450);
            }
          }

          sendResponse({
            ok: true,
            platform,
            fileAttached,
            fallbackEmbedded,
            cleared: hasInputCleared(inputEl, finalPromptText)
          });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err?.message || String(err)
          });
        }
      })();
      return true;
    }

    if (msg.action === 'POLL_RESPONSE') {
      try {
        const platform = activeSession ? activeSession.platform : detectPlatform();
        const isGenerating = findStopIndicator(platform);
        const text = extractLatestReply(msg.customConfig);
        sendResponse({
          ok: true,
          isGenerating,
          text,
          hasStarted: Boolean(isGenerating || (text && text.length > 0))
        });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err?.message || String(err)
        });
      }
      return false;
    }

    return false;
  });
})();
