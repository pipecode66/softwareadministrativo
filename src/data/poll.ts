export function pollVisible(load: () => Promise<void>, delay: number) {
  let busy = false;
  async function tick() {
    if (busy || document.hidden || !navigator.onLine) return;
    busy = true;
    try { await load(); } finally { busy = false; }
  }
  const timer = window.setInterval(tick, delay);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('online', tick);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('online', tick);
  };
}
