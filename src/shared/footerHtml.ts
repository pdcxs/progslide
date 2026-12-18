import { formatPageNumber } from './types';

const ALLOWED_TAGS = new Set([
  'span', 'b', 'strong', 'i', 'em', 'u', 's', 'small', 'code', 'kbd', 'br', 'sub', 'sup',
]);
const DROP_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'link', 'meta', 'base',
  'form', 'input', 'textarea', 'select', 'option', 'button', 'img', 'picture', 'video', 'audio',
  'source', 'track', 'canvas', 'svg', 'math',
]);
const ALLOWED_CLASSES = new Set(['ps-footer-glyph', 'ps-footer-accent']);
const ALLOWED_STYLE_PROPERTIES = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height',
  'letter-spacing', 'text-transform', 'text-decoration', 'text-decoration-color', 'opacity', 'padding',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin', 'margin-top',
  'margin-right', 'margin-bottom', 'margin-left', 'border', 'border-color', 'border-width',
  'border-style', 'border-radius', 'vertical-align', 'text-shadow', 'display', 'align-items', 'gap',
  'white-space',
]);
const UNSAFE_STYLE_VALUE = /(?:url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|-moz-binding)/i;

function sanitizeFooterStyle(style: string): string {
  return style
    .split(';')
    .map((declaration) => {
      const colon = declaration.indexOf(':');
      if (colon < 1) return '';
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      if (!value || !ALLOWED_STYLE_PROPERTIES.has(property) || UNSAFE_STYLE_VALUE.test(value)) return '';
      return `${property}: ${value}`;
    })
    .filter(Boolean)
    .join('; ');
}

function escapePlainFooter(html: string): string {
  return html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Sanitize user-authored inline footer HTML.
 * Only small formatting tags, safe inline style properties and two built-in
 * accent classes survive; scripts/events/external resources are removed.
 * The fallback is used only in non-browser environments (server rendering/tests).
 */
export function sanitizeFooterHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return escapePlainFooter(html);
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const root = doc.body;
  const clean = (parent: Node) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) continue;
      if (node.nodeType !== Node.ELEMENT_NODE) {
        node.parentNode?.removeChild(node);
        continue;
      }
      const element = node as HTMLElement;
      const tag = element.tagName.toLowerCase();
      if (DROP_TAGS.has(tag)) {
        element.remove();
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        clean(element);
        const holder = element.parentNode;
        if (holder) {
          while (element.firstChild) holder.insertBefore(element.firstChild, element);
          holder.removeChild(element);
        }
        continue;
      }
      for (const attribute of Array.from(element.attributes)) {
        const name = attribute.name.toLowerCase();
        if (name === 'style') {
          const style = sanitizeFooterStyle(attribute.value);
          if (style) element.setAttribute('style', style);
          else element.removeAttribute('style');
        } else if (name === 'class') {
          const classes = attribute.value.split(/\s+/).filter((name) => ALLOWED_CLASSES.has(name));
          if (classes.length) element.setAttribute('class', classes.join(' '));
          else element.removeAttribute('class');
        } else {
          element.removeAttribute(attribute.name);
        }
      }
      clean(element);
    }
  };
  clean(root);
  return root.innerHTML;
}

/** Expand {page}/{total} tokens and return sanitized inline HTML. */
export function renderFooterTemplate(template: string, page: number, total: number): string {
  return sanitizeFooterHtml(formatPageNumber(template, page, total));
}

/**
 * Project-wide top-corner text tokens. {hash}/{shortHash}, {fullHash} and
 * {repo} are empty on non-commit slides; page tokens work everywhere.
 */
export function renderSlideCornerTemplate(
  template: string,
  page: number,
  total: number,
  tokens: { hash?: string; fullHash?: string; repo?: string } = {},
): string {
  const withTokens = template.replace(
    /\{(hash|shortHash|fullHash|repo)\}/g,
    (_match, token: 'hash' | 'shortHash' | 'fullHash' | 'repo') => {
      if (token === 'fullHash') return tokens.fullHash ?? '';
      if (token === 'repo') return tokens.repo ?? '';
      return tokens.hash ?? '';
    },
  );
  return renderFooterTemplate(withTokens, page, total);
}

/**
 * Custom top-right commit corner text. {hash}/{shortHash} expand to the short
 * hash, {fullHash} to the full hash, and page tokens work as in the footer.
 */
export function renderCommitCornerTemplate(
  template: string,
  hash: string,
  fullHash: string,
  page: number,
  total: number,
): string {
  return renderSlideCornerTemplate(template, page, total, { hash, fullHash });
}
