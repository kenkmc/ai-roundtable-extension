// AI 圓桌會議室 v2.0 - 通用型主持人控制台核心引擎 (panel.js)
// 支援自由挑選任意 AI 平台、新增自訂 AI 網站、登入狀態自動偵測引導、智慧網格視窗並排（雙欄／三欄／2x2 四宮格）、
// 獨立角色人設、四大會議模式（含決策投票）、單席位防卡死救援（立即抓取／略過）以及 Markdown / HTML 報告匯出。

const state = {
  // seats: [{ seatId, providerId, name, url, loginUrl, newChatUrl, matchHosts, color, enabled, tabId, personaId, customPersona, authState }]
  seats: [],
  customProviders: [],
  calibrations: {},
  openWebTabs: [],
  seatRuntimeControls: {},

  isRunning: false,
  isPaused: false,
  stopRequested: false,
  currentRound: 0,
  topic: '',
  roundsHistory: [],
  transcriptEntries: [],

  // 開局背景文件 (.md / .txt)：{ name, content, sizeBytes, preUploaded }
  bgFile: null,

  // Modal 暫存陣容
  draftSeats: []
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ==================== DOM 參照 ====================
const els = {
  btnOpenPicker: document.getElementById('btnOpenPicker'),
  btnAddSeatBottom: document.getElementById('btnAddSeatBottom'),
  btnNewChatAll: document.getElementById('btnNewChatAll'),
  btnRefreshTabs: document.getElementById('btnRefreshTabs'),
  loginGuideBar: document.getElementById('loginGuideBar'),
  loginGuideMsg: document.getElementById('loginGuideMsg'),
  btnOpenAllLogin: document.getElementById('btnOpenAllLogin'),
  btnArrangeDocked: document.getElementById('btnArrangeDocked'),
  btnArrangeFull: document.getElementById('btnArrangeFull'),
  slotsContainer: document.getElementById('slotsContainer'),

  topicInput: document.getElementById('topicInput'),
  bgFileInput: document.getElementById('bgFileInput'),
  btnPickBgFile: document.getElementById('btnPickBgFile'),
  bgFileChip: document.getElementById('bgFileChip'),
  bgFileNameLabel: document.getElementById('bgFileNameLabel'),
  btnPreUploadBgFile: document.getElementById('btnPreUploadBgFile'),
  btnClearBgFile: document.getElementById('btnClearBgFile'),
  relayModeSelect: document.getElementById('relayModeSelect'),
  styleSelect: document.getElementById('styleSelect'),
  turnOrderSelect: document.getElementById('turnOrderSelect'),
  roundsInput: document.getElementById('roundsInput'),
  wordLimitInput: document.getElementById('wordLimitInput'),
  stableSecInput: document.getElementById('stableSecInput'),
  extraRuleInput: document.getElementById('extraRuleInput'),

  globalStatusDot: document.getElementById('globalStatusDot'),
  globalStatusText: document.getElementById('globalStatusText'),
  btnStart: document.getElementById('btnStart'),
  btnPause: document.getElementById('btnPause'),
  btnStop: document.getElementById('btnStop'),
  interjectInput: document.getElementById('interjectInput'),
  btnNextRound: document.getElementById('btnNextRound'),
  summarizerSelect: document.getElementById('summarizerSelect'),
  btnSummarize: document.getElementById('btnSummarize'),
  chkSummaryAsMd: document.getElementById('chkSummaryAsMd'),

  roundCounterBadge: document.getElementById('roundCounterBadge'),
  transcriptList: document.getElementById('transcriptList'),
  btnCopyTranscript: document.getElementById('btnCopyTranscript'),
  btnExportMd: document.getElementById('btnExportMd'),
  btnExportHtml: document.getElementById('btnExportHtml'),
  btnClearTranscript: document.getElementById('btnClearTranscript'),

  aiPickerModal: document.getElementById('aiPickerModal'),
  btnClosePicker: document.getElementById('btnClosePicker'),
  providerGrid: document.getElementById('providerGrid'),
  customAiName: document.getElementById('customAiName'),
  customAiUrl: document.getElementById('customAiUrl'),
  customAiColor: document.getElementById('customAiColor'),
  btnAddCustomProvider: document.getElementById('btnAddCustomProvider'),
  selectedCountHint: document.getElementById('selectedCountHint'),
  btnConfirmRosterOnly: document.getElementById('btnConfirmRosterOnly'),
  btnConfirmAndOpenLogin: document.getElementById('btnConfirmAndOpenLogin')
};

function getAllProviders() {
  return [...(window.AI_PROVIDER_CATALOG || []), ...state.customProviders];
}

function getProviderById(id) {
  return getAllProviders().find((p) => p.id === id) || null;
}

function generateSeatId(providerId) {
  return `${providerId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getCalibKeyForSeat(seat) {
  try {
    return new URL(seat.url).hostname.toLowerCase();
  } catch (_) {
    return seat.providerId;
  }
}

function createSeatFromProvider(provider, indexSuffix = '') {
  return {
    seatId: generateSeatId(provider.id),
    providerId: provider.id,
    name: indexSuffix ? `${provider.name} #${indexSuffix}` : provider.name,
    url: provider.url,
    loginUrl: provider.loginUrl || provider.url,
    newChatUrl: provider.newChatUrl || provider.url,
    matchHosts: provider.matchHosts || [new URL(provider.url).hostname.replace(/^www\./, '')],
    color: provider.color || '#38bdf8',
    enabled: true,
    tabId: null,
    personaId: 'neutral',
    customPersona: '',
    authState: 'unopened'
  };
}

function recomputeDuplicateSeatLabels(seatsList) {
  const counts = {};
  seatsList.forEach((s) => {
    counts[s.providerId] = (counts[s.providerId] || 0) + 1;
  });
  const seen = {};
  seatsList.forEach((s) => {
    const prov = getProviderById(s.providerId);
    const baseName = prov ? prov.name : s.name.replace(/\s*#\d+$/, '');
    if (counts[s.providerId] > 1) {
      seen[s.providerId] = (seen[s.providerId] || 0) + 1;
      s.name = `${baseName} #${seen[s.providerId]}`;
    } else {
      s.name = baseName;
    }
  });
}

// ==================== 儲存與載入狀態 ====================
async function loadSavedState() {
  const data = await chrome.storage.local.get([
    'savedSeatsV2',
    'customProvidersV2',
    'calibrationsMapV2',
    'savedSettingsV2',
    'savedSessionTranscriptV2'
  ]);

  if (Array.isArray(data.customProvidersV2)) {
    state.customProviders = data.customProvidersV2;
  }

  if (data.calibrationsMapV2 && typeof data.calibrationsMapV2 === 'object') {
    state.calibrations = data.calibrationsMapV2;
  }

  if (Array.isArray(data.savedSeatsV2) && data.savedSeatsV2.length > 0) {
    state.seats = data.savedSeatsV2.map((s) => ({
      ...s,
      tabId: null,
      authState: 'unopened'
    }));
  }

  if (data.savedSettingsV2) {
    const cfg = data.savedSettingsV2;
    if (cfg.topic) els.topicInput.value = cfg.topic;
    if (cfg.relayMode) els.relayModeSelect.value = cfg.relayMode;
    if (cfg.style) els.styleSelect.value = cfg.style;
    if (cfg.turnOrder) els.turnOrderSelect.value = cfg.turnOrder;
    if (cfg.rounds) els.roundsInput.value = cfg.rounds;
    if (cfg.wordLimit) els.wordLimitInput.value = cfg.wordLimit;
    if (cfg.stableSec) els.stableSecInput.value = cfg.stableSec;
    if (cfg.extraRule) els.extraRuleInput.value = cfg.extraRule;
    if (typeof cfg.summaryAsMd === 'boolean') els.chkSummaryAsMd.checked = cfg.summaryAsMd;
  }

  // 還原上次未清空的討論紀錄（避免誤關視窗遺失內容）
  if (data.savedSessionTranscriptV2) {
    const saved = data.savedSessionTranscriptV2;
    if (Array.isArray(saved.transcriptEntries) && saved.transcriptEntries.length > 0) {
      state.topic = saved.topic || els.topicInput.value;
      state.roundsHistory = saved.roundsHistory || [];
      state.currentRound = state.roundsHistory.length;
      state.transcriptEntries = [];
      els.transcriptList.innerHTML = '';

      let lastR = null;
      saved.transcriptEntries.forEach((entry) => {
        if (entry.round !== lastR) {
          lastR = entry.round;
          renderRoundDividerDom(entry.round, entry.roundInterjection || '');
        }
        if (entry.slot !== 'moderator') {
          appendTranscriptEntry(entry, false);
        } else {
          state.transcriptEntries.push(entry);
        }
      });
      els.roundCounterBadge.textContent = `已還原 ${state.roundsHistory.length} 輪紀錄`;
    }
  }
}

function saveSeats() {
  const cleanSeats = state.seats.map(({ tabId, authState, ...rest }) => rest);
  chrome.storage.local.set({ savedSeatsV2: cleanSeats });
}

function saveSettings() {
  chrome.storage.local.set({
    savedSettingsV2: {
      topic: els.topicInput.value,
      relayMode: els.relayModeSelect.value,
      style: els.styleSelect.value,
      turnOrder: els.turnOrderSelect.value,
      rounds: Number(els.roundsInput.value) || 3,
      wordLimit: Number(els.wordLimitInput.value) || 300,
      stableSec: Number(els.stableSecInput.value) || 4,
      extraRule: els.extraRuleInput.value,
      summaryAsMd: els.chkSummaryAsMd.checked
    }
  });
}

function persistTranscriptSession() {
  chrome.storage.local.set({
    savedSessionTranscriptV2: {
      topic: state.topic,
      roundsHistory: state.roundsHistory,
      transcriptEntries: state.transcriptEntries
    }
  });
}

// ==================== AI 選擇器與自訂 AI Modal ====================
function openPickerModal() {
  state.draftSeats = state.seats.map((s) => ({ ...s }));
  renderProviderGrid();
  els.aiPickerModal.classList.remove('hidden');
}

function closePickerModal() {
  els.aiPickerModal.classList.add('hidden');
}

function renderProviderGrid() {
  els.providerGrid.innerHTML = '';
  const providers = getAllProviders();

  providers.forEach((prov) => {
    const matchingSeats = state.draftSeats.filter((s) => s.providerId === prov.id);
    const count = matchingSeats.length;
    const isCustom = prov.id.startsWith('custom_');

    const card = document.createElement('div');
    card.className = `provider-card ${count > 0 ? 'selected' : ''}`;
    card.style.borderLeftColor = prov.color || '#38bdf8';

    card.innerHTML = `
      <div class="provider-card-top">
        <span class="provider-name">${escapeHtml(prov.name)}</span>
        ${
          isCustom
            ? `<button class="btn-ghost btn-xs" data-del-custom="${prov.id}" title="刪除此自訂 AI">✕</button>`
            : `<span style="font-size:10.5px;color:#64748b">${escapeHtml(prov.vendor || '')}</span>`
        }
      </div>
      <div class="provider-desc" title="${escapeHtml(prov.url)}">${escapeHtml(prov.desc || prov.url)}</div>
      <div class="provider-card-actions">
        ${
          count === 0
            ? `<button class="btn-secondary btn-xs" data-add="${prov.id}" style="width:100%">➕ 選擇此 AI</button>`
            : `
              <span class="seat-count-pill">✓ 已選 ${count} 席</span>
              <div class="btn-group">
                <button class="btn-ghost btn-xs" data-remove-one="${prov.id}" title="減少一席">➖</button>
                <button class="btn-ghost btn-xs" data-add="${prov.id}" title="同平台多開一席（可用於同 AI 正反辯論）">➕</button>
              </div>
            `
        }
      </div>
    `;

    els.providerGrid.appendChild(card);
  });

  // 綁定按鈕事件
  els.providerGrid.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prov = getProviderById(btn.dataset.add);
      if (!prov) return;
      state.draftSeats.push(createSeatFromProvider(prov));
      recomputeDuplicateSeatLabels(state.draftSeats);
      renderProviderGrid();
    });
  });

  els.providerGrid.querySelectorAll('[data-remove-one]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.removeOne;
      for (let i = state.draftSeats.length - 1; i >= 0; i--) {
        if (state.draftSeats[i].providerId === pid) {
          state.draftSeats.splice(i, 1);
          break;
        }
      }
      recomputeDuplicateSeatLabels(state.draftSeats);
      renderProviderGrid();
    });
  });

  els.providerGrid.querySelectorAll('[data-del-custom]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pid = btn.dataset.delCustom;
      state.customProviders = state.customProviders.filter((p) => p.id !== pid);
      state.draftSeats = state.draftSeats.filter((s) => s.providerId !== pid);
      await chrome.storage.local.set({ customProvidersV2: state.customProviders });
      renderProviderGrid();
    });
  });

  els.selectedCountHint.textContent = `目前已選 ${state.draftSeats.length} 個席位`;
}

