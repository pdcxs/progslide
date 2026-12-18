import { useLayoutEffect, useRef, type DependencyList, type RefObject } from 'react';

interface ReflowLayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function layoutBox(el: HTMLElement, root: HTMLElement): ReflowLayoutBox {
  // offset* ignores CSS transforms, so in-flight FLIP animations never pollute
  // the next layout measurement. Accumulate the offsetParent chain to get a
  // stable position in layout pixels (the artboard itself may be scaled).
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/**
 * FLIP motion for elements selected inside a root. The caller supplies stable
 * keys (via `getKey`) and the render dependencies that may change layout.
 * Existing nodes slide from their current visual position to the new layout;
 * newly mounted nodes fade/slide in. In-flight transforms are handed off when
 * rapid typing updates retarget the motion.
 */
export function useReflowMotion(
  rootRef: RefObject<HTMLElement | null>,
  selector: string,
  getKey: (element: HTMLElement) => string | undefined,
  dependencies: DependencyList,
): void {
  const layoutRef = useRef<Map<string, ReflowLayoutBox> | null>(null);
  const animationsRef = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>(selector));
    const next = new Map<string, ReflowLayoutBox>();
    for (const node of nodes) {
      const key = getKey(node);
      if (key) next.set(key, layoutBox(node, root));
    }
    const previous = layoutRef.current;
    if (previous === null) {
      layoutRef.current = next;
      return;
    }
    let changed = next.size !== previous.size;
    if (!changed) {
      for (const [key, box] of next) {
        const before = previous.get(key);
        if (
          !before ||
          Math.abs(before.x - box.x) > 0.01 ||
          Math.abs(before.y - box.y) > 0.01 ||
          Math.abs(before.w - box.w) > 0.01 ||
          Math.abs(before.h - box.h) > 0.01
        ) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;

    const visual = new Map<string, DOMRect>();
    for (const node of nodes) {
      const key = getKey(node);
      if (key) visual.set(key, node.getBoundingClientRect());
    }
    for (const animation of animationsRef.current) animation.cancel();
    animationsRef.current = [];
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      layoutRef.current = next;
      return;
    }
    for (const node of nodes) {
      const key = getKey(node);
      if (!key) continue;
      const before = previous.get(key);
      const newRect = node.getBoundingClientRect();
      if (before) {
        const after = next.get(key);
        const current = visual.get(key);
        if (!after || !current) continue;
        const layoutPerScreen = node.offsetHeight > 0 && newRect.height > 0 ? node.offsetHeight / newRect.height : 1;
        const dx = before.x - after.x + (current.left - newRect.left) * layoutPerScreen;
        const dy = before.y - after.y + (current.top - newRect.top) * layoutPerScreen;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          const animation = node.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }],
            { duration: 380, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
          );
          animation.id = `md-layout-${key}`;
          animationsRef.current.push(animation);
        }
      } else {
        const animation = node.animate(
          [
            { opacity: 0, transform: 'translateY(10px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          { duration: 320, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
        );
        animation.id = `md-enter-${key}`;
        animationsRef.current.push(animation);
      }
    }
    layoutRef.current = next;
  }, dependencies);
}
