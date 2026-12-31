import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { preloadAllPages, preloadPage } from "./pages/registry";
import "./index.css";

// Other pages' code waits this long, so it doesn't compete with this page's
// data on a slow connection. A click before then loads its page on demand.
const PRELOAD_DELAY_MS = 3000;

// Safari has no requestIdleCallback, so there it runs straight away.
function onIdle(run: () => void) {
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(run);
  } else {
    run();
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
    setTimeout(() => onIdle(preloadAllPages), PRELOAD_DELAY_MS);
  }
}

start();
