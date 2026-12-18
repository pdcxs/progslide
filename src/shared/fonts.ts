import type { ProjectFonts } from './types';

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

/** CSS custom properties applied to slides and playback chrome. */
export function projectFontCssVars(fonts: ProjectFonts | undefined): Record<string, string> {
  const resolved = resolveProjectFonts(fonts);
  const vars: Record<string, string> = {};
  if (resolved.ui) vars['--font-ui'] = `${resolved.ui}, ${DEFAULT_UI_FONT_STACK}`;
  if (resolved.code) vars['--font-mono'] = `${resolved.code}, ${DEFAULT_CODE_FONT_STACK}`;
  return vars;
}