async function handleAddCustomProvider() {
  const name = els.customAiName.value.trim();
  let url = els.customAiUrl.value.trim();
  const color = els.customAiColor.value || '#38bdf8';

  if (!name || !url) {
    alert('請輸入自訂 AI 名稱與聊天室網址！');
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch (_) {
    alert('網址格式不正確，請輸入完整網址（如 https://example.com）');
    return;
  }

  const newProv = {
    id: `custom_${Date.now().toString(36)}`,
    name,
    vendor: '自訂',
    url,
    loginUrl: url,
    newChatUrl: url,
    matchHosts: [host],
    color,
    desc: host
  };

  state.customProviders.push(newProv);
  await chrome.storage.local.set({ customProvidersV2: state.customProviders });

  state.draftSeats.push(createSeatFromProvider(newProv));
  recomputeDuplicateSeatLabels(state.draftSeats);

  els.customAiName.value = '';
  els.customAiUrl.value = '';
  renderProviderGrid();
}

async function applyDraftSeats(alsoOpenWindows = false) {
  if (state.draftSeats.length === 0) {
    alert('請至少選擇 1 個以上的 AI（圓桌討論建議選擇 2～4 個 AI）！');
    return;
  }

  // 保留既有同 seatId 的分頁綁定與人設
  const prevById = new Map(state.seats.map((s) => [s.seatId, s]));
  state.seats = state.draftSeats.map((draft) => {
    const existing = prevById.get(draft.seatId);
    return existing
      ? { ...draft, tabId: existing.tabId, personaId: existing.personaId, customPersona: existing.customPersona }
      : draft;
  });

  saveSeats();
  closePickerModal();
  renderSeatCards();
  renderSummarizerOptions();
  await refreshTabsAndStatus();

  if (alsoOpenWindows) {
    await arrangeWorkspace(true);
  }
}

// ==================== 渲染席位卡片與總結主席選單 ====================
function renderSummarizerOptions() {
  const prevVal = els.summarizerSelect.value;
  els.summarizerSelect.innerHTML = '';

  state.seats.forEach((seat) => {
    const opt = document.createElement('option');
    opt.value = seat.seatId;
    opt.textContent = `請 ${seat.name} 做最終總結`;
    els.summarizerSelect.appendChild(opt);
  });

  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = '請全體參與 AI 各自總結';
  els.summarizerSelect.appendChild(allOpt);

  if (Array.from(els.summarizerSelect.options).some((o) => o.value === prevVal)) {
    els.summarizerSelect.value = prevVal;
  }
}

function renderSeatCards() {
  els.slotsContainer.innerHTML = '';

  if (state.seats.length === 0) {
    els.slotsContainer.innerHTML = `
      <div class="empty-seats-box">
        尚未選擇參與討論的 AI。<br>請點擊右上角或下方<strong>「➕ 選擇 AI」</strong>挑選你想使用的平台！
      </div>
    `;
    els.loginGuideBar.classList.add('hidden');
    return;
  }

  const personas = window.PERSONA_PRESETS || [];

  state.seats.forEach((seat, idx) => {
    const calibKey = getCalibKeyForSeat(seat);
    const hasCalib = Boolean(state.calibrations[calibKey]);

    const card = document.createElement('div');
    card.className = 'slot-item';
    card.style.borderLeftColor = seat.color || '#38bdf8';

    const personaOptionsHtml = personas
      .map(
        (p) =>
          `<option value="${p.id}" ${seat.personaId === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`
      )
      .join('');

    card.innerHTML = `
      <div class="slot-top">
        <div class="slot-title-wrap">
          <input type="checkbox" id="chk-${seat.seatId}" ${seat.enabled ? 'checked' : ''} title="勾選是否參與討論" />
          <span class="slot-title">${escapeHtml(seat.name)}</span>
          <span class="slot-status" id="status-${seat.seatId}">⚪ 未開啟</span>
        </div>
        <div class="slot-actions">
          <button class="btn-ghost btn-xs" id="calib-${seat.seatId}" title="點選畫面上的輸入框與回覆區塊以手動對準">
            🎯 ${hasCalib ? '已校正' : '校正'}
          </button>
          ${hasCalib ? `<button class="btn-ghost btn-xs" id="reset-calib-${seat.seatId}" title="清除校正設定">↺</button>` : ''}
          <button class="btn-ghost btn-xs" id="urlbtn-${seat.seatId}" title="修改網址">🔗</button>
          ${idx > 0 ? `<button class="btn-ghost btn-xs" id="up-${seat.seatId}" title="上移順序">↑</button>` : ''}
          <button class="btn-ghost btn-xs" id="remove-${seat.seatId}" title="移除此席位">✕</button>
        </div>
      </div>

      <div class="slot-bottom">
        <select id="tabselect-${seat.seatId}" title="綁定已開啟的瀏覽器分頁">
          <option value="">-- 未開啟分頁 --</option>
        </select>
        <button class="btn-secondary btn-xs btn-nowrap" id="open-${seat.seatId}">🔑 開啟／登入</button>
      </div>

      <div class="slot-persona-row">
        <span class="persona-tag">🎭 角色：</span>
        <select class="slot-persona-select" id="persona-${seat.seatId}">
          ${personaOptionsHtml}
        </select>
      </div>
      <div class="slot-custom-persona ${seat.personaId === 'custom' ? '' : 'hidden'}" id="custom-persona-wrap-${seat.seatId}">
        <input type="text" id="custom-persona-${seat.seatId}" value="${escapeHtml(seat.customPersona || '')}" placeholder="輸入自訂角色（例如：香港資深稅務會計師、Python 效能挑錯專家）" />
      </div>

      <div class="slot-rescue-bar hidden" id="rescue-${seat.seatId}">
        <span style="font-size:11px;color:#94a3b8;margin-right:auto">若畫面已回答完畢或卡住：</span>
        <button class="btn-secondary btn-xs" id="forcegrab-${seat.seatId}" title="立即抓取目前畫面上的最新回覆並完成此席位">📥 立即抓取</button>
        <button class="btn-ghost btn-xs" id="skip-${seat.seatId}" title="本輪略過此 AI，不阻塞其他 AI 繼續討論">⏭️ 略過此輪</button>
      </div>

      <div class="slot-url-drawer" id="urldrawer-${seat.seatId}">
        <input type="text" id="urlinput-${seat.seatId}" value="${escapeHtml(seat.url)}" placeholder="聊天室／登入網址 (https://...)" />
        <button class="btn-primary btn-xs" id="urlsave-${seat.seatId}">儲存</button>
      </div>
    `;

    els.slotsContainer.appendChild(card);

    // 綁定卡片控制項事件
    card.querySelector(`#chk-${seat.seatId}`).addEventListener('change', (e) => {
      seat.enabled = e.target.checked;
      saveSeats();
      updateLoginGuideBar();
    });

    card.querySelector(`#tabselect-${seat.seatId}`).addEventListener('change', async (e) => {
      seat.tabId = e.target.value ? Number(e.target.value) : null;
      await checkSingleSeatStatus(seat);
      updateLoginGuideBar();
    });

    card.querySelector(`#open-${seat.seatId}`).addEventListener('click', () => {
      openOrFocusSeatForLogin(seat);
    });

    card.querySelector(`#persona-${seat.seatId}`).addEventListener('change', (e) => {
      seat.personaId = e.target.value;
      const customWrap = card.querySelector(`#custom-persona-wrap-${seat.seatId}`);
      customWrap.classList.toggle('hidden', seat.personaId !== 'custom');
      saveSeats();
    });

    card.querySelector(`#custom-persona-${seat.seatId}`).addEventListener('change', (e) => {
      seat.customPersona = e.target.value.trim();
      saveSeats();
    });

    card.querySelector(`#calib-${seat.seatId}`).addEventListener('click', () => {
      triggerCalibration(seat);
    });

    const resetBtn = card.querySelector(`#reset-calib-${seat.seatId}`);
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        delete state.calibrations[calibKey];
        await chrome.storage.local.set({ calibrationsMapV2: state.calibrations });
        renderSeatCards();
        await refreshTabsAndStatus();
      });
    }

    const drawer = card.querySelector(`#urldrawer-${seat.seatId}`);
    card.querySelector(`#urlbtn-${seat.seatId}`).addEventListener('click', () => {
      drawer.classList.toggle('open');
    });

    card.querySelector(`#urlsave-${seat.seatId}`).addEventListener('click', () => {
      const newUrl = card.querySelector(`#urlinput-${seat.seatId}`).value.trim();
      if (newUrl && /^https?:\/\//i.test(newUrl)) {
        seat.url = newUrl;
        seat.newChatUrl = newUrl;
        try {
          const h = new URL(newUrl).hostname.replace(/^www\./, '');
          if (!seat.matchHosts.includes(h)) seat.matchHosts.push(h);
        } catch (_) {}
        saveSeats();
        drawer.classList.remove('open');
      }
    });

    const upBtn = card.querySelector(`#up-${seat.seatId}`);
    if (upBtn) {
      upBtn.addEventListener('click', () => {
        if (state.isRunning || idx === 0) return;
        const tmp = state.seats[idx - 1];
        state.seats[idx - 1] = state.seats[idx];
        state.seats[idx] = tmp;
        saveSeats();
        renderSeatCards();
        renderSummarizerOptions();
        refreshTabsAndStatus();
      });
    }

    card.querySelector(`#remove-${seat.seatId}`).addEventListener('click', () => {
      if (state.isRunning) return;
      state.seats = state.seats.filter((s) => s.seatId !== seat.seatId);
      recomputeDuplicateSeatLabels(state.seats);
      saveSeats();
      renderSeatCards();
      renderSummarizerOptions();
      refreshTabsAndStatus();
    });

    // 回合進行中的救援按鈕（立即抓取 / 略過此輪）
    card.querySelector(`#forcegrab-${seat.seatId}`).addEventListener('click', () => {
      if (state.seatRuntimeControls[seat.seatId]) {
        state.seatRuntimeControls[seat.seatId].forceGrab = true;
      }
    });
    card.querySelector(`#skip-${seat.seatId}`).addEventListener('click', () => {
      if (state.seatRuntimeControls[seat.seatId]) {
        state.seatRuntimeControls[seat.seatId].skip = true;
      }
    });
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function setSeatBadge(seatId, text, level = '') {
  const badge = document.getElementById(`status-${seatId}`);
  if (!badge) return;
  badge.textContent = text;
  badge.className = 'slot-status' + (level ? ` ${level}` : '');
}

function setSeatOpenButtonLabel(seatId, label, highlightWarn = false) {
  const btn = document.getElementById(`open-${seatId}`);
  if (!btn) return;
  btn.textContent = label;
  btn.className = highlightWarn ? 'btn-warn btn-xs btn-nowrap' : 'btn-secondary btn-xs btn-nowrap';
}

function toggleSeatRescueBar(seatId, visible) {
  const bar = document.getElementById(`rescue-${seatId}`);
  if (bar) bar.classList.toggle('hidden', !visible);
}

function setGlobalStatus(text, mode = 'idle') {
  els.globalStatusText.textContent = text;
  els.globalStatusDot.className = `dot dot-${mode}`;
}

// ==================== 登入引導與分頁連線偵測 ====================
async function openOrFocusSeatForLogin(seat) {
  if (seat.tabId) {
    const existingTab = await chrome.tabs.get(seat.tabId).catch(() => null);
    if (existingTab) {
      await chrome.windows.update(existingTab.windowId, { focused: true });
      // 若目前是訪客模式且使用者主動點擊「🔑 登入帳號」，導向登入網址
      if (seat.authState === 'ready_guest' && seat.loginUrl && seat.loginUrl !== existingTab.url) {
        await chrome.tabs.update(existingTab.id, { url: seat.loginUrl, active: true });
      } else {
        await chrome.tabs.update(existingTab.id, { active: true });
      }
      return;
    }
    seat.tabId = null;
  }

  const created = await chrome.tabs.create({ url: seat.url, active: true });
  seat.tabId = created.id;
  setTimeout(() => refreshTabsAndStatus(), 1800);
}

async function openAllPendingLogins() {
  const pending = state.seats.filter(
    (s) => s.enabled && (!s.tabId || s.authState === 'login_required' || s.authState === 'unopened')
  );
  if (pending.length === 0) {
    await arrangeWorkspace(true);
    return;
  }
  // 直接透過並排視窗開啟，讓使用者在同一畫面逐一完成登入，登入後即時自動亮綠燈
  await arrangeWorkspace(true);
}

function updateLoginGuideBar() {
  if (state.isRunning || state.seats.length === 0) {
    els.loginGuideBar.classList.add('hidden');
    return;
  }
  const needAction = state.seats.filter(
    (s) => s.enabled && (!s.tabId || s.authState === 'login_required' || s.authState === 'unopened')
  );
  if (needAction.length > 0) {
    const names = needAction.map((s) => s.name).join('、');
    els.loginGuideMsg.textContent = `尚待開啟或登入：${names}（登入完成後會自動轉為綠燈）`;
    els.loginGuideBar.classList.remove('hidden');
  } else {
    els.loginGuideBar.classList.add('hidden');
  }
}

function isControllableWebUrl(url) {
  return Boolean(url && /^https?:\/\//i.test(url));
}

function matchesSeatUrl(seat, url) {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (
      Array.isArray(seat.matchHosts) &&
      seat.matchHosts.some((h) => host === h.toLowerCase() || host.endsWith('.' + h.toLowerCase()))
    ) {
      return true;
    }
    const customHost = new URL(seat.url).hostname.toLowerCase();
    return host === customHost;
  } catch (_) {
    return false;
  }
}

async function waitForTabLoaded(tabId, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === 'complete') return tab;
    } catch (_) {
      return null;
    }
    await sleep(350);
  }
  return chrome.tabs.get(tabId).catch(() => null);
}

