import type { ProjectFonts, ProjectFontSizes } from './types';

/** Same fallback stacks as base.css; custom families are prepended at runtime. */
export const DEFAULT_UI_FONT_STACK =
  "'Manrope Variable', 'Manrope', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";
export const DEFAULT_CODE_FONT_STACK =
  "'JetBrains Mono Variable', 'JetBrains Mono', 'Cascadia Code', Consolas, 'SFMono-Regular', monospace";

/** Keep a CSS font-family list but never allow it to escape the variable value. */
export function sanitizeFontFamily(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\\{};<>`\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function resolveProjectFonts(fonts: ProjectFonts | undefined): { ui: string; code: string } {
  return {
    ui: sanitizeFontFamily(fonts?.ui),
    code: sanitizeFontFamily(fonts?.code),
  };
}

export const DEFAULT_PROJECT_FONT_SIZES = {
  code: 13.5,
  ui: 12,
  markdown: 23,
} as const;

export const PROJECT_FONT_SIZE_LIMITS = {
  code: { min: 9, max: 22, step: 0.5 },
  ui: { min: 9, max: 18, step: 0.5 },
  markdown: { min: 16, max: 36, step: 1 },
} as const;

type FontSizeKey = keyof typeof DEFAULT_PROJECT_FONT_SIZES;

function resolveFontSize(key: FontSizeKey, value: unknown): number {
  const limits = PROJECT_FONT_SIZE_LIMITS[key];
  const fallback = DEFAULT_PROJECT_FONT_SIZES[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(limits.max, Math.max(limits.min, value));
}

export function resolveProjectFontSizes(fontSizes: ProjectFontSizes | undefined): {
  code: number;
  ui: number;
  markdown: number;
} {
  return {
    code: resolveFontSize('code', fontSizes?.code),
    ui: resolveFontSize('ui', fontSizes?.ui),
    markdown: resolveFontSize('markdown', fontSizes?.markdown),
  };
}

function px(value: number): string {
  return `${Number(value.toFixed(4))}px`;
}

/** CSS variables for baseline sizes and proportional derived metrics. */
export function projectFontSizeCssVars(fontSizes: ProjectFontSizes | undefined): Record<string, string> {
  const sizes = resolveProjectFontSizes(fontSizes);
  return {
    '--project-code-fs': px(sizes.code),
    '--code-scale': String(sizes.code / 13.5),
    '--project-code-lh': px((sizes.code * 24) / 13.5),
    '--project-code-ln-fs': px((sizes.code * 11) / 13.5),
    '--ui-scale': String(sizes.ui / 12),
    '--markdown-base': px(sizes.markdown),
    '--markdown-hero-base': px((sizes.markdown * 26) / 23),
    '--markdown-content-title': px((sizes.markdown * 55) / 23),
    '--markdown-hero-title': px((sizes.markdown * 76) / 23),
  };
}

/** CSS custom properties applied to slides and playback chrome. */
export function projectFontCssVars(
  fonts: ProjectFonts | undefined,
  fontSizes?: ProjectFontSizes,
): Record<string, string> {
  const resolved = resolveProjectFonts(fonts);
  const vars: Record<string, string> = {};
  if (resolved.ui) vars['--font-ui'] = `${resolved.ui}, ${DEFAULT_UI_FONT_STACK}`;
  if (resolved.code) vars['--font-mono'] = `${resolved.code}, ${DEFAULT_CODE_FONT_STACK}`;
  return { ...vars, ...projectFontSizeCssVars(fontSizes) };
}
