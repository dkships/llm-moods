import { lazy, useState, type ComponentType } from "react";

export interface LazyPage {
  Page: ComponentType;
  /** Download the page's code now; rendering it afterwards never shows a fallback. */
  preload: () => Promise<void>;
}

/**
 * React.lazy shows its fallback for a moment even when the code has already
 * arrived. The static HTML already shows the page, so that moment would be a
 * visible flash. A preloaded page renders directly instead.
 */
export function lazyPage(load: () => Promise<{ default: ComponentType }>): LazyPage {
  let loaded: ComponentType | null = null;
  const LazyComponent = lazy(load);

  const Page = () => {
    // Fixed at mount: switching component types mid-life would reset the page.
    const [Component] = useState<ComponentType>(() => loaded ?? LazyComponent);
    return <Component />;
  };

  const preload = async () => {
    loaded = (await load()).default;
  };

  return { Page, preload };
}