async function sendToSeatTab(seat, payload) {
  if (!seat.tabId) {
    return { ok: false, error: `${seat.name} 尚未開啟分頁` };
  }
  const tab = await waitForTabLoaded(seat.tabId, 10000);
  if (!tab || !isControllableWebUrl(tab.url)) {
    return { ok: false, error: `${seat.name} 分頁無效或無法存取` };
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: seat.tabId },
      files: ['content_bridge.js']
    });
  } catch (err) {
    return { ok: false, error: `無法注入腳本至 ${seat.name}: ${err.message}` };
  }

  const calibKey = getCalibKeyForSeat(seat);
  try {
    const res = await chrome.tabs.sendMessage(seat.tabId, {
      ...payload,
      customConfig: state.calibrations[calibKey] || null
    });
    return res || { ok: false, error: '未收到網頁回應' };
  } catch (err) {
    return { ok: false, error: `與 ${seat.name} 通訊失敗: ${err.message}` };
  }
}

async function checkSingleSeatStatus(seat) {
  if (!seat.tabId) {
    seat.authState = 'unopened';
    setSeatBadge(seat.seatId, '⚪ 未開啟', '');
    setSeatOpenButtonLabel(seat.seatId, '🔑 開啟／登入', true);
    return false;
  }

  const res = await sendToSeatTab(seat, { action: 'PING' });
  if (!res || !res.ok) {
    seat.authState = 'unopened';
    setSeatBadge(seat.seatId, '⚪ 未連線', '');
    setSeatOpenButtonLabel(seat.seatId, '🔑 開啟／登入', true);
    return false;
  }

  seat.authState = res.authState || (res.hasInput ? 'ready' : 'needs_calibration');

  if (seat.authState === 'ready') {
    setSeatBadge(seat.seatId, '🟢 已登入就緒', 'ready');
    setSeatOpenButtonLabel(seat.seatId, '聚焦視窗', false);
    return true;
  }

  if (seat.authState === 'ready_guest') {
    setSeatBadge(seat.seatId, '🟢 就緒 (訪客)', 'ready');
    setSeatOpenButtonLabel(seat.seatId, '🔑 登入帳號', false);
    return true;
  }

  if (seat.authState === 'login_required') {
    setSeatBadge(seat.seatId, '🔒 請先登入', 'login');
    setSeatOpenButtonLabel(seat.seatId, '🔑 前往登入', true);
    return false;
  }

  setSeatBadge(seat.seatId, '🟠 待校正輸入框', 'warn');
  setSeatOpenButtonLabel(seat.seatId, '開啟檢查', false);
  return false;
}

