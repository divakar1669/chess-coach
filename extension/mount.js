(() => {
  const frame = document.createElement('iframe');
  frame.id = 'bot-board-coach';
  frame.title = 'Chess Coach';
  frame.src = chrome.runtime.getURL('coach.html');
  const origin = new URL(frame.src).origin;
  frame.style.cssText = 'position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));width:194px;height:50px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 24px);border:0;border-radius:16px;z-index:2147483646;box-shadow:0 8px 30px #152c2450;color-scheme:light;';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function updateMotion() {
    frame.style.transition = reducedMotion.matches ? 'none' : 'width 260ms cubic-bezier(.2,.8,.2,1), height 260ms cubic-bezier(.2,.8,.2,1)';
  }
  updateMotion();
  reducedMotion.addEventListener('change', updateMotion);

  function mount() {
    if (document.body && !frame.isConnected) document.body.append(frame);
  }
  let layout = { collapsed: true, height: 50 };
  function fitPanel() {
    const width = layout.collapsed ? 194 : layout.reviewing ? 394 : 310;
    frame.style.width = `${Math.min(width, Math.max(1, innerWidth - 24))}px`;
    frame.style.height = `${Math.min(Math.max(50, layout.height), Math.max(1, innerHeight - 24))}px`;
  }
  window.addEventListener('resize', fitPanel);
  window.addEventListener('message', ({ source, origin: sender, data }) => {
    if (source !== frame.contentWindow || sender !== origin || data?.type !== 'coach-size' || !Number.isFinite(data.height)) return;
    layout = data;
    fitPanel();
  });
  mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
})();
