"use client";

import { useEffect, useRef, useState } from "react";

const TRIGGER_THRESHOLD = 72;
const MAX_PULL = 120;
const INTERACTIVE_SELECTOR =
  "input, textarea, select, option, [contenteditable='true'], [role='dialog']";

export function PullToRefresh() {
  const [pullDistance, setPullDistance] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const activeRef = useRef(false);
  const pulledRef = useRef(false);
  const startYRef = useRef(0);
  const startXRef = useRef(0);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const canStartFromTarget = (target: EventTarget | null) => {
      if (refreshingRef.current) return false;
      if (typeof window === "undefined" || window.scrollY > 2) return false;
      if (document.querySelector("[role='dialog']")) return false;
      if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) {
        return false;
      }
      return true;
    };

    const beginPull = (x: number, y: number) => {
      activeRef.current = true;
      pulledRef.current = false;
      startXRef.current = x;
      startYRef.current = y;
      pullRef.current = 0;
    };

    const updatePull = (x: number, y: number, preventNative?: () => void) => {
      if (!activeRef.current || refreshingRef.current) return;

      const dy = y - startYRef.current;
      const dx = x - startXRef.current;

      if (!pulledRef.current) {
        if (window.scrollY > 2 || dy < 0) {
          activeRef.current = false;
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
          activeRef.current = false;
          return;
        }
        if (dy < 8) return;
        pulledRef.current = true;
        setIsDragging(true);
      }

      if (dy <= 0) {
        pullRef.current = 0;
        setPullDistance(0);
        return;
      }

      preventNative?.();
      const damped = Math.min(MAX_PULL, dy * 0.48);
      pullRef.current = damped;
      setPullDistance(damped);
    };

    const finishPull = () => {
      if (!activeRef.current) return;
      activeRef.current = false;
      setIsDragging(false);

      if (pulledRef.current && pullRef.current >= TRIGGER_THRESHOLD && !refreshingRef.current) {
        refreshingRef.current = true;
        pullRef.current = TRIGGER_THRESHOLD;
        setRefreshing(true);
        setPullDistance(TRIGGER_THRESHOLD);
        reloadTimerRef.current = setTimeout(() => {
          window.location.reload();
        }, 420);
        return;
      }

      pulledRef.current = false;
      pullRef.current = 0;
      setPullDistance(0);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (!canStartFromTarget(e.target)) return;
      beginPull(e.touches[0].clientX, e.touches[0].clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      updatePull(e.touches[0].clientX, e.touches[0].clientY, () => {
        if (e.cancelable) e.preventDefault();
      });
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (!canStartFromTarget(e.target)) return;
      if (e.target instanceof Element && e.target.closest("a, button, video")) {
        return;
      }
      beginPull(e.clientX, e.clientY);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!activeRef.current) return;
      if ((e.buttons & 1) === 0) {
        finishPull();
        return;
      }
      updatePull(e.clientX, e.clientY, () => {
        window.getSelection()?.removeAllRanges();
      });
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", finishPull, { passive: true });
    window.addEventListener("touchcancel", finishPull, { passive: true });
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", finishPull);

    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", finishPull);
      window.removeEventListener("touchcancel", finishPull);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", finishPull);
    };
  }, []);

  const visible = refreshing || pullDistance > 4;
  const readyToRefresh = refreshing || pullDistance >= TRIGGER_THRESHOLD;
  const progress = Math.min(1, pullDistance / TRIGGER_THRESHOLD);
  const translateY = refreshing
    ? 16
    : visible
      ? Math.min(28, -44 + pullDistance * 0.85)
      : -72;

  return (
    <div
      aria-live="polite"
      aria-hidden={!visible}
      style={{ transform: `translate3d(-50%, ${translateY}px, 0)` }}
      className={`pointer-events-none fixed top-0 left-1/2 z-50 flex items-center gap-2.5 rounded-full border px-4 py-2 text-xs font-semibold shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-xl ${
        isDragging ? "transition-opacity duration-150" : "transition-all duration-300 ease-out"
      } ${
        visible ? "opacity-100" : "opacity-0"
      } ${
        readyToRefresh
          ? "border-brand-400/60 bg-ink-900/95 text-mist-50"
          : "border-white/15 bg-ink-900/90 text-mist-200"
      }`}
    >
      <span
        className={`grid size-5 place-items-center ${
          readyToRefresh ? "text-aqua-300" : "text-brand-400"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          style={
            refreshing ? undefined : { transform: `rotate(${Math.round(progress * 240)}deg)` }
          }
          className={`size-4 ${refreshing ? "animate-spin" : "transition-transform duration-75"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
      </span>
      <span>
        {refreshing
          ? "Refreshing…"
          : readyToRefresh
            ? "Release to refresh"
            : "Pull down to refresh"}
      </span>
    </div>
  );
}
