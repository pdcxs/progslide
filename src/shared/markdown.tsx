import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import katex from 'katex';
import { markdownPlainText, parseMarkdownBlocks, type MarkdownBlock } from './markdownBlocks';

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'html',
    });
  } catch {
    return tex;
  }
}

function safeHref(href: string): string | null {
  const trimmed = href.trim();
  if (/^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(trimmed)) return trimmed;
  return null;
}

function inline(text: string, keyPrefix = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  let key = 0;
  const pattern =
    /(`+)([^`]+?)\1|\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\n]+?)\*|_([^_\n]+?)_|\[([^\]]+)\]\(([^)\s]+)\)|\\\((.+?)\\\)|\$([^$\n]+?)\$/g;
  let last = 0;
  const pushPlain = (value: string) => {
    if (!value) return;
    const pieces = value.split('\n');
    pieces.forEach((piece, i) => {
      if (i > 0) out.push(<br key={`${keyPrefix}-br-${key++}`} />);
      if (piece) out.push(<Fragment key={`${keyPrefix}-t-${key++}`}>{piece}</Fragment>);
    });
  };
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text))) {
    pushPlain(text.slice(last, m.index));
    if (m[2] !== undefined) {
      out.push(
        <code className="md-inline-code" key={`${keyPrefix}-c-${key++}`}>
          {m[2]}
        </code>,
      );
    } else if (m[3] !== undefined || m[4] !== undefined) {
      out.push(<strong key={`${keyPrefix}-b-${key++}`}>{inline(m[3] ?? m[4], `${keyPrefix}-b${key}`)}</strong>);
    } else if (m[5] !== undefined || m[6] !== undefined) {
      out.push(<em key={`${keyPrefix}-e-${key++}`}>{inline(m[5] ?? m[6], `${keyPrefix}-e${key}`)}</em>);
    } else if (m[7] !== undefined) {
      const href = safeHref(m[8]);
      if (href) {
        out.push(
          <a
            key={`${keyPrefix}-a-${key++}`}
            href={href}
            target={href.startsWith('#') ? undefined : '_blank'}
            rel="noreferrer noopener"
          >
            {inline(m[7], `${keyPrefix}-a${key}`)}
          </a>,
        );
      } else {
        out.push(<Fragment key={`${keyPrefix}-x-${key++}`}>{m[0]}</Fragment>);
      }
    } else if (m[9] !== undefined || m[10] !== undefined) {
      out.push(
        <span
          className="md-math-inline"
          key={`${keyPrefix}-m-${key++}`}
          dangerouslySetInnerHTML={{ __html: renderMath(m[9] ?? m[10] ?? '', false) }}
        />,
      );
    }
    last = m.index + m[0].length;
  }
  pushPlain(text.slice(last));
  return out;
}

export type VisibleTextUnits = Record<string, number>;

function countFor(visible: VisibleTextUnits | undefined, id: string, total: number): number {
  if (!visible) return total;
  const count = visible[id];
  if (count === undefined) return total;
  return Math.max(0, Math.min(total, count));
}

function sliceChars(text: string, count: number): string {
  return Array.from(text).slice(0, count).join('');
}

