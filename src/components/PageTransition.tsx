import { useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

// React Router's key for the entry a visit starts on.
const FIRST_ENTRY_KEY = "default";

// Page-enter fade via the shared `animate-fade-in` keyframe (tailwind.config.ts).
// prefers-reduced-motion is honored globally in index.css, which zeroes all
// animation durations — so no per-component reduced-motion branch is needed.
//
// The page a visit opens on doesn't fade: its static HTML is already on screen,
// and fading it in again would blink.
const PageTransition = ({ children }: { children: ReactNode }) => {
  const { key } = useLocation();
  // Fixed at mount, or a filter that updates the URL would start the animation.
  const [isFirstPage] = useState(key === FIRST_ENTRY_KEY);

  return <div className={isFirstPage ? undefined : "animate-fade-in"}>{children}</div>;
};

export default PageTransition;