async function refreshTabsAndStatus() {
  const allTabs = await chrome.tabs.query({});
  state.openWebTabs = allTabs.filter((t) => isControllableWebUrl(t.url));

  const usedTabIds = new Set();

  for (const seat of state.seats) {
    if (seat.tabId) {
      const stillOpen = state.openWebTabs.find((t) => t.id === seat.tabId);
      if (stillOpen) {
        usedTabIds.add(seat.tabId);
      } else {
        seat.tabId = null;
      }
    }
  }

  for (const seat of state.seats) {
    if (!seat.tabId) {
      const matched = state.openWebTabs.find(
        (t) => !usedTabIds.has(t.id) && matchesSeatUrl(seat, t.url)
      );
      if (matched) {
        seat.tabId = matched.id;
        usedTabIds.add(matched.id);
      }
    }
  }

  let readyCount = 0;
  for (const seat of state.seats) {
    const select = document.getElementById(`tabselect-${seat.seatId}`);
    if (select) {
      select.innerHTML = '<option value="">-- 未開啟（點擊右側開啟／登入） --</option>';
      state.openWebTabs.forEach((t) => {
        let host = '';
        try {
          host = new URL(t.url).hostname.replace(/^www\./, '');
        } catch (_) {}
        const title = (t.title || host || '未命名分頁').slice(0, 30);
        const opt = document.createElement('option');
        opt.value = String(t.id);
        opt.textContent = `[${host}] ${title}`;
        if (t.id === seat.tabId) opt.selected = true;
        select.appendChild(opt);
      });
    }

    if (!state.isRunning) {
      const ok = await checkSingleSeatStatus(seat);
      if (ok && seat.enabled) readyCount++;
    }
  }

  if (!state.isRunning) {
    updateLoginGuideBar();
    const enabledCount = state.seats.filter((s) => s.enabled).length;
    if (state.seats.length === 0) {
      setGlobalStatus('請先點擊「➕ 選擇 AI」挑選參與圓桌討論的 AI 陣容', 'idle');
    } else if (readyCount === enabledCount && enabledCount > 0) {
      setGlobalStatus(`全部就緒（${readyCount}/${enabledCount} 個 AI 已登入連線，可隨時開始討論）`, 'idle');
    } else {
      setGlobalStatus(
        `已就緒 ${readyCount}/${enabledCount} 個 AI — 請開啟並登入其餘 AI 帳號`,
        'idle'
      );
    }
  }
}

async function triggerCalibration(seat) {
  if (!seat.tabId) {
    alert(`請先開啟 ${seat.name} 的分頁並完成登入，再進行點選校正。`);
    return;
  }
  const tab = await chrome.tabs.get(seat.tabId).catch(() => null);
  if (!tab) return;
  await chrome.windows.update(tab.windowId, { focused: true });
  await chrome.tabs.update(tab.id, { active: true });
  await sendToSeatTab(seat, {
    action: 'START_CALIBRATION',
    calibKey: getCalibKeyForSeat(seat)
  });
}

// ==================== 一鍵全開新對話 & 智慧網格視窗並排 ====================
async function resetAllTabsToNewChat() {
  if (state.isRunning) return;
  const boundSeats = state.seats.filter((s) => s.enabled && s.tabId);
  if (boundSeats.length === 0) {
    alert('目前沒有已開啟的 AI 分頁。');
    return;
  }
  if (!confirm(`確定要將 ${boundSeats.length} 個 AI 分頁全部重設為全新空白對話嗎？`)) {
    return;
  }
  for (const seat of boundSeats) {
    await chrome.tabs.update(seat.tabId, { url: seat.newChatUrl || seat.url }).catch(() => {});
  }
  setGlobalStatus('正在為所有 AI 開啟全新對話...', 'running');
  await sleep(2200);
  await refreshTabsAndStatus();
}

async function arrangeWorkspace(includeConsoleDock = true) {
  const activeSeats = state.seats.filter((s) => s.enabled);
  if (activeSeats.length === 0) {
    openPickerModal();
    return;
  }

  setGlobalStatus('正在計算螢幕網格並開啟／排列各 AI 視窗...', 'running');
  await refreshTabsAndStatus();

  const availLeft = typeof window.screen.availLeft === 'number' ? window.screen.availLeft : 0;
  const availTop = typeof window.screen.availTop === 'number' ? window.screen.availTop : 0;
  const availW = window.screen.availWidth || 1536;
  const availH = window.screen.availHeight || 860;

  let startX = availLeft;
  let remainingW = availW;

  if (includeConsoleDock) {
    const consoleW = Math.max(360, Math.min(410, Math.floor(availW * 0.24)));
    try {
      const currentWin = await chrome.windows.getCurrent();
      await chrome.windows.update(currentWin.id, {
        state: 'normal',
        left: availLeft,
        top: availTop,
        width: consoleW,
        height: availH
      });
    } catch (_) {}
    startX = availLeft + consoleW;
    remainingW = availW - consoleW;
  }

  // 智慧決定網格欄數與列數：2~3 席單排並排；4 席自動排成 2x2 田字四宮格（除非是超寬螢幕）；5~6 席排成 3x2 六宮格
  const n = activeSeats.length;
  let cols = n;
  let rows = 1;
  if (n === 4 && remainingW < 2200) {
    cols = 2;
    rows = 2;
  } else if (n >= 5) {
    cols = Math.ceil(n / 2);
    rows = 2;
  }

  const cellW = Math.floor(remainingW / cols);
  const cellH = Math.floor(availH / rows);

  for (let i = 0; i < n; i++) {
    const seat = activeSeats[i];
    const r = Math.floor(i / cols);
    const c = i % cols;

    const bounds = {
      left: startX + c * cellW,
      top: availTop + r * cellH,
      width: cellW,
      height: cellH
    };

    let existingTab = null;
    if (seat.tabId) {
      existingTab = await chrome.tabs.get(seat.tabId).catch(() => null);
    }

    if (existingTab) {
      const winTabs = await chrome.tabs.query({ windowId: existingTab.windowId });
      if (winTabs.length === 1) {
        await chrome.windows.update(existingTab.windowId, {
          state: 'normal',
          ...bounds,
          focused: true
        });
      } else {
        try {
          await chrome.windows.create({
            tabId: existingTab.id,
            type: 'popup',
            ...bounds,
            focused: true
          });
        } catch (_) {
          await chrome.windows.create({
            tabId: existingTab.id,
            ...bounds,
            focused: true
          });
        }
      }
    } else {
      const createdWin = await chrome.windows.create({
        url: seat.url,
        type: 'popup',
        ...bounds,
        focused: true
      });
      if (createdWin && createdWin.tabs && createdWin.tabs[0]) {
        seat.tabId = createdWin.tabs[0].id;
      }
    }
  }

  try {
    const currentWin = await chrome.windows.getCurrent();
    await chrome.windows.update(currentWin.id, { focused: true });
  } catch (_) {}

  await sleep(1800);
  await refreshTabsAndStatus();
  setTimeout(() => refreshTabsAndStatus(), 3800);
}

// ==================== 精華摘要擷取、提示詞組裝與 .md 檔案打包 ====================
function extractCoreSummary(fullText, maxFallbackChars = 260) {
  const raw = (fullText || '').trim();
  if (!raw) return '';

  // Tier 1: 標準標籤 [核心摘要] ... [/核心摘要] 或 【核心摘要】 ... 【/核心摘要】
  const tagRegex =
    /(?:\[|【)(?:📌\s*)?(?:本輪)?核心(?:論點)?摘要(?:\]|】)\s*([\s\S]*?)(?:(?:\[|【)\/(?:📌\s*)?(?:本輪)?核心(?:論點)?摘要(?:\]|】)|$)/i;
  const tagMatch = raw.match(tagRegex);
  if (tagMatch && tagMatch[1] && tagMatch[1].trim().length >= 12) {
    return truncateForPrompt(tagMatch[1].trim(), 360);
  }

  // Tier 2: Markdown 標題 ### 📌 核心摘要
  const headingRegex = /(?:^|\n)#{1,4}\s*(?:📌\s*)?(?:本輪)?核心(?:論點)?摘要[:：]?\s*\n([\s\S]+)$/i;
  const headingMatch = raw.match(headingRegex);
  if (headingMatch && headingMatch[1] && headingMatch[1].trim().length >= 12) {
    return truncateForPrompt(headingMatch[1].trim(), 360);
  }

  // Tier 3: 粗體標籤 **核心摘要**：...
  const boldRegex = /(?:^|\n)\*\*(?:📌\s*)?(?:本輪)?核心(?:論點)?摘要\*\*[:：]?\s*([\s\S]+)$/i;
  const boldMatch = raw.match(boldRegex);
  if (boldMatch && boldMatch[1] && boldMatch[1].trim().length >= 12) {
    return truncateForPrompt(boldMatch[1].trim(), 360);
  }

  // Tier 4: 智慧保底 — 若模型未輸出標籤，優先抽取列點骨架或結尾重點段落
  if (raw.length <= maxFallbackChars) return raw;
  const bullets = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^([-*•]|\d+\.)\s+\S+/.test(l));
  if (bullets.length > 0) {
    const joined = bullets.slice(0, 4).join('\n');
    return truncateForPrompt(joined, maxFallbackChars);
  }
  return truncateForPrompt(raw, maxFallbackChars);
}

const DUAL_LAYER_SUMMARY_INSTRUCTION = [
  `【雙層回覆格式要求（極重要）】：`,
  `1. 先撰寫你的完整分析與具體論據（保留在畫面上供人類閱讀）。`,
  `2. 在回覆的最末端，請務必附上以下固定標記區塊（供其他參與 AI 下一輪快速閱讀，嚴格濃縮在 120 字、3 點以內，只寫核心論點或反駁，禁止客套話）：`,
  `[核心摘要]`,
  `- 核心重點 1`,
  `- 核心重點 2`,
  `[/核心摘要]`
].join('\n');