function renderMarkdownBlocks(
  blocks: MarkdownBlock[],
  visible?: VisibleTextUnits,
  motion = true,
): ReactNode[] {
  const out: ReactNode[] = [];
  blocks.forEach((block, blockIndex) => {
    if (block.type === 'hr') {
      out.push(<hr className="md-hr" key={block.id} data-md-key={motion ? block.id : undefined} />);
      return;
    }
    if (block.type === 'list') {
      const visibleItems: ReactNode[] = [];
      block.items.forEach((item, idx) => {
        const plain = markdownPlainText(item.text);
        const total = Array.from(plain).length;
        const count = countFor(visible, item.id, total);
        if (count <= 0) return;
        const full = count >= total;
        visibleItems.push(
          <li key={item.id} value={block.ordered ? idx + 1 : undefined} data-md-key={motion ? item.id : undefined}>
            {full ? (
              inline(item.text, `li${blockIndex}-${idx}`)
            ) : (
              <>
                {sliceChars(plain, count)}
                <span className="md-type-caret" aria-hidden="true" />
              </>
            )}
          </li>,
        );
      });
      if (visibleItems.length === 0) return;
      if (block.ordered) {
        out.push(
          <ol className="md-list md-ordered" key={block.id}>
            {visibleItems}
          </ol>,
        );
      } else {
        out.push(
          <ul className="md-list" key={block.id}>
            {visibleItems}
          </ul>,
        );
      }
      return;
    }
    if (block.type === 'code') {
      const plain = block.text;
      const total = Array.from(plain).length;
      const count = countFor(visible, block.id, total);
      if (count <= 0) return;
      const full = count >= total;
      out.push(
        <pre className="md-code-block" key={block.id} data-lang={block.lang || undefined} data-md-key={motion ? block.id : undefined}>
          <code>
            {full ? plain : sliceChars(plain, count)}
            {!full && <span className="md-type-caret" aria-hidden="true" />}
          </code>
        </pre>,
      );
      return;
    }
    if (block.type === 'math') {
      const plain = block.text;
      const total = Array.from(plain).length;
      const count = countFor(visible, block.id, total);
      if (count <= 0) return;
      if (count >= total) {
        out.push(
          <div
            className="md-math-block"
            key={block.id}
            data-md-key={motion ? block.id : undefined}
            dangerouslySetInnerHTML={{ __html: renderMath(block.text, true) }}
          />,
        );
      } else {
        out.push(
          <div className="md-math-block md-typing" key={block.id} data-md-key={motion ? block.id : undefined}>
            {sliceChars(plain, count)}
            <span className="md-type-caret" aria-hidden="true" />
          </div>,
        );
      }
      return;
    }
    if (block.type === 'quote') {
      const plain = block.raw
        .split('\n')
        .map((line) => markdownPlainText(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')))
        .join('\n');
      const total = Array.from(plain).length;
      const count = countFor(visible, block.id, total);
      if (count <= 0) return;
      if (count >= total) {
        out.push(
          <blockquote className="md-quote" key={block.id} data-md-key={motion ? block.id : undefined}>
            {renderMarkdownBlocks(parseMarkdownBlocks(block.raw), undefined, false)}
          </blockquote>,
        );
      } else {
        out.push(
          <blockquote className="md-quote md-typing" key={block.id} data-md-key={motion ? block.id : undefined}>
            {sliceChars(plain, count)}
            <span className="md-type-caret" aria-hidden="true" />
          </blockquote>,
        );
      }
      return;
    }
    if (block.type === 'heading') {
      const plain = markdownPlainText(block.text);
      const total = Array.from(plain).length;
      const count = countFor(visible, block.id, total);
      if (count <= 0) return;
      if (count >= total) {
        out.push(renderHeading(block, blockIndex, motion));
      } else {
        const level = Math.min(4, block.level);
        const Tag = (`h${level}` as 'h1' | 'h2' | 'h3' | 'h4');
        out.push(
          <Tag className={`md-h md-h${level} md-typing`} key={block.id} data-md-key={motion ? block.id : undefined}>
            {sliceChars(plain, count)}
            <span className="md-type-caret" aria-hidden="true" />
          </Tag>,
        );
      }
      return;
    }
    // paragraph
    const plain = markdownPlainText(block.text);
    const total = Array.from(plain).length;
    const count = countFor(visible, block.id, total);
    if (count <= 0) return;
    if (count >= total) {
      out.push(
        <p className="md-p" key={block.id} data-md-key={motion ? block.id : undefined}>
          {inline(block.text, `p${blockIndex}`)}
        </p>,
      );
    } else {
      out.push(
        <p className="md-p md-typing" key={block.id} data-md-key={motion ? block.id : undefined}>
          {sliceChars(plain, count)}
          <span className="md-type-caret" aria-hidden="true" />
        </p>,
      );
    }
  });
  return out;
}

function renderHeading(
  block: Extract<MarkdownBlock, { type: 'heading' }>,
  blockIndex: number,
  motion = true,
): ReactNode {
  const level = Math.min(4, block.level);
  const Tag = (`h${level}` as 'h1' | 'h2' | 'h3' | 'h4');
  return (
    <Tag className={`md-h md-h${level}`} key={block.id} data-md-key={motion ? block.id : undefined}>
      {inline(block.text, `h${blockIndex}`)}
    </Tag>
  );
}

export function renderMarkdown(source: string, visible?: VisibleTextUnits): ReactNode[] {
  return renderMarkdownBlocks(parseMarkdownBlocks(source), visible);
}

interface MarkdownLayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function markdownLayoutBox(el: HTMLElement, root: HTMLElement): MarkdownLayoutBox {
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

export function MarkdownView({
  source,
  className = '',
  visibleChars,
}: {
  source: string;
  className?: string;
  visibleChars?: VisibleTextUnits;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<Map<string, MarkdownLayoutBox> | null>(null);
  const animationsRef = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-md-key]'));
    const next = new Map<string, MarkdownLayoutBox>();
    for (const node of nodes) {
      const key = node.dataset.mdKey;
      if (key) next.set(key, markdownLayoutBox(node, root));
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

    // FLIP: capture the current visual positions, cancel our old transforms and
    // measure the freshly committed layout. Existing blocks slide from their
    // previous position to the new one; newly revealed blocks also fade in.
    const visual = new Map<string, DOMRect>();
    for (const node of nodes) {
      const key = node.dataset.mdKey;
      if (key) visual.set(key, node.getBoundingClientRect());
    }
    for (const animation of animationsRef.current) animation.cancel();
    animationsRef.current = [];
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      layoutRef.current = next;
      return;
    }
    for (const node of nodes) {
      const key = node.dataset.mdKey;
      if (!key) continue;
      const before = previous.get(key);
      const newRect = node.getBoundingClientRect();
      if (before) {
        const after = next.get(key);
        const current = visual.get(key);
        if (!after || !current) continue;
        const layoutPerScreen = node.offsetHeight > 0 && newRect.height > 0 ? node.offsetHeight / newRect.height : 1;
        // Old layout delta + any remaining transform from the previous animation
        // gives a seamless hand-off when rapid typing updates retarget the motion.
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
  }, [source, visibleChars]);

  return (
    <div className={`md-body ${className}`} ref={bodyRef}>
      {renderMarkdown(source, visibleChars)}
    </div>
  );
}
