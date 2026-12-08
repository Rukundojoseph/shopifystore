"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Fades and lifts its content into view the first time it scrolls on screen.
 * Children with a `--d` style (e.g. style={{ "--d": "120ms" }}) are staggered.
 * Content stays visible without JavaScript and for reduced-motion users.
 */
export function Reveal({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "ul" }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.classList.add("sh-reveal");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add("sh-in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    // @ts-expect-error — ref type differs per tag; all are HTMLElements
    <Tag ref={ref} className={className}>
      {children}
    </Tag>
  );
}