function getSeatPersonaInstruction(seat) {
  if (seat.personaId === 'custom' && seat.customPersona) {
    return `你的專屬角色人設為：【${seat.customPersona}】。請全程從此角色的專業視角出發分析與發言。`;
  }
  const preset = (window.PERSONA_PRESETS || []).find((p) => p.id === seat.personaId);
  return preset && preset.prompt ? preset.prompt : '';
}

function buildPayloadForSeat({
  seat,
  allParticipantNames,
  round,
  topic,
  style,
  relayMode,
  wordLimit,
  extraRule,
  otherViews,
  interjection,
  roundOneBgFile
}) {
  const personaLine = getSeatPersonaInstruction(seat);
  const extraRuleLine = extraRule ? `【全局附加規則】：${extraRule}` : '';
  const interjectBlock = interjection
    ? `【主持人特別追問／本輪指定方向】：「${interjection}」\n請務必優先回應主持人的追問。`
    : '';
  const summaryFormatBlock = relayMode === 'summary' ? DUAL_LAYER_SUMMARY_INSTRUCTION : '';

  // 第一輪（或尚無其他 AI 發言時）
  if (otherViews.length === 0) {
    const bgFileNotice = roundOneBgFile
      ? `📎 【背景文件已附上】：請先詳閱隨附的「${roundOneBgFile.name}」檔案內容，並以此作為本場討論的核心依據。`
      : '';

    const modeOpening = {
      roundtable: `請發表你的第一輪核心觀點（詳細分析控制在 ${wordLimit} 字以內，角度鮮明、條理清晰，直接切入重點，無需寒暄）。`,
      debate: `這是一場多方立場交鋒辯論。請鮮明提出你的第一輪核心主張與關鍵論據（控制在 ${wordLimit} 字以內，論點犀利具體，無需客套開場）。`,
      co_create: `這是一場方案共創會議。請提出你的第一版具體構想與執行框架（控制在 ${wordLimit} 字以內，直接列出關鍵設計與步驟）。`,
      vote: `這是一場結構化決策評估與投票。請在 ${wordLimit} 字以內明確給出：\n1. 【本輪投票立場】：明確表態你支持哪個選項或方向（不可模稜兩可）。\n2. 【信心指數】：0%～100%。\n3. 【三大關鍵理由】：支撐你投票決定的核心依據與潛在風險提醒。`
    };

    const promptText = [
      `我們正在進行一場由多位 AI（${allParticipantNames.join('、')}）共同參與的圓桌會議。你是【${seat.name}】。`,
      personaLine,
      `討論題目：「${topic}」`,
      bgFileNotice,
      interjectBlock,
      extraRuleLine,
      modeOpening[style] || modeOpening.roundtable,
      summaryFormatBlock
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      promptText,
      fileAttachment: roundOneBgFile
        ? { name: roundOneBgFile.name, content: roundOneBgFile.content }
        : null
    };
  }

  // 第 2~N 輪（或輪流接力的後續席位）
  const isSummaryRelay = relayMode === 'summary';
  const viewHeaderLabel = isSummaryRelay ? '的核心論點摘要' : '的最新發言';
  const perViewLimit = isSummaryRelay ? 420 : 2500;

  const viewsFormatted = otherViews
    .map((v) => `### 【${v.name}${viewHeaderLabel}】\n${truncateForPrompt(v.text, perViewLimit)}`)
    .join('\n\n');

  // 判斷本輪是否應改以 .md 附件檔案上傳對手觀點
  const shouldAttachPeerMd =
    relayMode === 'always_md' || (relayMode === 'hybrid_md' && viewsFormatted.length > 1200);

  const modeFollowup = {
    roundtable: [
      `請你以【${seat.name}】身份深入回應（詳細分析控制在 ${wordLimit} 字以內）：`,
      `1. 明確指出其他參與者觀點中忽略的盲點、潛在矛盾或可質疑的假設（切勿單純客套附和「說得很好／我同意」）。`,
      `2. 吸收對方有價值的部分，提出更深一層的洞見或具體推進方案。`
    ].join('\n'),
    debate: [
      `請你以【${seat.name}】身份進行辯論交鋒（嚴格控制在 ${wordLimit} 字以內）：`,
      `1. 直接反駁或詰問對方論點中最薄弱的環節與漏洞（禁止客套附和）。`,
      `2. 提出新的證據、反例或更強的推論來捍衛並推進你的立場。`
    ].join('\n'),
    co_create: [
      `請你以【${seat.name}】身份進行方案迭代升級（控制在 ${wordLimit} 字以內）：`,
      `1. 挑出其他參與者方案在實務落地上的 1～2 個致命缺陷或遺漏細節。`,
      `2. 融合各方優點，給出修訂後更具體、可直接執行的改良版方案。`
    ].join('\n'),
    vote: [
      `請審視其他參與者的投票理由與反方證據，進行第 ${round} 輪重新評估與表決（控制在 ${wordLimit} 字以內）：`,
      `1. 【最新投票立場】：（註明「維持原判」或「改變立場」及最終選擇）。`,
      `2. 【最新信心指數】：0%～100%。`,
      `3. 【關鍵交鋒回應】：說明對方哪個論點說服了你，或為什麼對方的論據不成立。`
    ].join('\n')
  };

  if (shouldAttachPeerMd) {
    const mdFileName = `round_${round}_peer_views.md`;
    const mdDoc = [
      `# AI 圓桌會議 — 第 ${round} 輪其他參與者最新觀點`,
      ``,
      `- **討論題目**：${topic}`,
      ``,
      `---`,
      ``,
      viewsFormatted
    ].join('\n');

    const shortPrompt = [
      `【AI 圓桌會議 — 第 ${round} 輪】題目：「${topic}」`,
      personaLine,
      `📎 其他參與者剛才的最新發言已整理於隨附的檔案「${mdFileName}」中，請先詳閱該附件內容。`,
      interjectBlock,
      extraRuleLine,
      modeFollowup[style] || modeFollowup.roundtable,
      summaryFormatBlock
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      promptText: shortPrompt,
      fileAttachment: { name: mdFileName, content: mdDoc }
    };
  }

  const inlinePrompt = [
    `【AI 圓桌會議 — 第 ${round} 輪】題目：「${topic}」`,
    personaLine,
    `以下是其他參與者剛才${isSummaryRelay ? '濃縮後的核心重點摘要' : '的最新發言'}：\n\n${viewsFormatted}`,
    interjectBlock,
    extraRuleLine,
    modeFollowup[style] || modeFollowup.roundtable,
    summaryFormatBlock
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    promptText: inlinePrompt,
    fileAttachment: null
  };
}

function buildSummaryPayload({ topic, style, transcriptEntries, extraRule, attachAsMd }) {
  const voteSection =
    style === 'vote'
      ? `1. **最終投票統計與立場變化**：列出每位 AI 最終投給哪個選項、信心指數與是否曾改變立場。\n`
      : `1. **全場核心共識**：各方一致認同的關鍵結論。\n`;

  const taskInstruction = `${voteSection}2. **關鍵分歧與取捨權衡**：各方爭論的核心衝突點，以及在不同前提條件下該如何抉擇。\n3. **綜合最佳行動建議**：融合全場精華後的具體下一步執行清單。`;

  if (attachAsMd) {
    const fullMd = formatTranscriptMarkdown();
    const fileName = 'roundtable_full_transcript.md';
    const promptText = [
      `我們剛完成了一場關於「${topic}」的多輪 AI 圓桌會議。`,
      `📎 整場討論各輪次的完整發言逐字稿已打包於隨附的「${fileName}」檔案中，請完整閱讀該附件。`,
      extraRule ? `【附加規則】：${extraRule}` : '',
      `請你擔任本場圓桌會議的「總結主席」，撰寫一份結構清晰、具高度決策價值的最終總結報告：`,
      taskInstruction
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      promptText,
      fileAttachment: { name: fileName, content: fullMd }
    };
  }

  const historyText = transcriptEntries
    .filter((e) => e.slot !== 'summary')
    .slice(-18)
    .map((e) => `【第 ${e.round} 輪 - ${e.speaker}】：\n${truncateForPrompt(e.text, 1500)}`)
    .join('\n\n');

  return {
    promptText: [
      `我們剛完成了一場關於「${topic}」的多輪 AI 圓桌會議。以下是各輪核心發言紀錄：`,
      historyText,
      extraRule ? `【附加規則】：${extraRule}` : '',
      `請你擔任本場圓桌會議的「總結主席」，撰寫一份結構清晰、具高度決策價值的最終總結報告：`,
      taskInstruction
    ]
      .filter(Boolean)
      .join('\n\n'),
    fileAttachment: null
  };
}

function truncateForPrompt(str, maxChars) {
  const s = (str || '').trim();
  if (s.length <= maxChars) return s;
  return s.slice(0, maxChars) + '\n…（節錄重點）';
}

