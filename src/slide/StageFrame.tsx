import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * The slide is authored on a fixed 1280 x 720 artboard. StageFrame scales that
 * artboard to fit its parent without changing how anything inside lays out.
 */
export function StageFrame({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      setScale(Math.min(rect.width / 1280, rect.height / 720));
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    update();
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={outerRef} className={`stage-frame ${className}`} style={style}>
      <div
        className="stage-frame-artboard"
        style={{ width: 1280, height: 720, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}
