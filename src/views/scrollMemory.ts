import { useCallback, useRef } from "react";

/**
 * ビューごとのスクロール位置（#343）。ビューを替えると前のビューは外す（描き直しを止めるため）ので、位置はここに残し、
 * 同じビューに戻ったときに戻す。アプリを閉じたら忘れる（保存するのはビューの種類だけ）
 */
const memory = new Map<string, { top: number; left: number }>();

/** スクロールする要素に付ける ref。付いたときに前の位置へ戻し、動くたびに覚える */
export function useScrollMemory(key: string) {
  const off = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    off.current?.();
    off.current = null;
    if (!el) return;
    const at = memory.get(key);
    if (at) { el.scrollTop = at.top; el.scrollLeft = at.left; }
    const keep = () => memory.set(key, { top: el.scrollTop, left: el.scrollLeft });
    el.addEventListener("scroll", keep, { passive: true });
    off.current = () => el.removeEventListener("scroll", keep);
  }, [key]);
}
