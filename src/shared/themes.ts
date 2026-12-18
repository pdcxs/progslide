export type Appearance = 'dark' | 'light';

export type ThemeFamilyId =
  | 'progslide'
  | 'tokyo-night'
  | 'catppuccin'
  | 'solarized'
  | 'github'
  | 'one'
  | 'dracula'
  | 'nord'
  | 'rose-pine'
  | 'monokai';

export interface ThemePalette {
  /** Large slide / page background. */
  bg: string;
  /** Code panes, terminal windows and deep wells. */
  bgCode: string;
  /** Cards, explorer, tabs. */
  surface: string;
  surface2: string;
  /** Backdrop behind the slide on the presentation canvas. */
  deckBg: string;
  text: string;
  textSoft: string;
  textMuted: string;
  textFaint: string;
  onAccent: string;
  accent: string;
  accent2: string;
  warn: string;
  delete: string;
  /** "r, g, b" triplet for subtle borders and tints. */
  borderRgb: string;
  /** "r, g, b" triplet for hover / soft overlay layers. */
  overlayRgb: string;
  keyword: string;
  string: string;
  fn: string;
  number: string;
  comment: string;
  operator: string;
  variable: string;
}

export interface ThemeVariant {
  name: string;
  palette: ThemePalette;
}

export interface ThemeFamily {
  id: ThemeFamilyId;
  name: string;
  note: string;
  dark: ThemeVariant;
  light: ThemeVariant;
}

const progslideDark: ThemePalette = {
  bg: '#071016',
  bgCode: '#0b131a',
  surface: '#0d171e',
  surface2: '#111d25',
  deckBg: '#050a0e',
  text: '#f2f7f2',
  textSoft: '#b8cbc5',
  textMuted: '#8fa8a1',
  textFaint: '#607873',
  onAccent: '#091318',
  accent: '#c5f36a',
  accent2: '#69dbe8',
  warn: '#ffc878',
  delete: '#ff8977',
  borderRgb: '171, 202, 190',
  overlayRgb: '255, 255, 255',
  keyword: '#c5f36a',
  string: '#f2cb8c',
  fn: '#7cddea',
  number: '#ffa892',
  comment: '#5e7b75',
  operator: '#8fa8a1',
  variable: '#d2e1dc',
};