// ==================== 單一席位發送、等待與防卡死救援控制 ====================
async function sendAndWaitReply(seat, promptText, roundLabel, stableSec, fileAttachment = null) {
  state.seatRuntimeControls[seat.seatId] = { forceGrab: false, skip: false };
  setSeatBadge(
    seat.seatId,
    fileAttachment ? '📎 上載 .md 並傳送...' : '🟡 傳送提示詞...',
    'working'
  );

  try {
    const sendRes = await sendToSeatTab(seat, {
      action: 'PREPARE_AND_SEND',
      text: promptText,
      fileAttachment
    });

    if (!sendRes || !sendRes.ok) {
      if (sendRes?.authState === 'login_required') {
        seat.authState = 'login_required';
        setSeatBadge(seat.seatId, '🔒 請先登入', 'login');
      } else {
        setSeatBadge(seat.seatId, '❌ 送出失敗', 'error');
      }
      throw new Error(`[${seat.name}] ${sendRes?.error || '送出失敗'}`);
    }

    setSeatBadge(seat.seatId, '⏳ 等待思考...', 'working');
    toggleSeatRescueBar(seat.seatId, true);

    const startTime = Date.now();
    const startTimeoutMs = 50000;
    const maxTotalTimeoutMs = 220000;
    const stableRequiredMs = Math.max(2000, stableSec * 1000);

    let lastText = '';
    let lastChangeTime = Date.now();
    let everSawContent = false;

    while (Date.now() - startTime < maxTotalTimeoutMs) {
      if (state.stopRequested) {
        setSeatBadge(seat.seatId, '⏹️ 已中止', '');
        throw new Error('使用者已停止討論');
      }

      const ctrl = state.seatRuntimeControls[seat.seatId];
      if (ctrl && ctrl.skip) {
        setSeatBadge(seat.seatId, '⏭️ 本輪已略過', '');
        const skipErr = new Error(`[${seat.name}] 已由主持人手動略過本輪`);
        skipErr.isSkipped = true;
        throw skipErr;
      }

      if (ctrl && ctrl.forceGrab) {
        const grabRes = await sendToSeatTab(seat, { action: 'FORCE_GRAB_LATEST' });
        const grabbed = (grabRes?.text || lastText || '').trim();
        if (grabbed) {
          setSeatBadge(seat.seatId, `🟢 ${roundLabel}完成(手動抓取)`, 'ready');
          return grabbed;
        }
        ctrl.forceGrab = false;
      }

      await sleep(750);

      const poll = await sendToSeatTab(seat, { action: 'POLL_RESPONSE' });
      if (!poll || !poll.ok) continue;

      const currentText = (poll.text || '').trim();
      const isGenerating = Boolean(poll.isGenerating);

      if (currentText.length > 0) {
        everSawContent = true;
        if (currentText !== lastText) {
          lastText = currentText;
          lastChangeTime = Date.now();
        }
        setSeatBadge(seat.seatId, `✍️ 回覆中 (${currentText.length} 字)`, 'working');
      } else if (isGenerating) {
        lastChangeTime = Date.now();
        setSeatBadge(seat.seatId, '💭 思考生成中...', 'working');
      }

      if (!everSawContent && !isGenerating && Date.now() - startTime > startTimeoutMs) {
        setSeatBadge(seat.seatId, '⚠️ 逾時未偵測到回覆', 'error');
        throw new Error(
          `[${seat.name}] 等待回覆逾時（若網頁已有回覆，可點「📥 立即抓取」或使用「🎯 校正」對準回覆區塊）`
        );
      }

      if (everSawContent && !isGenerating && Date.now() - lastChangeTime >= stableRequiredMs) {
        setSeatBadge(seat.seatId, `🟢 ${roundLabel}完成`, 'ready');
        return lastText;
      }
    }

    if (lastText.length > 0) {
      setSeatBadge(seat.seatId, `🟢 ${roundLabel}完成(逾時截斷)`, 'ready');
      return lastText;
    }

    setSeatBadge(seat.seatId, '❌ 等待逾時', 'error');
    throw new Error(`[${seat.name}] 回覆時間超過上限`);
  } finally {
    toggleSeatRescueBar(seat.seatId, false);
    delete state.seatRuntimeControls[seat.seatId];
  }
}

// ==================== 多輪圓桌討論主控迴圈 ====================
function updateControlButtons() {
  els.btnStart.disabled = state.isRunning;
  els.btnPause.disabled = !state.isRunning;
  els.btnPause.textContent = state.isPaused ? '▶️ 繼續討論' : '⏸️ 暫停';
  els.btnStop.disabled = !state.isRunning;

  const hasHistory = state.roundsHistory.length > 0;
  els.btnNextRound.disabled = state.isRunning || !hasHistory;
  els.btnSummarize.disabled = state.isRunning || !hasHistory;
}

async function waitWhilePaused() {
  while (state.isPaused && !state.stopRequested) {
    setGlobalStatus(`已暫停（目前完成至第 ${state.currentRound} 輪）— 點擊「繼續討論」恢復`, 'paused');
    await sleep(400);
  }
}

async function executeSingleRound(roundNumber, interjectionText = '') {
  const activeSeats = state.seats.filter((s) => s.enabled);
  const allNames = activeSeats.map((s) => s.name);
  const style = els.styleSelect.value;
  const relayMode = els.relayModeSelect.value;
  const turnOrder = els.turnOrderSelect.value;
  const wordLimit = Number(els.wordLimitInput.value) || 300;
  const stableSec = Number(els.stableSecInput.value) || 4;
  const extraRule = els.extraRuleInput.value.trim();

  // 若為第 1 輪且有附加尚未預先上傳的背景文件，本輪自動同步掛載給所有 AI
  const roundOneBgFile =
    roundNumber === 1 && state.bgFile && !state.bgFile.preUploaded ? state.bgFile : null;

  state.currentRound = roundNumber;
  els.roundCounterBadge.textContent = `第 ${roundNumber} 輪進行中`;
  addRoundDividerToTranscript(roundNumber, interjectionText);

  const prevRoundObj =
    state.roundsHistory.length > 0 ? state.roundsHistory[state.roundsHistory.length - 1] : null;
  const currentRoundReplies = {};
  const currentRoundSummaries = {};

  const pickRelayedViewText = (roundObj, targetSeatId) => {
    if (!roundObj || !roundObj.replies || !roundObj.replies[targetSeatId]) return '';
    if (relayMode === 'summary') {
      return (
        roundObj.summaries?.[targetSeatId] || extractCoreSummary(roundObj.replies[targetSeatId])
      );
    }
    return roundObj.replies[targetSeatId];
  };

  if (turnOrder === 'parallel') {
    setGlobalStatus(`第 ${roundNumber} 輪：正在同步向 ${activeSeats.length} 個 AI 傳送並收集觀點...`, 'running');

    const tasks = activeSeats.map(async (seat, idx) => {
      await sleep(idx * 350);
      const otherViews = [];
      if (prevRoundObj) {
        activeSeats.forEach((other) => {
          if (other.seatId !== seat.seatId && prevRoundObj.replies[other.seatId]) {
            otherViews.push({
              name: other.name,
              text: pickRelayedViewText(prevRoundObj, other.seatId)
            });
          }
        });
      }

      const { promptText, fileAttachment } = buildPayloadForSeat({
        seat,
        allParticipantNames: allNames,
        round: roundNumber,
        topic: state.topic,
        style,
        relayMode,
        wordLimit,
        extraRule,
        otherViews,
        interjection: interjectionText,
        roundOneBgFile
      });

      try {
        const replyText = await sendAndWaitReply(
          seat,
          promptText,
          `第 ${roundNumber} 輪`,
          stableSec,
          fileAttachment
        );
        const summaryText = extractCoreSummary(replyText);
        currentRoundReplies[seat.seatId] = replyText;
        currentRoundSummaries[seat.seatId] = summaryText;
        appendTranscriptEntry({
          round: roundNumber,
          roundInterjection: interjectionText,
          slot: seat.seatId,
          color: seat.color,
          speaker: seat.name,
          text: replyText,
          summaryPreview: relayMode === 'summary' ? summaryText : ''
        });
      } catch (err) {
        if (!err.isSkipped && !state.stopRequested) {
          appendTranscriptEntry({
            round: roundNumber,
            roundInterjection: interjectionText,
            slot: seat.seatId,
            color: '#ef4444',
            speaker: `${seat.name} (未完成)`,
            text: `⚠️ ${err.message}`
          });
        }
        throw err;
      }
    });

    const results = await Promise.allSettled(tasks);
    const succeededCount = results.filter((r) => r.status === 'fulfilled').length;
    if (succeededCount === 0 && !state.stopRequested) {
      const firstReason = results.find((r) => r.status === 'rejected')?.reason;
      throw new Error(firstReason?.message || '本輪所有 AI 皆未能完成回覆');
    }
  } else {
    for (const seat of activeSeats) {
      if (state.stopRequested) break;
      await waitWhilePaused();
      if (state.stopRequested) break;

      setGlobalStatus(`第 ${roundNumber} 輪（接力發言）：正在等待 ${seat.name}...`, 'running');

      const otherViews = [];
      activeSeats.forEach((other) => {
        if (other.seatId === seat.seatId) return;
        if (currentRoundReplies[other.seatId]) {
          const relayed =
            relayMode === 'summary'
              ? currentRoundSummaries[other.seatId] ||
                extractCoreSummary(currentRoundReplies[other.seatId])
              : currentRoundReplies[other.seatId];
          otherViews.push({ name: other.name, text: relayed });
        } else if (prevRoundObj && prevRoundObj.replies[other.seatId]) {
          otherViews.push({
            name: other.name,
            text: pickRelayedViewText(prevRoundObj, other.seatId)
          });
        }
      });

      const { promptText, fileAttachment } = buildPayloadForSeat({
        seat,
        allParticipantNames: allNames,
        round: roundNumber,
        topic: state.topic,
        style,
        relayMode,
        wordLimit,
        extraRule,
        otherViews,
        interjection: interjectionText,
        roundOneBgFile
      });

      try {
        const replyText = await sendAndWaitReply(
          seat,
          promptText,
          `第 ${roundNumber} 輪`,
          stableSec,
          fileAttachment
        );
        const summaryText = extractCoreSummary(replyText);
        currentRoundReplies[seat.seatId] = replyText;
        currentRoundSummaries[seat.seatId] = summaryText;
        appendTranscriptEntry({
          round: roundNumber,
          roundInterjection: interjectionText,
          slot: seat.seatId,
          color: seat.color,
          speaker: seat.name,
          text: replyText,
          summaryPreview: relayMode === 'summary' ? summaryText : ''
        });
      } catch (err) {
        if (!err.isSkipped && !state.stopRequested) {
          appendTranscriptEntry({
            round: roundNumber,
            roundInterjection: interjectionText,
            slot: seat.seatId,
            color: '#ef4444',
            speaker: `${seat.name} (未完成)`,
            text: `⚠️ ${err.message}`
          });
        }
      }

      if (!state.stopRequested) await sleep(1400);
    }
  }

  if (roundOneBgFile) {
    state.bgFile.preUploaded = true;
  }

  if (Object.keys(currentRoundReplies).length > 0) {
    state.roundsHistory.push({
      round: roundNumber,
      interjection: interjectionText,
      replies: currentRoundReplies,
      summaries: currentRoundSummaries
    });
    els.roundCounterBadge.textContent = `已完成 ${state.roundsHistory.length} 輪`;
    persistTranscriptSession();
  }
}

