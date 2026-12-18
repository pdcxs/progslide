import { Fragment, type ReactNode } from 'react';

function safeHref(href: string): string | null {
  const trimmed = href.trim();
  if (/^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(trimmed)) return trimmed;
  return null;
}

function inline(text: string, keyPrefix = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  let key = 0;
  const pattern =
    /(`+)([^`]+?)\1|\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\n]+?)\*|_([^_\n]+?)_|\[([^\]]+)\]\(([^)\s]+)\)/g;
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
    }
    last = m.index + m[0].length;
  }
  pushPlain(text.slice(last));
  return out;
}

function isBlockStart(line: string): boolean {
  return (
    /^\s*```/.test(line) ||
    /^#{1,4}\s+/.test(line) ||
    /^\s*>\s?/.test(line) ||
    /^\s*[-*+]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)
  );
}

/**
 * A deliberately small, safe Markdown subset for presentation text.
 * Everything is rendered as React nodes; raw HTML is never interpreted.
 */
export function renderMarkdown(source: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const lang = line.trim().replace(/^```/, '').trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push(
        <pre className="md-code-block" key={`b-${key++}`} data-lang={lang || undefined}>
          <code>{body.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = Math.min(4, heading[1].length);
      const content = inline(heading[2], `h${key}`);
      const Tag = (`h${level}` as 'h1' | 'h2' | 'h3' | 'h4');
      out.push(
        <Tag className={`md-h md-h${level}`} key={`b-${key++}`}>
          {content}
        </Tag>,
      );
      i++;
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push(<hr className="md-hr" key={`b-${key++}`} />);
      i++;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(
        <blockquote className="md-quote" key={`b-${key++}`}>
          {renderMarkdown(body.join('\n'))}
        </blockquote>,
      );
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      out.push(
        <ul className="md-list" key={`b-${key++}`}>
          {items.map((item, idx) => (
            <li key={idx}>{inline(item, `ul${key}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      out.push(
        <ol className="md-list md-ordered" key={`b-${key++}`}>
          {items.map((item, idx) => (
            <li key={idx}>{inline(item, `ol${key}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }
    const paragraph: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    out.push(
      <p className="md-p" key={`b-${key++}`}>
        {inline(paragraph.join('\n'), `p${key}`)}
      </p>,
    );
  }
  return out;
}

export function MarkdownView({ source, className = '' }: { source: string; className?: string }) {
  return <div className={`md-body ${className}`}>{renderMarkdown(source)}</div>;
}
