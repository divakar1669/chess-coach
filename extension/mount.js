(() => {
  const frame = document.createElement('iframe');
  frame.id = 'bot-board-coach';
  frame.title = 'Chess Coach';
  frame.src = chrome.runtime.getURL('coach.html');
  const origin = new URL(frame.src).origin;
  frame.style.cssText = 'position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));width:194px;height:50px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 24px);margin:0;padding:0;border:0;border-radius:12px;z-index:2147483646;box-shadow:0 5px 20px #0006;color-scheme:dark;';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function updateMotion() {
    frame.style.transition = reducedMotion.matches ? 'none' : 'width 200ms ease-out, height 200ms ease-out';
  }
  updateMotion();
  reducedMotion.addEventListener('change', updateMotion);

  function mount() {
    if (document.body && !frame.isConnected) document.body.append(frame);
  }
  let layout = { collapsed: true, height: 50 };
  function fitPanel() {
    let width = layout.collapsed ? 194 : layout.reviewing ? 394 : 332;
    let height = layout.height;
    let dockLeft = false;
    if (layout.bounds) {
      const rightSpace = innerWidth - layout.bounds.right - 20;
      const leftSpace = layout.bounds.left - 20;
      const readableWidth = Math.min(width, layout.reviewing ? 310 : 270);
      const belowBoard = innerHeight - layout.bounds.bottom - 20;
      if (rightSpace >= readableWidth) width = Math.min(width, rightSpace);
      else if (leftSpace >= readableWidth) {
        dockLeft = true;
        width = Math.min(width, leftSpace);
      } else if (belowBoard >= Math.min(height, 230)) {
        height = Math.min(height, belowBoard);
      }
    }
    frame.style.left = dockLeft ? 'max(12px,env(safe-area-inset-left))' : 'auto';
    frame.style.right = dockLeft ? 'auto' : 'max(12px,env(safe-area-inset-right))';
    frame.style.width = `${Math.min(width, Math.max(1, innerWidth - 24))}px`;
    frame.style.height = `${Math.min(Math.max(50, height), Math.max(1, innerHeight - 24))}px`;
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
