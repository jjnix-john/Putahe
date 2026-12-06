type NetworkListener = (isOffline: boolean) => void;

const listeners = new Set<NetworkListener>();
let _isOffline =
  typeof navigator !== "undefined" && typeof navigator.onLine === "boolean"
    ? !navigator.onLine
    : false;

let _webListenersAttached = false;

function ensureWebListeners(): void {
  if (_webListenersAttached) return;
  if (
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function"
  ) {
    _webListenersAttached = true;
    window.addEventListener("offline", () => setOfflineState(true));
    window.addEventListener("online", () => setOfflineState(false));
  }
}

export function setOfflineState(offline: boolean): void {
  if (_isOffline === offline) return;
  _isOffline = offline;
  for (const listener of listeners) {
    listener(_isOffline);
  }
}

export function getOfflineState(): boolean {
  ensureWebListeners();
  return _isOffline;
}

export function subscribeOfflineState(listener: NetworkListener): () => void {
  ensureWebListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
