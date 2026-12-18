import type {
  CanvasSlide,
  CommitFileStatus,
  EntranceAnimation,
  Project,
  Slide,
  TerminalSlide,
  TextSlide,
} from './types';
import { DEFAULT_ANIMATION_DEFAULTS, resolveTerminalCommands } from './types';
import { DEFAULT_CANVAS_HTML } from './canvasTemplates';
import { DEFAULT_APPEARANCE, DEFAULT_THEME } from './themes';

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function uid(prefix = 'id'): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') {
    return `${prefix}_${c.randomUUID().slice(0, 8)}`;
  }
  let out = '';
  for (let i = 0; i < 10; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return `${prefix}_${out}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createTerminalSlide(): TerminalSlide {
  return {
    id: uid('term'),
    kind: 'terminal',
    startOnSpace: true,
    title: '从命令行开始',
    animation: 'fade',
    prompt: '❯',
    cwd: '~/projects',
    command: 'cargo new hello --bin',
    output: '    Creating binary (application) `hello` package',
    commandMode: 'typing',
    outputMode: 'lines',
    typingSpeed: null,
    generatedTitle: '刚刚生成的文件',
    generatedFiles: ['hello/Cargo.toml', 'hello/src/main.rs', 'hello/.gitignore'].join('\n'),
    commands: [
      {
        id: uid('cmd'),
        command: 'cargo new hello --bin',
        output: '    Creating binary (application) `hello` package',
      },
    ],
  };
}

export function createTextSlide(layout: TextSlide['layout'] = 'content'): TextSlide {
  if (layout === 'hero') {
    return {
      id: uid('text'),
      kind: 'text',
      startOnSpace: true,
      title: '让代码自己讲故事',
      markdown: '从一次 `git commit` 开始，看见想法如何长成软件。',
      layout: 'hero',
      animation: 'slide-up',
    };
  }
  return {
    id: uid('text'),
    kind: 'text',
    startOnSpace: true,
    title: '写下这一页的标题',
    markdown:
      '在这里写下你的想法。文本卡片支持轻量 Markdown：\n\n- **粗体**、*斜体* 与 `行内代码`\n- 用空行分隔段落，用 `- ` 写列表\n- 用 `>` 写引用，也可以放一小段代码',
    layout: 'content',
    animation: 'slide-up',
  };
}

export function createCanvasSlide(): CanvasSlide {
  return {
    id: uid('canvas'),
    kind: 'canvas',
    startOnSpace: true,
    title: '',
    html: DEFAULT_CANVAS_HTML,
    animation: 'zoom',
  };
}

export function createNewSlide(kind: Slide['kind']): Slide {
  switch (kind) {
    case 'terminal':
      return createTerminalSlide();
    case 'text':
      return createTextSlide('content');
    case 'canvas':
      return createCanvasSlide();
    default:
      throw new Error('Git commit slides must be created through importGitCommit');
  }
}

export function createEmptyProject(title = '未命名演示'): Project {
  const t = nowIso();
  return {
    version: 1,
    id: uid('deck'),
    title,
    subtitle: '',
    createdAt: t,
    updatedAt: t,
    source: {},
    slides: [],
    theme: DEFAULT_THEME,
    appearance: DEFAULT_APPEARANCE,
    defaults: { ...DEFAULT_ANIMATION_DEFAULTS },
    behaviorVersion: 3,
  };
}

export function createDemoProjectSkeleton(firstSlide?: Slide): Project {
  const p = createEmptyProject('未命名演示');
  p.slides = firstSlide ? [firstSlide] : [];
  return p;
}

export function slideDisplayTitle(slide: Slide): string {
  switch (slide.kind) {
    case 'commit':
      return slide.headline || slide.commit.subject || 'Git 提交';
    case 'terminal':
      return slide.title || resolveTerminalCommands(slide)[0]?.command || '终端命令';
    case 'text': {
      const title = slide.title || slide.markdown.split('\n').find((l) => l.trim()) || '文本卡片';
      return title.replace(/^#{1,6}\s+/, '').slice(0, 80);
    }
    case 'canvas':
      return slide.title || 'Canvas 组件';
  }
}

export function slideSubtitle(slide: Slide): string {
  switch (slide.kind) {
    case 'commit': {
      const changed = slide.files.filter((f) => f.included).length;
      return `${slide.commit.shortHash} · ${changed} 个文件`;
    }
    case 'terminal':
      return resolveTerminalCommands(slide)[0]?.command.trim().split('\n')[0] || '交互式终端';
    case 'text':
      return slide.layout === 'hero' ? '封面文字' : '文本卡片';
    case 'canvas':
      return 'HTML / Canvas 组件';
  }
}

export function isTypingMode(value: unknown): value is 'auto' | 'typing' | 'instant' {
  return value === 'auto' || value === 'typing' || value === 'instant';
}

export function fileStatusLabel(status: CommitFileStatus): string {
  return { added: 'A', modified: 'M', deleted: 'D', renamed: 'R' }[status];
}

export const ENTRANCE_OPTIONS: { value: EntranceAnimation; label: string }[] = [
  { value: 'none', label: '无' },
  { value: 'fade', label: '淡入' },
  { value: 'slide-up', label: '上滑' },
  { value: 'zoom', label: '缩放' },
];
