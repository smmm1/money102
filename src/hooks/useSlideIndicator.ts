import { useLayoutEffect, useRef, useState } from "react";

// Measures the selected tab so one indicator can glide between tabs
// (the "tabs sliding" pattern: a pill follows the active tab).
export function useSlideIndicator(activeKey: string) {
  const navRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const active = nav.querySelector<HTMLElement>('[aria-selected="true"]');
      setBox(active ? { left: active.offsetLeft, width: active.offsetWidth } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeKey]);

  return { navRef, box };
}