async function startNewDiscussion() {
  if (state.seats.length === 0) {
    openPickerModal();
    return;
  }

  const topic = els.topicInput.value.trim();
  if (!topic) {
    alert('請先輸入討論題目！');
    els.topicInput.focus();
    return;
  }

  saveSettings();
  await refreshTabsAndStatus();

  const activeSeats = state.seats.filter((s) => s.enabled);
  if (activeSeats.length < 2) {
    alert('圓桌討論請至少啟用 2 個以上的 AI 席位！');
    return;
  }

  const unopenedSeats = activeSeats.filter((s) => !s.tabId);
  if (unopenedSeats.length > 0) {
    const names = unopenedSeats.map((s) => s.name).join('、');
    const autoOpen = confirm(
      `尚未開啟【${names}】的視窗。\n是否立即自動開啟並排列會議室視窗？（若尚未登入，請於開啟後先完成登入再按開始）`
    );
    if (autoOpen) {
      await arrangeWorkspace(true);
      await sleep(2200);
      await refreshTabsAndStatus();
    } else {
      return;
    }
  }

  const loginBlockedSeats = activeSeats.filter((s) => s.authState === 'login_required');
  if (loginBlockedSeats.length > 0) {
    const names = loginBlockedSeats.map((s) => s.name).join('、');
    alert(`偵測到【${names}】尚未登入帳號！\n請先在該視窗完成登入（登入後狀態會自動變成綠燈），再點擊開始討論。`);
    await openOrFocusSeatForLogin(loginBlockedSeats[0]);
    return;
  }

  if (state.bgFile) {
    // 新一輪全新討論允許重新隨第 1 輪附帶背景文件（除非使用者剛手動點過「立即同步傳檔」）
  }

  const totalRounds = Math.max(1, Math.min(12, Number(els.roundsInput.value) || 3));
  state.topic = topic;
  state.isRunning = true;
  state.isPaused = false;
  state.stopRequested = false;
  state.currentRound = 0;
  state.roundsHistory = [];
  state.transcriptEntries = [];
  els.transcriptList.innerHTML = '';
  updateLoginGuideBar();
  updateControlButtons();

  try {
    for (let r = 1; r <= totalRounds; r++) {
      if (state.stopRequested) break;
      await waitWhilePaused();
      if (state.stopRequested) break;

      const pendingInterjection = r > 1 ? els.interjectInput.value.trim() : '';
      if (pendingInterjection) els.interjectInput.value = '';

      await executeSingleRound(r, pendingInterjection);

      if (r < totalRounds && !state.stopRequested) {
        setGlobalStatus(`第 ${r} 輪完成，緩衝 3 秒後進入第 ${r + 1} 輪交叉討論...`, 'running');
        await sleep(3000);
      }
    }

    if (!state.stopRequested) {
      setGlobalStatus(
        `🎉 已完成 ${state.roundsHistory.length} 輪討論！可輸入追問「➕ 追加一輪」或點「📝 一鍵統整結論」`,
        'idle'
      );
    }
  } catch (err) {
    setGlobalStatus(`討論中止：${err.message}`, 'error');
  } finally {
    state.isRunning = false;
    state.isPaused = false;
    updateControlButtons();
    updateLoginGuideBar();
  }
}

async function runAdditionalRound() {
  if (state.isRunning || state.roundsHistory.length === 0) return;
  const interjection = els.interjectInput.value.trim();
  els.interjectInput.value = '';

  state.isRunning = true;
  state.isPaused = false;
  state.stopRequested = false;
  updateControlButtons();

  try {
    const nextRoundNum = state.roundsHistory.length + 1;
    await executeSingleRound(nextRoundNum, interjection);
    setGlobalStatus(`✅ 第 ${nextRoundNum} 輪追加討論完成！`, 'idle');
  } catch (err) {
    setGlobalStatus(`追加輪次失敗：${err.message}`, 'error');
  } finally {
    state.isRunning = false;
    updateControlButtons();
  }
}

async function runFinalSummary() {
  if (state.isRunning || state.transcriptEntries.length === 0) return;
  const targetKey = els.summarizerSelect.value;
  const stableSec = Number(els.stableSecInput.value) || 4;
  const extraRule = els.extraRuleInput.value.trim();

  const targetSeats =
    targetKey === 'all'
      ? state.seats.filter((s) => s.enabled && s.tabId)
      : state.seats.filter((s) => s.seatId === targetKey && s.tabId);

  if (targetSeats.length === 0) {
    alert('所選的總結 AI 分頁尚未開啟或綁定！');
    return;
  }

  state.isRunning = true;
  state.stopRequested = false;
  updateControlButtons();

  const attachAsMd = Boolean(els.chkSummaryAsMd.checked);
  const { promptText: summaryPrompt, fileAttachment } = buildSummaryPayload({
    topic: state.topic,
    style: els.styleSelect.value,
    transcriptEntries: state.transcriptEntries,
    extraRule,
    attachAsMd
  });

  addRoundDividerToTranscript(
    '總結',
    attachAsMd ? '已將全場完整逐字稿打包成 .md 檔上傳給主席 AI 統整' : '統整全場共識、分歧與具體行動建議'
  );

  try {
    setGlobalStatus(
      attachAsMd
        ? '正在將完整紀錄打包為 .md 檔案上傳至主席 AI 並等待總結...'
        : '正在請主席 AI 統整全場討論結論...',
      'running'
    );
    await Promise.allSettled(
      targetSeats.map(async (seat) => {
        const reply = await sendAndWaitReply(seat, summaryPrompt, '總結', stableSec, fileAttachment);
        appendTranscriptEntry({
          round: '總結',
          slot: 'summary',
          color: seat.color,
          speaker: `${seat.name}（全場總結）`,
          text: reply
        });
      })
    );
    persistTranscriptSession();
    setGlobalStatus('📝 最終總結已完成！可點擊下方匯出 .md 或精美 .html 報告', 'idle');
  } catch (err) {
    setGlobalStatus(`總結失敗：${err.message}`, 'error');
  } finally {
    state.isRunning = false;
    updateControlButtons();
  }
}

// ==================== 討論紀錄渲染與多格式匯出 (.md / .html) ====================
function renderRoundDividerDom(roundLabel, interjection = '') {
  const hint = els.transcriptList.querySelector('.empty-hint');
  if (hint) hint.remove();

  const div = document.createElement('div');
  div.className = 'round-divider';
  const title = roundLabel === '總結' ? '📝 最終總結報告' : `🔄 第 ${roundLabel} 輪發言`;
  div.textContent = interjection ? `${title} ｜ 🎤 主持人追問：${interjection}` : title;
  els.transcriptList.appendChild(div);
  els.transcriptList.scrollTop = els.transcriptList.scrollHeight;
}

function addRoundDividerToTranscript(roundLabel, interjection = '') {
  renderRoundDividerDom(roundLabel, interjection);
  if (interjection && roundLabel !== '總結') {
    state.transcriptEntries.push({
      round: roundLabel,
      roundInterjection: interjection,
      slot: 'moderator',
      color: '#f59e0b',
      speaker: '主持人追問',
      text: interjection
    });
    persistTranscriptSession();
  }
}

