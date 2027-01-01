import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { COLUMN_ORDER, type JobKey, type SortKey } from "@/lib/rankings";

const DEFAULT_JOB: JobKey = "epoch";
const QUERY_NAME = "by";

/** The ?by= word for each column. */
const QUERY_WORDS: Record<SortKey, string> = {
  epoch: "general",
  arena_web: "apps",
  arena_agent: "agents",
  arena_chat: "chat",
  ship_sense: "judgment",
  livebench: "code",
  price: "price",
};

interface Picked {
  /** The column the table is sorted by. */
  by: SortKey;
  /** The job the price chart shows: the last one picked, as price isn't a job. */
  job: JobKey;
}

const FIRST_PICK: Picked = { by: DEFAULT_JOB, job: DEFAULT_JOB };

function withPick({ job }: Picked, by: SortKey): Picked {
  return { by, job: by === "price" ? job : by };
}

function readQuery(search: string): SortKey {
  const word = new URLSearchParams(search).get(QUERY_NAME);
  return COLUMN_ORDER.find((key) => QUERY_WORDS[key] === word) ?? DEFAULT_JOB;
}

// Written straight to the address bar. A router navigation would make
// ScrollToTop jump to the top of the page and take focus off the button.
function writeAddress(by: SortKey) {
  const url = new URL(window.location.href);
  url.searchParams.delete(QUERY_NAME);
  if (by !== DEFAULT_JOB) {
    url.searchParams.set(QUERY_NAME, QUERY_WORDS[by]);
  }
  window.history.replaceState(window.history.state, "", url);
}

/**
 * The picked job, kept in the address as ?by=agents. The static page always
 * shows the default, and the page guard in prerender-routes.ts hides it when a
 * link names another job, so reading the query on the first render is safe.
 */
export function usePickedJob() {
  // The key changes on every navigation, including a link to this same page.
  const { key, search } = useLocation();
  const [picked, setPicked] = useState(() => withPick(FIRST_PICK, readQuery(search)));
  useEffect(() => {
    // The window's address, because the router doesn't see writeAddress.
    const timer = setTimeout(() => setPicked((last) => withPick(last, readQuery(window.location.search))));
    return () => clearTimeout(timer);
  }, [key]);

  const pick = useCallback((by: SortKey) => {
    setPicked((last) => withPick(last, by));
    writeAddress(by);
  }, []);

  return { ...picked, pick };
}