export const THEME_FAMILIES: ThemeFamily[] = [
  {
    id: 'progslide',
    name: 'ProgSlide',
    note: '内置配色：深夜青柠与暖纸',
    dark: { name: 'Midnight', palette: progslideDark },
    light: {
      name: 'Paper',
      palette: {
        bg: '#f7f4ec',
        bgCode: '#fffdf7',
        surface: '#f0ece1',
        surface2: '#e8e3d6',
        deckBg: '#e5dfd2',
        text: '#1a2528',
        textSoft: '#405358',
        textMuted: '#617579',
        textFaint: '#8da0a2',
        onAccent: '#ffffff',
        accent: '#5d8f15',
        accent2: '#0b7f8d',
        warn: '#a56200',
        delete: '#c24334',
        borderRgb: '31, 63, 68',
        overlayRgb: '0, 0, 0',
        keyword: '#4e790d',
        string: '#8a5a00',
        fn: '#076d7b',
        number: '#b04935',
        comment: '#7c8f8f',
        operator: '#567075',
        variable: '#29383d',
      },
    },
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    note: '蓝紫霓虹与深蓝夜色',
    dark: {
      name: 'Night',
      palette: {
        bg: '#1a1b26',
        bgCode: '#16161e',
        surface: '#1f2335',
        surface2: '#24283b',
        deckBg: '#11121a',
        text: '#c0caf5',
        textSoft: '#a9b1d6',
        textMuted: '#7f87ab',
        textFaint: '#565f89',
        onAccent: '#0b1020',
        accent: '#7aa2f7',
        accent2: '#7dcfff',
        warn: '#e0af68',
        delete: '#f7768e',
        borderRgb: '122, 162, 247',
        overlayRgb: '192, 202, 245',
        keyword: '#bb9af7',
        string: '#9ece6a',
        fn: '#7aa2f7',
        number: '#ff9e64',
        comment: '#565f89',
        operator: '#89ddff',
        variable: '#c0caf5',
      },
    },
    light: {
      name: 'Day',
      palette: {
        bg: '#e1e2e7',
        bgCode: '#eceef4',
        surface: '#d8dbe6',
        surface2: '#cbd1e2',
        deckBg: '#c8ccd9',
        text: '#222a45',
        textSoft: '#3b466c',
        textMuted: '#5b678a',
        textFaint: '#7f8aaa',
        onAccent: '#ffffff',
        accent: '#2e7de9',
        accent2: '#007197',
        warn: '#8c6c3e',
        delete: '#c92a55',
        borderRgb: '55, 84, 160',
        overlayRgb: '55, 84, 160',
        keyword: '#9854f1',
        string: '#4c7a19',
        fn: '#2e7de9',
        number: '#b15c00',
        comment: '#6f7da8',
        operator: '#007197',
        variable: '#303a5a',
      },
    },
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin',
    note: '柔和的奶咖色系',
    dark: {
      name: 'Mocha',
      palette: {
        bg: '#1e1e2e',
        bgCode: '#181825',
        surface: '#242437',
        surface2: '#313244',
        deckBg: '#11111b',
        text: '#cdd6f4',
        textSoft: '#bac2de',
        textMuted: '#a6adc8',
        textFaint: '#7f849c',
        onAccent: '#11111b',
        accent: '#cba6f7',
        accent2: '#94e2d5',
        warn: '#f9e2af',
        delete: '#f38ba8',
        borderRgb: '147, 153, 178',
        overlayRgb: '205, 214, 244',
        keyword: '#cba6f7',
        string: '#a6e3a1',
        fn: '#89b4fa',
        number: '#fab387',
        comment: '#6c7086',
        operator: '#89dceb',
        variable: '#cdd6f4',
      },
    },
    light: {
      name: 'Latte',
      palette: {
        bg: '#eff1f5',
        bgCode: '#e6e9ef',
        surface: '#e1e4ec',
        surface2: '#d5d8e3',
        deckBg: '#dce0e8',
        text: '#4c4f69',
        textSoft: '#5c5f77',
        textMuted: '#6c6f85',
        textFaint: '#8c8fa1',
        onAccent: '#ffffff',
        accent: '#8839ef',
        accent2: '#179299',
        warn: '#a66a00',
        delete: '#d20f39',
        borderRgb: '76, 79, 105',
        overlayRgb: '76, 79, 105',
        keyword: '#8839ef',
        string: '#3f8a2a',
        fn: '#1e66f5',
        number: '#d25a08',
        comment: '#7c7f93',
        operator: '#209fb5',
        variable: '#4c4f69',
      },
    },
  },
  {
    id: 'solarized',
    name: 'Solarized',
    note: '低对比的经典护眼色',
    dark: {
      name: 'Dark',
      palette: {
        bg: '#002b36',
        bgCode: '#00212a',
        surface: '#073642',
        surface2: '#0b4653',
        deckBg: '#001f27',
        text: '#f0ead8',
        textSoft: '#c6d0c4',
        textMuted: '#94aaa8',
        textFaint: '#658087',
        onAccent: '#001b22',
        accent: '#c9a52d',
        accent2: '#5cc7c0',
        warn: '#d8a642',
        delete: '#ff7b6b',
        borderRgb: '131, 148, 150',
        overlayRgb: '238, 232, 213',
        keyword: '#d4a72c',
        string: '#b5c95a',
        fn: '#5ab0e6',
        number: '#ff8b5e',
        comment: '#687f85',
        operator: '#5cc7c0',
        variable: '#d8e0d2',
      },
    },
    light: {
      name: 'Light',
      palette: {
        bg: '#fdf6e3',
        bgCode: '#f7f0da',
        surface: '#f0e9d3',
        surface2: '#e7dfc8',
        deckBg: '#e9e2ca',
        text: '#26363d',
        textSoft: '#3f5159',
        textMuted: '#586e75',
        textFaint: '#7a8d90',
        onAccent: '#ffffff',
        accent: '#866000',
        accent2: '#0b7c77',
        warn: '#8f6100',
        delete: '#c4382a',
        borderRgb: '101, 123, 131',
        overlayRgb: '0, 43, 54',
        keyword: '#785500',
        string: '#587300',
        fn: '#0f6fa8',
        number: '#b84a1b',
        comment: '#778a8d',
        operator: '#0b7c77',
        variable: '#2a3e45',
      },
    },
  },
  {
    id: 'github',
    name: 'GitHub',
    note: '清晰克制的代码托管配色',
    dark: {
      name: 'Dark',
      palette: {
        bg: '#0d1117',
        bgCode: '#010409',
        surface: '#161b22',
        surface2: '#21262d',
        deckBg: '#010409',
        text: '#e6edf3',
        textSoft: '#c9d1d9',
        textMuted: '#8b949e',
        textFaint: '#6e7681',
        onAccent: '#0d1117',
        accent: '#58a6ff',
        accent2: '#39c5cf',
        warn: '#d29922',
        delete: '#f85149',
        borderRgb: '139, 148, 158',
        overlayRgb: '230, 237, 243',
        keyword: '#ff7b72',
        string: '#a5d6ff',
        fn: '#d2a8ff',
        number: '#79c0ff',
        comment: '#8b949e',
        operator: '#ff7b72',
        variable: '#ffa657',
      },
    },
    light: {
      name: 'Light',
      palette: {
        bg: '#ffffff',
        bgCode: '#f6f8fa',
        surface: '#f6f8fa',
        surface2: '#eaeef2',
        deckBg: '#eaeef2',
        text: '#1f2328',
        textSoft: '#32383f',
        textMuted: '#57606a',
        textFaint: '#8c959f',
        onAccent: '#ffffff',
        accent: '#0969da',
        accent2: '#1b7c83',
        warn: '#9a6700',
        delete: '#cf222e',
        borderRgb: '31, 35, 40',
        overlayRgb: '31, 35, 40',
        keyword: '#cf222e',
        string: '#0a3069',
        fn: '#8250df',
        number: '#0550ae',
        comment: '#6e7781',
        operator: '#cf222e',
        variable: '#953800',
      },
    },
  },
  {
    id: 'one',
    name: 'Atom One',
    note: '经典的 One Dark 与 One Light',
    dark: {
      name: 'One Dark',
      palette: {
        bg: '#282c34',
        bgCode: '#21252b',
        surface: '#2c313a',
        surface2: '#353b45',
        deckBg: '#1e2227',
        text: '#d7dae0',
        textSoft: '#abb2bf',
        textMuted: '#8b929e',
        textFaint: '#636b78',
        onAccent: '#10151c',
        accent: '#61afef',
        accent2: '#56b6c2',
        warn: '#e5c07b',
        delete: '#e06c75',
        borderRgb: '171, 178, 191',
        overlayRgb: '215, 218, 224',
        keyword: '#c678dd',
        string: '#98c379',
        fn: '#61afef',
        number: '#d19a66',
        comment: '#5c6370',
        operator: '#56b6c2',
        variable: '#e06c75',
      },
    },
    light: {
      name: 'One Light',
      palette: {
        bg: '#fafafa',
        bgCode: '#f0f0f1',
        surface: '#f0f0f1',
        surface2: '#e5e5e6',
        deckBg: '#eaeaeb',
        text: '#383a42',
        textSoft: '#494b53',
        textMuted: '#696c77',
        textFaint: '#a0a1a7',
        onAccent: '#ffffff',
        accent: '#4078f2',
        accent2: '#0184bc',
        warn: '#986801',
        delete: '#e45649',
        borderRgb: '56, 58, 66',
        overlayRgb: '56, 58, 66',
        keyword: '#a626a4',
        string: '#50a14f',
        fn: '#4078f2',
        number: '#986801',
        comment: '#a0a1a7',
        operator: '#0184bc',
        variable: '#e45649',
      },
    },
  },
  {
    id: 'dracula',
    name: 'Dracula',
    note: '高对比的紫红霓虹',
    dark: {
      name: 'Dracula',
      palette: {
        bg: '#282a36',
        bgCode: '#21222c',
        surface: '#343746',
        surface2: '#44475a',
        deckBg: '#191a21',
        text: '#f8f8f2',
        textSoft: '#d8d9e0',
        textMuted: '#b1b5c6',
        textFaint: '#6272a4',
        onAccent: '#21222c',
        accent: '#bd93f9',
        accent2: '#8be9fd',
        warn: '#f1fa8c',
        delete: '#ff5555',
        borderRgb: '189, 147, 249',
        overlayRgb: '248, 248, 242',
        keyword: '#ff79c6',
        string: '#f1fa8c',
        fn: '#50fa7b',
        number: '#bd93f9',
        comment: '#6272a4',
        operator: '#ff79c6',
        variable: '#f8f8f2',
      },
    },
    light: {
      name: 'Alucard',
      palette: {
        bg: '#fffbeb',
        bgCode: '#f4edda',
        surface: '#f1e8d5',
        surface2: '#e8dec9',
        deckBg: '#e8dec9',
        text: '#1f1f1f',
        textSoft: '#3c3a35',
        textMuted: '#64605a',
        textFaint: '#8c8676',
        onAccent: '#ffffff',
        accent: '#644ac9',
        accent2: '#036a96',
        warn: '#846e15',
        delete: '#cb3a2a',
        borderRgb: '70, 60, 45',
        overlayRgb: '31, 31, 31',
        keyword: '#a3144d',
        string: '#14710a',
        fn: '#644ac9',
        number: '#a34d14',
        comment: '#736e63',
        operator: '#036a96',
        variable: '#3c3a35',
      },
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    note: '冷静的北极蓝',
    dark: {
      name: 'Polar Night',
      palette: {
        bg: '#2e3440',
        bgCode: '#272c36',
        surface: '#3b4252',
        surface2: '#434c5e',
        deckBg: '#242933',
        text: '#eceff4',
        textSoft: '#d8dee9',
        textMuted: '#a9b5c7',
        textFaint: '#8491a7',
        onAccent: '#2e3440',
        accent: '#88c0d0',
        accent2: '#8fbcbb',
        warn: '#ebcb8b',
        delete: '#bf616a',
        borderRgb: '136, 192, 208',
        overlayRgb: '236, 239, 244',
        keyword: '#81a1c1',
        string: '#a3be8c',
        fn: '#88c0d0',
        number: '#b48ead',
        comment: '#6c7a94',
        operator: '#81a1c1',
        variable: '#d8dee9',
      },
    },
    light: {
      name: 'Snow Storm',
      palette: {
        bg: '#eceff4',
        bgCode: '#e5e9f0',
        surface: '#e5e9f0',
        surface2: '#d8dee9',
        deckBg: '#dfe3eb',
        text: '#2e3440',
        textSoft: '#3b4252',
        textMuted: '#4c566a',
        textFaint: '#6c798e',
        onAccent: '#ffffff',
        accent: '#4c6f91',
        accent2: '#2f7f7a',
        warn: '#8a6d1f',
        delete: '#b33a46',
        borderRgb: '46, 52, 64',
        overlayRgb: '46, 52, 64',
        keyword: '#5e81ac',
        string: '#4c7a3a',
        fn: '#3a718f',
        number: '#8c4a4a',
        comment: '#6c798e',
        operator: '#4c6f91',
        variable: '#2e3440',
      },
    },
  },
  {
    id: 'rose-pine',
    name: 'Rosé Pine',
    note: '玫瑰、松绿与低饱和暮色',
    dark: {
      name: 'Rosé Pine',
      palette: {
        bg: '#191724',
        bgCode: '#1f1d2e',
        surface: '#1f1d2e',
        surface2: '#26233a',
        deckBg: '#14121e',
        text: '#e0def4',
        textSoft: '#cfcbe1',
        textMuted: '#a39fbd',
        textFaint: '#767293',
        onAccent: '#1f1d2e',
        accent: '#ebbcba',
        accent2: '#9ccfd8',
        warn: '#f6c177',
        delete: '#eb6f92',
        borderRgb: '144, 140, 170',
        overlayRgb: '224, 222, 244',
        keyword: '#c4a7e7',
        string: '#f6c177',
        fn: '#ebbcba',
        number: '#eb6f92',
        comment: '#6e6a86',
        operator: '#9ccfd8',
        variable: '#e0def4',
      },
    },
    light: {
      name: 'Dawn',
      palette: {
        bg: '#faf4ed',
        bgCode: '#fffaf3',
        surface: '#f4ede8',
        surface2: '#efe6df',
        deckBg: '#f2e9e1',
        text: '#575279',
        textSoft: '#66617f',
        textMuted: '#797593',
        textFaint: '#9893a5',
        onAccent: '#ffffff',
        accent: '#907aa9',
        accent2: '#56949f',
        warn: '#a36a18',
        delete: '#b4637a',
        borderRgb: '87, 82, 121',
        overlayRgb: '87, 82, 121',
        keyword: '#907aa9',
        string: '#a56a18',
        fn: '#286983',
        number: '#b4637a',
        comment: '#9893a5',
        operator: '#56949f',
        variable: '#575279',
      },
    },
  },
  {
    id: 'monokai',
    name: 'Monokai',
    note: '亮黄与玫红的经典碰撞',
    dark: {
      name: 'Classic',
      palette: {
        bg: '#272822',
        bgCode: '#1e1f1c',
        surface: '#2f312a',
        surface2: '#3e4037',
        deckBg: '#1c1d19',
        text: '#f8f8f2',
        textSoft: '#d6d6ce',
        textMuted: '#a6a69c',
        textFaint: '#75715e',
        onAccent: '#1b1d16',
        accent: '#a6e22e',
        accent2: '#66d9ef',
        warn: '#e6db74',
        delete: '#f92672',
        borderRgb: '248, 248, 242',
        overlayRgb: '248, 248, 242',
        keyword: '#f92672',
        string: '#e6db74',
        fn: '#a6e22e',
        number: '#ae81ff',
        comment: '#75715e',
        operator: '#f92672',
        variable: '#fd971f',
      },
    },
    light: {
      name: 'Light',
      palette: {
        bg: '#f8f5ec',
        bgCode: '#f0ede2',
        surface: '#eeeadd',
        surface2: '#e5e0d2',
        deckBg: '#e8e2d3',
        text: '#272822',
        textSoft: '#47473f',
        textMuted: '#6e6d63',
        textFaint: '#969388',
        onAccent: '#ffffff',
        accent: '#557a00',
        accent2: '#007b8f',
        warn: '#8a6a00',
        delete: '#b5204e',
        borderRgb: '60, 56, 46',
        overlayRgb: '39, 40, 34',
        keyword: '#b11759',
        string: '#7a6500',
        fn: '#4f7600',
        number: '#6b3ab5',
        comment: '#818075',
        operator: '#b5204e',
        variable: '#9c5300',
      },
    },
  },
];

export const DEFAULT_THEME: ThemeFamilyId = 'progslide';
export const DEFAULT_APPEARANCE: Appearance = 'dark';

const FAMILY_BY_ID = new Map<string, ThemeFamily>(THEME_FAMILIES.map((family) => [family.id, family]));

export function isThemeFamilyId(value: unknown): value is ThemeFamilyId {
  return typeof value === 'string' && FAMILY_BY_ID.has(value);
}

export function getThemeFamily(id: string | undefined | null): ThemeFamily {
  return (id && FAMILY_BY_ID.get(id)) || THEME_FAMILIES[0];
}

export function getThemeVariant(familyId: string | undefined | null, appearance: Appearance): ThemeVariant {
  const family = getThemeFamily(familyId);
  return appearance === 'light' ? family.light : family.dark;
}

export function getThemeLabel(familyId: string | undefined | null, appearance: Appearance): string {
  const family = getThemeFamily(familyId);
  const variant = getThemeVariant(familyId, appearance);
  return `${family.name} · ${variant.name}`;
}

function rgbTriplet(hex: string): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const value = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(value)) return '197, 243, 106';
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
}

