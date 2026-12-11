// Website only: installs the service worker that keeps every game on the device,
// so Gameroom also works offline once added to the Home Screen.
export function registerOfflineApp(swUrl: string) {
  if (import.meta.env.MODE === "offline" || !import.meta.env.PROD) return;
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(swUrl).catch(() => {});
  });
}
