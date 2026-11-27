(() => {
  const frame = document.createElement('iframe');
  frame.id = 'bot-board-coach';
  frame.title = 'Board Coach';
  frame.src = chrome.runtime.getURL('coach.html');
  const origin = new URL(frame.src).origin;
  frame.style.cssText = 'position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));width:166px;height:46px;max-height:calc(100dvh - 24px);border:0;border-radius:13px;z-index:2147483646;box-shadow:0 5px 22px #101c2155;color-scheme:light;';

  function mount() {
    if (document.body && !frame.isConnected) document.body.append(frame);
  }
  window.addEventListener('message', ({ source, origin: sender, data }) => {
    if (source !== frame.contentWindow || sender !== origin || data?.type !== 'coach-size') return;
    if (!Number.isFinite(data.height)) return;
    // Keep controls under the pointer as the PGN field, progress and move list expand.
    const reviewOpen = data.reviewing && !data.collapsed;
    frame.style.top = reviewOpen ? 'max(12px, calc(100dvh - 680px))' : 'auto';
    frame.style.bottom = reviewOpen ? 'auto' : 'max(12px,env(safe-area-inset-bottom))';
    frame.style.height = `${Math.min(reviewOpen ? 668 : 420, Math.max(42, data.height))}px`;
    const width = reviewOpen ? 354 : 306;
    frame.style.width = data.collapsed ? '166px' : `min(${width}px,calc(100vw - 24px))`;
  });
  mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
})();
