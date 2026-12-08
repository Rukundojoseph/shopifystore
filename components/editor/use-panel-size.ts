"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export const clampWidth = (w: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, w)));

type Options = { min: number; max: number; initial: number; side: "left" | "right" };

/**
 * A resizable, collapsible editor side panel. Width and collapsed state are
 * remembered per browser. Drag the handle to resize; double-click it to reset.
 */
export function usePanelSize(key: string, { min, max, initial, side }: Options) {
  const storageKey = `sh_editor_panel_${key}`;
  const [width, setWidth] = useState(initial);
  const [collapsed, setCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const loaded = useRef(false);

  // Restore after mount (localStorage isn't available during server render).
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as { width?: number; collapsed?: boolean } | null;
      if (saved?.width) setWidth(clampWidth(saved.width, min, max));
      if (typeof saved?.collapsed === "boolean") setCollapsed(saved.collapsed);
    } catch {
      // ignore unreadable values
    }
    loaded.current = true;
  }, [storageKey, min, max]);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ width, collapsed }));
    } catch {
      // storage full or blocked
    }
  }, [storageKey, width, collapsed]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startW = width;
      setDragging(true);
      document.body.classList.add("sh-resizing");
      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        setWidth(clampWidth(side === "left" ? startW + dx : startW - dx, min, max));
      };
      const up = () => {
        setDragging(false);
        document.body.classList.remove("sh-resizing");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [width, side, min, max],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 48 : 16;
      const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
      const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
      if (e.key === grow) setWidth((w) => clampWidth(w + step, min, max));
      else if (e.key === shrink) setWidth((w) => clampWidth(w - step, min, max));
      else return;
      e.preventDefault();
    },
    [side, min, max],
  );

  const handleProps = {
    role: "separator" as const,
    "aria-orientation": "vertical" as const,
    "aria-valuemin": min,
    "aria-valuemax": max,
    "aria-valuenow": width,
    "aria-label": `Resize ${side} panel`,
    title: "Drag to resize · double-click to reset",
    tabIndex: 0,
    onPointerDown,
    onKeyDown,
    onDoubleClick: () => setWidth(initial),
    "data-dragging": dragging || undefined,
  };

  return { width, collapsed, setCollapsed, dragging, handleProps };
}