function appendTranscriptEntry(entry, shouldPersist = true) {
  state.transcriptEntries.push(entry);
  if (shouldPersist) persistTranscriptSession();

  const hint = els.transcriptList.querySelector('.empty-hint');
  if (hint) hint.remove();

  const card = document.createElement('div');
  card.className = 'msg-card';
  card.style.borderLeftColor = entry.color || '#38bdf8';

  const timeStr =
    entry.timeStr ||
    new Date().toLocaleTimeString('zh-HK', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  entry.timeStr = timeStr;

  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const relayHintHtml = entry.summaryPreview
    ? `<span class="relay-pill" title="下輪轉發給其他 AI 的濃縮摘要：\n${escapeHtml(entry.summaryPreview)}">✂️ 轉發摘要 ${entry.summaryPreview.length} 字</span>`
    : '';
  meta.innerHTML = `<span>${escapeHtml(entry.speaker)}${relayHintHtml}</span><span>${escapeHtml(timeStr)}</span>`;

  const body = document.createElement('div');
  body.className = 'msg-body';
  body.textContent = entry.text;

  card.appendChild(meta);
  card.appendChild(body);
  els.transcriptList.appendChild(card);
  els.transcriptList.scrollTop = els.transcriptList.scrollHeight;
}

function formatTranscriptMarkdown() {
  if (state.transcriptEntries.length === 0) return '';
  const participants = state.seats.filter((s) => s.enabled).map((s) => s.name).join(' × ');
  const lines = [
    `# AI 圓桌會議討論紀錄`,
    ``,
    `- **討論題目**：${state.topic}`,
    `- **匯出時間**：${new Date().toLocaleString('zh-HK')}`,
    `- **參與陣容**：${participants}`,
    ``,
    `---`,
    ``
  ];

  let lastRound = null;
  for (const item of state.transcriptEntries) {
    if (item.round !== lastRound) {
      lastRound = item.round;
      lines.push(item.round === '總結' ? `## 📝 最終總結` : `## 🔄 第 ${item.round} 輪`);
      lines.push('');
    }
    lines.push(`### 【${item.speaker}】`);
    lines.push(item.text);
    lines.push('');
  }

  return lines.join('\n');
}

function formatTranscriptHtmlReport() {
  if (state.transcriptEntries.length === 0) return '';
  const participants = state.seats.filter((s) => s.enabled).map((s) => s.name).join(' × ');
  let bodyHtml = '';
  let lastRound = null;

  for (const item of state.transcriptEntries) {
    if (item.round !== lastRound) {
      lastRound = item.round;
      const rTitle = item.round === '總結' ? '📝 最終總結報告' : `🔄 第 ${item.round} 輪討論`;
      bodyHtml += `<h2 class="round-title">${escapeHtml(rTitle)}</h2>`;
    }
    bodyHtml += `
      <article class="bubble" style="border-left-color: ${escapeHtml(item.color || '#38bdf8')}">
        <header>
          <strong>${escapeHtml(item.speaker)}</strong>
          <span>${escapeHtml(item.timeStr || '')}</span>
        </header>
        <div class="content">${escapeHtml(item.text)}</div>
      </article>
    `;
  }

  return `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <title>AI 圓桌會議報告 — ${escapeHtml(state.topic)}</title>
  <style>
    body { background:#0f172a; color:#f1f5f9; font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif; max-width:900px; margin:0 auto; padding:32px 20px; line-height:1.65; }
    .hero { background:#1e293b; border:1px solid #334155; border-radius:12px; padding:20px 24px; margin-bottom:24px; }
    h1 { font-size:22px; margin:0 0 10px; color:#38bdf8; }
    .meta { font-size:13px; color:#94a3b8; }
    .round-title { font-size:15px; background:#1e293b; padding:8px 14px; border-radius:8px; margin:26px 0 12px; color:#e2e8f0; }
    .bubble { background:#131c31; border:1px solid #24324d; border-left:5px solid #38bdf8; border-radius:10px; padding:14px 18px; margin-bottom:12px; }
    .bubble header { display:flex; justify-content:space-between; font-size:13px; color:#cbd5e1; margin-bottom:8px; }
    .content { white-space:pre-wrap; word-break:break-word; font-size:14px; }
  </style>
</head>
<body>
  <section class="hero">
    <h1>🪑 ${escapeHtml(state.topic)}</h1>
    <div class="meta">參與 AI 陣容：${escapeHtml(participants)} ｜ 匯出時間：${escapeHtml(new Date().toLocaleString('zh-HK'))}</div>
  </section>
  ${bodyHtml}
</body>
</html>`;
}

// ==================== 事件綁定 ====================
els.btnOpenPicker.addEventListener('click', openPickerModal);
els.btnAddSeatBottom.addEventListener('click', openPickerModal);
els.btnClosePicker.addEventListener('click', closePickerModal);
els.btnAddCustomProvider.addEventListener('click', handleAddCustomProvider);
els.btnConfirmRosterOnly.addEventListener('click', () => applyDraftSeats(false));
els.btnConfirmAndOpenLogin.addEventListener('click', () => applyDraftSeats(true));

els.btnOpenAllLogin.addEventListener('click', openAllPendingLogins);
els.btnNewChatAll.addEventListener('click', resetAllTabsToNewChat);
els.btnRefreshTabs.addEventListener('click', refreshTabsAndStatus);
els.btnArrangeDocked.addEventListener('click', () => arrangeWorkspace(true));
els.btnArrangeFull.addEventListener('click', () => arrangeWorkspace(false));

els.btnStart.addEventListener('click', startNewDiscussion);
els.btnPause.addEventListener('click', () => {
  if (!state.isRunning) return;
  state.isPaused = !state.isPaused;
  updateControlButtons();
  if (!state.isPaused) {
    setGlobalStatus(`繼續進行第 ${state.currentRound} 輪討論...`, 'running');
  }
});
els.btnStop.addEventListener('click', () => {
  if (!state.isRunning) return;
  state.stopRequested = true;
  state.isPaused = false;
  setGlobalStatus('正在停止討論...', 'error');
});

els.btnNextRound.addEventListener('click', runAdditionalRound);
els.btnSummarize.addEventListener('click', runFinalSummary);

// ==================== 開局背景 .md / .txt 檔案選擇與同步上傳 ====================
els.btnPickBgFile.addEventListener('click', () => {
  els.bgFileInput.value = '';
  els.bgFileInput.click();
});

els.bgFileInput.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    alert('檔案過大（建議小於 5 MB 的 .md / .txt 文字檔）');
    return;
  }
  const content = await file.text();
  state.bgFile = {
    name: file.name,
    content,
    sizeBytes: file.size,
    preUploaded: false
  };
  const kb = (file.size / 1024).toFixed(1);
  els.bgFileNameLabel.textContent = `📄 ${file.name} (${kb} KB)`;
  els.bgFileNameLabel.title = file.name;
  els.bgFileChip.classList.remove('hidden');
});

els.btnClearBgFile.addEventListener('click', () => {
  state.bgFile = null;
  els.bgFileInput.value = '';
  els.bgFileChip.classList.add('hidden');
});

els.btnPreUploadBgFile.addEventListener('click', async () => {
  if (!state.bgFile) return;
  await refreshTabsAndStatus();
  const readySeats = state.seats.filter((s) => s.enabled && s.tabId);
  if (readySeats.length === 0) {
    alert('請先開啟並登入要接收檔案的 AI 分頁！');
    return;
  }
  els.btnPreUploadBgFile.disabled = true;
  els.btnPreUploadBgFile.textContent = '⏳ 傳檔中...';
  let okCount = 0;
  await Promise.allSettled(
    readySeats.map(async (seat) => {
      const res = await sendToSeatTab(seat, {
        action: 'ATTACH_FILE_ONLY',
        fileAttachment: { name: state.bgFile.name, content: state.bgFile.content }
      });
      if (res && res.ok) okCount++;
    })
  );
  state.bgFile.preUploaded = okCount > 0;
  els.btnPreUploadBgFile.disabled = false;
  els.btnPreUploadBgFile.textContent = okCount > 0 ? `✅ 已掛載 (${okCount})` : '⚠️ 請隨第1輪送出';
  setTimeout(() => {
    if (els.btnPreUploadBgFile) els.btnPreUploadBgFile.textContent = '📤 立即同步傳檔';
  }, 3000);
});

[
  els.topicInput,
  els.relayModeSelect,
  els.styleSelect,
  els.turnOrderSelect,
  els.roundsInput,
  els.wordLimitInput,
  els.stableSecInput,
  els.extraRuleInput,
  els.chkSummaryAsMd
].forEach((input) => input.addEventListener('change', saveSettings));

els.btnCopyTranscript.addEventListener('click', async () => {
  const md = formatTranscriptMarkdown();
  if (!md) return;
  await navigator.clipboard.writeText(md);
  const orig = els.btnCopyTranscript.textContent;
  els.btnCopyTranscript.textContent = '✅ 已複製';
  setTimeout(() => (els.btnCopyTranscript.textContent = orig), 1600);
});

els.btnExportMd.addEventListener('click', () => {
  const md = formatTranscriptMarkdown();
  if (!md) return;
  downloadBlob(md, 'text/markdown;charset=utf-8', '_圓桌紀錄.md');
});

els.btnExportHtml.addEventListener('click', () => {
  const html = formatTranscriptHtmlReport();
  if (!html) return;
  downloadBlob(html, 'text/html;charset=utf-8', '_圓桌報告.html');
});

function downloadBlob(content, mime, suffix) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTopic = (state.topic || 'AI圓桌會議').slice(0, 24).replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = `${safeTopic}${suffix}`;
  a.click();
  URL.revokeObjectURL(url);
}

els.btnClearTranscript.addEventListener('click', () => {
  if (state.isRunning) return;
  state.roundsHistory = [];
  state.transcriptEntries = [];
  chrome.storage.local.remove('savedSessionTranscriptV2');
  els.roundCounterBadge.textContent = '尚未開始';
  els.transcriptList.innerHTML =
    '<div class="empty-hint">討論紀錄會自動即時儲存（誤關視窗也不會遺失），並支援匯出 Markdown 與彩色 HTML 報告。</div>';
  updateControlButtons();
});

// 監聽來自網頁端「點選校正完成」的通知
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'CALIBRATION_SAVED' && msg.calibKey) {
    state.calibrations[msg.calibKey] = msg.calibration;
    chrome.storage.local.set({ calibrationsMapV2: state.calibrations });
    renderSeatCards();
    refreshTabsAndStatus();
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.status === 'complete' && !state.isRunning) {
    refreshTabsAndStatus();
  }
});
chrome.tabs.onRemoved.addListener(() => {
  if (!state.isRunning) refreshTabsAndStatus();
});

// 背景自動巡檢未登入席位：當使用者在分頁完成登入後，自動即時切換為綠燈就緒！
setInterval(() => {
  if (state.isRunning || !els.aiPickerModal.classList.contains('hidden')) return;
  const hasPendingTab = state.seats.some(
    (s) => s.enabled && s.tabId && s.authState !== 'ready'
  );
  if (hasPendingTab) {
    refreshTabsAndStatus();
  }
}, 3500);

// ==================== 啟動初始化 ====================
(async function init() {
  await loadSavedState();
  renderSeatCards();
  renderSummarizerOptions();
  await refreshTabsAndStatus();
  updateControlButtons();

  // 首次安裝尚未選擇任何 AI 時，自動彈出 AI 選擇器引導用戶挑選並登入
  if (state.seats.length === 0) {
    openPickerModal();
  }
})();
