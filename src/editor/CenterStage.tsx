import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, Square } from 'lucide-react';
import type { Project, Slide } from '../shared/types';
import { SLIDE_KIND_LABEL } from '../shared/types';
import { getStaticSnapshot } from '../shared/program';
import { StageFrame } from '../slide/StageFrame';
import { SlideRenderer } from '../slide/SlideRenderer';
import { useSlidePlayback } from '../player/useSlidePlayback';

const SPEEDS = [1, 1.5, 2, 0.75];

function formatMs(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function CenterStage({
  project,
  slide,
  slideIndex,
}: {
  project: Project;
  slide: Slide;
  slideIndex: number;
}) {
  const [selectedFile, setSelectedFile] = useState(0);
  const [selectedContextPath, setSelectedContextPath] = useState<string | null>(null);
  const [previewActive, setPreviewActive] = useState(false);
  const playback = useSlidePlayback(slide, { autoplay: false, defaults: project.defaults });
  const totalSlides = project.slides.length;

  useEffect(() => {
    setSelectedFile(0);
    setSelectedContextPath(null);
    setPreviewActive(false);
  }, [slide.id]);

  // Any edit to the slide ends the preview and returns to the calm final view.
  useEffect(() => {
    setPreviewActive(false);
  }, [slide]);

  const staticSnapshot = useMemo(
    () => getStaticSnapshot(slide, selectedFile),
    [slide, selectedFile],
  );
  const snapshot = previewActive ? playback.snapshot : staticSnapshot;
  const totalMs = playback.totalMs;
  const elapsed = previewActive ? playback.elapsedMs : 0;
  const progress = previewActive ? (totalMs > 0 ? Math.min(1, elapsed / totalMs) : 1) : 0;
  const isPlaying = previewActive && playback.phase === 'playing';
  const isDone = previewActive && playback.phase === 'done';
  const isPaused = previewActive && playback.phase === 'paused';
  const isWaiting = previewActive && playback.phase === 'waiting';
  const playbackRef = useRef(playback);
  playbackRef.current = playback;

  // Space is the "continue to the next segment" key while previewing. It never
  // steals Space from inputs or the editor chrome.
  useEffect(() => {
    if (!previewActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code !== 'Space' && event.key !== ' ') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.closest('.inspector, .storyboard, .editor-topbar, .modal-backdrop, .app-toast') ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      const pb = playbackRef.current;
      if (pb.phase === 'playing') pb.skipToNextAnimation();
      else if (pb.phase === 'done') pb.restart();
      else pb.play();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewActive]);

  const startPreview = () => {
    setSelectedContextPath(null);
    setPreviewActive(true);
    playback.restart();
  };

  const stopPreview = () => {
    if (!previewActive) return;
    playback.pause();
    setPreviewActive(false);
  };

  const onMain = () => {
    if (!previewActive) {
      startPreview();
      return;
    }
    if (playback.phase === 'playing') playback.pause();
    else if (playback.phase === 'paused' || playback.phase === 'waiting' || playback.phase === 'ready') playback.play();
    else playback.restart();
  };

  const onSelectFile = (index: number) => {
    if (previewActive) playback.pause();
    setPreviewActive(false);
    setSelectedContextPath(null);
    setSelectedFile(index);
  };
  const onSelectContextFile = (path: string) => {
    if (previewActive) playback.pause();
    setPreviewActive(false);
    setSelectedContextPath(path);
  };

  const cycleSpeed = () => {
    const at = SPEEDS.indexOf(playback.speed);
    playback.setSpeed(SPEEDS[(at + 1) % SPEEDS.length] ?? 1);
  };

  const mainTitle = isPlaying
    ? '暂停预览（点击按钮；空格跳到下一个动画）'
    : isWaiting
      ? '继续下一段（空格）'
    : isPaused
      ? '继续预览'
      : isDone
        ? '重播本页动画'
        : '播放本页动画';

  let stepLabel = totalMs > 0 ? '点击播放，预览本页的构建动画' : '点击播放，重播本页入场动画';
  if (previewActive) {
    if (isDone) stepLabel = '本页动画已结束';
    else if (isWaiting) stepLabel = `等待按空格继续 · ${playback.currentStep?.waitLabel ?? (playback.currentStep?.label ?? '下一段')}`;
    else if (isPaused) stepLabel = `已暂停${playback.currentStep?.label ? ` · ${playback.currentStep.label}` : ''}`;
    else if (playback.currentStep) stepLabel = playback.currentStep.label ?? '正在演示';
    else if (isPlaying) stepLabel = '准备播放…';
  }

  return (
    <>
      <div className="center-toolbar">
        <div className="center-toolbar-left">
          <span className="center-title">画布预览</span>
          <span className={`center-kind-pill kind-${slide.kind}`}>{SLIDE_KIND_LABEL[slide.kind]}</span>
          {previewActive && <span className="center-live-pill"><i /> 预览中</span>}
        </div>
        <div className="center-toolbar-right">
          <span className="center-ratio">16:9</span>
          <span className="center-page-count">第 {String(slideIndex + 1).padStart(2, '0')} / {String(totalSlides).padStart(2, '0')} 页</span>
        </div>
      </div>
      <div className={`stage-canvas ${previewActive ? 'is-previewing' : ''}`}>
        <StageFrame className="editor-stage-frame">
          <SlideRenderer
            key={previewActive ? `${slide.id}:preview:${playback.animationEpoch}` : `${slide.id}:static`}
            slide={slide}
            snapshot={snapshot}
            meta={{ index: slideIndex, total: totalSlides }}
            animateIn={previewActive}
            onSelectFile={onSelectFile}
            selectedContextPath={selectedContextPath}
            onSelectContextFile={onSelectContextFile}
            theme={project.theme}
            appearance={project.appearance}
            defaults={project.defaults}
            fonts={project.fonts}
            fontSizes={project.fontSizes}
            footerText={project.footerText}
            topLeftText={project.topLeftText}
            topRightText={project.topRightText}
            showPageNumber={project.showPageNumber}
            pageNumberFormat={project.pageNumberFormat}
            playbackSpeed={playback.speed}
          />
        </StageFrame>
      </div>
      <div className={`preview-transport ${previewActive ? 'is-active' : ''} ${isWaiting ? 'is-waiting' : ''}`} aria-label="动画预览控制">
        <button
          type="button"
          className="preview-stop-btn"
          onClick={stopPreview}
          disabled={!previewActive}
          title="停止预览，回到可直接查看的最终状态"
          aria-label="停止预览"
        >
          <Square size={12} fill="currentColor" />
        </button>
        <button
          type="button"
          className="preview-prev-btn"
          onClick={() => playback.previousCheckpoint()}
          disabled={!previewActive || playback.program.steps.length === 0 || (isWaiting && playback.cursor < 0)}
          title="回到上一段动画并暂停（会停在上一个空格停顿处）"
          aria-label="上一段动画（暂停）"
        >
          <SkipBack size={14} />
        </button>
        <button
          type="button"
          className="preview-main-btn"
          onClick={onMain}
          title={mainTitle}
          aria-label={mainTitle}
        >
          {isPlaying ? <Pause size={17} fill="currentColor" /> : isDone ? <RotateCcw size={15} /> : <Play size={17} fill="currentColor" />}
        </button>
        <div className="preview-progress-area">
          <div className="preview-progress-track">
            <div className="preview-progress-fill" style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="preview-progress-meta">
            <span className="preview-time">{formatMs(elapsed)} <i>/</i> {formatMs(totalMs)}</span>
            <span className="preview-step-label" title={stepLabel}>{stepLabel}</span>
          </div>
        </div>
        <button
          type="button"
          className={`preview-speed-btn ${playback.speed !== 1 ? 'is-on' : ''}`}
          onClick={cycleSpeed}
          title="预览速度（点击切换 1× / 1.5× / 2× / 0.75×）"
        >
          {playback.speed}×
        </button>
      </div>
    </>
  );
}
