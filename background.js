// AI 圓桌會議室 - Background Service Worker
// 負責單例開啟/聚焦「主持人控制台」視窗，避免重複開啟或 MV3 背景休眠中斷討論

const PANEL_PATH = 'panel.html';

async function openOrFocusModeratorPanel() {
  const panelUrl = chrome.runtime.getURL(PANEL_PATH);
  const tabs = await chrome.tabs.query({ url: panelUrl + '*' });

  if (tabs && tabs.length > 0) {
    const existingTab = tabs[0];
    await chrome.windows.update(existingTab.windowId, { focused: true, drawAttention: false });
    await chrome.tabs.update(existingTab.id, { active: true });
    return;
  }

  await chrome.windows.create({
    url: panelUrl,
    type: 'popup',
    width: 400,
    height: 880,
    left: 20,
    top: 40,
    focused: true
  });
}

chrome.action.onClicked.addListener(() => {
  openOrFocusModeratorPanel().catch((err) => {
    console.error('[AI Roundtable] 無法開啟控制台:', err);
  });
});
