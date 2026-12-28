import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource-variable/source-sans-3/wght.css";
import "@fontsource-variable/source-sans-3/wght-italic.css";
import "@fontsource-variable/source-serif-4/opsz.css";
import "./ancient-scripts.css";
import "./index.css";
import "./components/data-explorer/viz.css";
import { startTheme } from "@/hooks/use-dark-mode";
import { registerServiceWorker } from "@/lib/pwa/register";

// A page left open over a new release asks for files that are gone: it starts again on the new ones, once
window.addEventListener("vite:preloadError", (event) => {
  const last = Number(sessionStorage.getItem("restarted") ?? 0);
  if (Date.now() - last < 60_000 || !navigator.onLine) return;
  event.preventDefault();
  sessionStorage.setItem("restarted", String(Date.now()));
  window.location.reload();
});

startTheme();
createRoot(document.getElementById("root")!).render(<App />);

// PWA: register the service worker in production only (US-011). Dev relies on
// Vite HMR, which a service worker would interfere with. Runs after render so it
// never blocks first paint.
registerServiceWorker({ isProduction: import.meta.env.PROD }).then(async (registration) => {
  if (!registration) return;
  await navigator.serviceWorker.ready;
  // The files of a first visit came before there was anything to keep them
  const files = performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.startsWith(`${location.origin}/assets/`));
  const name = (await caches.keys()).find((each) => each.startsWith("pinakes-shell-"));
  if (!name) return;
  const shell = await caches.open(name);
  // A new build names its files anew, and those of the last are of no more use
  if (localStorage.getItem("pinakes-build") !== import.meta.url) {
    for (const request of await shell.keys()) if (new URL(request.url).pathname.startsWith("/assets/")) await shell.delete(request);
  }
  await shell.addAll(files);
  localStorage.setItem("pinakes-build", import.meta.url);
}).catch(() => {});
