import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { preloadAllPages, preloadPage } from "./pages/registry";
import "./index.css";

// Browsers without requestIdleCallback (Safari) wait this long instead.
const IDLE_FALLBACK_MS = 2000;

function onIdle(run: () => void) {
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(run);
  } else {
    setTimeout(run, IDLE_FALLBACK_MS);
  }
}

function isSavingData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

// The static HTML already shows this page's layout. Keep it up until the
// page's code is here, so React replaces it once instead of twice. If the
// download fails, render anyway: the error boundary explains what happened.
async function start() {
  await preloadPage(window.location.pathname).catch(() => {});
  createRoot(document.getElementById("root")!).render(<App />);

  if (!isSavingData()) {
    onIdle(preloadAllPages);
  }
}

start();
