import type { CommitFile, CommitPayload, CommitSlide, ContextFile, Project, RepoInspect, Slide } from './types';
import { DEFAULT_ANIMATION_DEFAULTS, clampTypingSpeed } from './types';
import { uid } from './defaults';
import { detectLanguage } from './languages';
import { DEFAULT_APPEARANCE, DEFAULT_THEME, isThemeFamilyId, normalizeAppearance } from './themes';

const EXCLUDED_NAMES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'pipfile.lock',
  'composer.lock',
  'gemfile.lock',
  'go.sum',
  'flake.lock',
]);

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'target',
  'vendor',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  '__pycache__',
]);

/** Lock files and obvious generated artifacts are imported but not shown by default. */
export function shouldIncludeByDefault(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  const base = (parts[parts.length - 1] ?? '').toLowerCase();
  if (EXCLUDED_NAMES.has(base)) return false;
  if (parts.some((p) => EXCLUDED_DIRS.has(p.toLowerCase()))) return false;
  if (/\.min\.(js|css)$/.test(base) || /\.(map|snap|lock)$/.test(base)) return false;
  return true;
}

export function commitPayloadToSlide(payload: CommitPayload): CommitSlide {
  const files: CommitFile[] = payload.files.map((f) => ({
    id: uid('file'),
    path: f.path,
    oldPath: f.oldPath,
    status: f.status,
    oldContent: f.oldContent,
    newContent: f.newContent,
    language: detectLanguage(f.path, f.newContent || f.oldContent || ''),
    included: shouldIncludeByDefault(f.path),
    mode: 'inherit',
  }));
  return {
    id: uid('commit'),
    kind: 'commit',
    startOnSpace: true,
    animation: 'none',
    headline: payload.commit.subject || payload.hash.slice(0, 7),
    caption: payload.commit.body || '',
    commit: {
      hash: payload.hash,
      shortHash: payload.commit.shortHash,
      subject: payload.commit.subject,
      body: payload.commit.body,
      author: payload.commit.author,
      email: payload.commit.email,
      date: payload.commit.date,
      parents: payload.commit.parents,
      repoName: payload.repoName,
    },
    files,
    contextFiles: contextFilesFromPayload(payload.contextFiles),
    treeBefore: payload.treeBefore,
    treeAfter: payload.treeAfter,
    treeTruncated: payload.treeTruncated || undefined,
    omitted: payload.omitted,
    typingMode: 'auto',
    typingSpeed: null,
    zoomScale: null,
    deleteSpeed: null,
    deleteMode: null,
    pauseMode: 'hunk',
    focusLens: true,
  };
}

/** Map the extra unchanged files from a Git payload into displayable slide context files. */
export function contextFilesFromPayload(payload: CommitPayload['contextFiles']): ContextFile[] {
  return (payload ?? []).map((file) => ({
    path: file.path,
    content: file.content ?? '',
    language: detectLanguage(file.path, file.content ?? ''),
    ...(file.omitted ? { omitted: file.omitted } : {}),
  }));
}

export function makeProjectFromRepo(info: RepoInspect, slides: CommitSlide[]): Project {
  const now = new Date().toISOString();
  return {
    version: 1,
    id: uid('deck'),
    title: info.name,
    subtitle: '把提交历史，变成可以观看的故事。',
    createdAt: now,
    updatedAt: now,
    source: { repoName: info.name, repoPath: info.root },
    slides,
    theme: DEFAULT_THEME,
    appearance: DEFAULT_APPEARANCE,
    defaults: { ...DEFAULT_ANIMATION_DEFAULTS },
    behaviorVersion: 3,
  };
}

/** Fill in fields added after the first release so older saved projects keep working. */
export function normalizeProject(project: Project): Project {
  // v1 slides auto-played unless the user found the per-slide toggle. v2 gates
  // the first animation of every slide by default while still respecting an
  // explicit choice saved after the project has been migrated.
  const migrateGateDefaults = (project.behaviorVersion ?? 1) < 2;
  // v1 shipped with a 60 chars/sec project default. Treat that value as the
  // old default during the one-time migration so upgraded projects actually
  // receive the new requested default of 10 unless they had changed it.
  const legacyDefaultSpeed = migrateGateDefaults && project.defaults?.typingSpeed === 60;
  // v2 shipped with 40 chars/sec as the deletion default. Move that old
  // default to the new requested 20 once; values chosen afterwards persist.
  const migrateDeleteDefault =
    (project.behaviorVersion ?? 1) < 3 && project.defaults?.deleteSpeed === 40;
  const requestedDefaultSpeed = legacyDefaultSpeed
    ? DEFAULT_ANIMATION_DEFAULTS.typingSpeed
    : typeof project.defaults?.typingSpeed === 'number'
      ? project.defaults.typingSpeed
      : DEFAULT_ANIMATION_DEFAULTS.typingSpeed;
  const slides: Slide[] = (project.slides ?? []).map((slide) => {
    const next: Slide = {
      ...slide,
      startOnSpace: migrateGateDefaults ? true : slide.startOnSpace !== false,
    };
    if ((next.kind === 'commit' || next.kind === 'terminal') && typeof next.typingSpeed === 'number') {
      return { ...next, typingSpeed: clampTypingSpeed(next.typingSpeed) };
    }
    return next;
  });
  return {
    ...project,
    source: project.source ?? {},
    slides,
    theme: isThemeFamilyId(project.theme) ? project.theme : DEFAULT_THEME,
    appearance: normalizeAppearance(project.appearance),
    defaults: {
      typingSpeed: clampTypingSpeed(requestedDefaultSpeed),
      zoomScale:
        typeof project.defaults?.zoomScale === 'number' ? project.defaults.zoomScale : DEFAULT_ANIMATION_DEFAULTS.zoomScale,
      deleteSpeed:
        migrateDeleteDefault
          ? DEFAULT_ANIMATION_DEFAULTS.deleteSpeed
          : typeof project.defaults?.deleteSpeed === 'number'
            ? project.defaults.deleteSpeed
            : DEFAULT_ANIMATION_DEFAULTS.deleteSpeed,
      deleteMode:
        project.defaults?.deleteMode === 'typing' || project.defaults?.deleteMode === 'block'
          ? project.defaults.deleteMode
          : DEFAULT_ANIMATION_DEFAULTS.deleteMode,
    },
    behaviorVersion: 3,
  };
}