/** CSS custom properties consumed by the slide renderer, presenter and editor preview. */
export function themeCssVars(familyId: string | undefined | null, appearance: Appearance): Record<string, string> {
  const p = getThemeVariant(familyId, appearance).palette;
  const strongMix = appearance === 'dark' ? 'white' : 'black';
  return {
    '--th-bg': p.bg,
    '--th-bg-code': p.bgCode,
    '--th-surface': p.surface,
    '--th-surface-2': p.surface2,
    '--th-deck-bg': p.deckBg,
    '--th-text': p.text,
    '--th-text-soft': p.textSoft,
    '--th-text-muted': p.textMuted,
    '--th-text-faint': p.textFaint,
    '--th-on-accent': p.onAccent,
    '--th-accent': p.accent,
    '--th-accent-strong': `color-mix(in srgb, ${p.accent} ${appearance === 'dark' ? '82%' : '86%'}, ${strongMix})`,
    '--th-accent2': p.accent2,
    '--th-warn': p.warn,
    '--th-delete': p.delete,
    '--th-accent-rgb': rgbTriplet(p.accent),
    '--th-accent2-rgb': rgbTriplet(p.accent2),
    '--th-warn-rgb': rgbTriplet(p.warn),
    '--th-delete-rgb': rgbTriplet(p.delete),
    '--th-border-rgb': p.borderRgb,
    '--th-overlay-rgb': p.overlayRgb,
    '--th-syn-keyword': p.keyword,
    '--th-syn-string': p.string,
    '--th-syn-function': p.fn,
    '--th-syn-number': p.number,
    '--th-syn-comment': p.comment,
    '--th-syn-operator': p.operator,
    '--th-syn-variable': p.variable,
  };
}

/** A couple of tiny inline-style helpers for theme pickers. */
export function themeSwatches(familyId: string | undefined | null, appearance: Appearance): string[] {
  const p = getThemeVariant(familyId, appearance).palette;
  return [p.bg, p.surface, p.accent, p.accent2, p.delete, p.fn];
}

export function normalizeAppearance(value: unknown): Appearance {
  return value === 'light' ? 'light' : 'dark';
}
