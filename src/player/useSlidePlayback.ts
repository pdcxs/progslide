import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AnimationDefaults, Slide } from '../shared/types';
import { DEFAULT_ANIMATION_DEFAULTS } from '../shared/types';
import {
  applyProgramAction,
  buildSlideProgram,
  type ProgramStep,
  type SlidePhase,
  type SlideProgram,
  type SlideSnapshot,
} from '../shared/program';

export interface PlaybackView {
  snapshot: SlideSnapshot;
  phase: SlidePhase;
  cursor: number;
  elapsedMs: number;
  animationEpoch: number;
  currentStep: ProgramStep | null;
}

interface Runtime {
  snapshot: SlideSnapshot;
  phase: SlidePhase;
  cursor: number;
  remaining: number;
  animationEpoch: number;
}

export interface SlidePlayback extends PlaybackView {
  slide: Slide;
  program: SlideProgram;
  totalMs: number;
  speed: number;
  setSpeed: (speed: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  restart: () => void;
  /** Jump back to the previous wait-gate (or slide start) and keep the timeline paused there. */
  previousCheckpoint: () => boolean;
  /**
   * While playing: fast-forward the current animation segment, skip its closing
   * gate, and begin the next animation immediately. Returns true when another
   * animation segment in this slide started; false when the slide reached done.
   */
  skipToNextAnimation: () => boolean;
  skipToFinal: () => void;
}

function makePrefix(steps: ProgramStep[]): number[] {
  const prefix: number[] = [];
  let sum = 0;
  for (const step of steps) {
    prefix.push(sum);
    sum += step.duration;
  }
  return prefix;
}

function beginCurrentStep(rt: Runtime, program: SlideProgram, slide: Slide): void {
  const step = program.steps[rt.cursor];
  if (!step) return;
  if (step.action) rt.snapshot = applyProgramAction(slide, rt.snapshot, step.action);
  rt.remaining = step.duration;
  if (step.waitForUser) rt.phase = 'waiting';
}

function advanceRuntime(rt: Runtime, dt: number, program: SlideProgram, slide: Slide): void {
  if (rt.phase !== 'playing') return;
  const steps = program.steps;
  if (steps.length === 0) {
    rt.phase = 'done';
    rt.remaining = 0;
    rt.cursor = 0;
    return;
  }
  let left = Math.max(0, dt);
  if (rt.cursor < 0) {
    rt.cursor = 0;
    beginCurrentStep(rt, program, slide);
    if (rt.phase !== 'playing') return;
  }
  while (rt.phase === 'playing') {
    if (rt.remaining > left) {
      rt.remaining -= left;
      return;
    }
    left -= rt.remaining;
    rt.remaining = 0;
    rt.cursor++;
    if (rt.cursor >= steps.length) {
      // The last step (finish-slide) has just been applied. Keep the runtime
      // snapshot so unchanged lines retain their stable React keys.
      rt.phase = 'done';
      return;
    }
    beginCurrentStep(rt, program, slide);
    if (rt.phase !== 'playing') return;
  }
}

function viewFromRuntime(
  rt: Runtime,
  program: SlideProgram,
  prefix: number[],
): PlaybackView {
  let elapsed = 0;
  if (rt.phase === 'done') elapsed = program.totalMs;
  else if (rt.cursor >= 0 && rt.cursor < program.steps.length) {
    elapsed = prefix[rt.cursor] + (program.steps[rt.cursor].duration - rt.remaining);
  }
  const currentStep =
    rt.cursor >= 0 && rt.cursor < program.steps.length ? program.steps[rt.cursor] : null;
  return {
    snapshot: rt.snapshot,
    phase: rt.phase,
    cursor: rt.cursor,
    elapsedMs: Math.max(0, Math.round(Math.min(program.totalMs, elapsed))),
    animationEpoch: rt.animationEpoch,
    currentStep,
  };
}

export function useSlidePlayback(
  slide: Slide,
  options: { autoplay?: boolean; waitBeforeStart?: boolean; defaults?: AnimationDefaults } = {},
): SlidePlayback {
  const autoplay = options.autoplay ?? false;
  const waitBeforeStart = options.waitBeforeStart === true;
  const defaults = options.defaults ?? DEFAULT_ANIMATION_DEFAULTS;
  const program = useMemo(() => buildSlideProgram(slide, defaults), [slide, defaults]);
  const prefix = useMemo(() => makePrefix(program.steps), [program]);
  const totalMs = program.totalMs;
  const slideRef = useRef(slide);
  const programRef = useRef(program);
  const prefixRef = useRef(prefix);
  const speedRef = useRef(1);
  slideRef.current = slide;
  programRef.current = program;
  prefixRef.current = prefix;

  const startGated = autoplay && waitBeforeStart;
  const initialPhase: SlidePhase = startGated
    ? 'waiting'
    : autoplay
      ? program.steps.length === 0
        ? 'done'
        : 'playing'
      : 'ready';
  const runtimeRef = useRef<Runtime>({
    snapshot: program.initial,
    phase: initialPhase,
    cursor: !startGated && autoplay && program.steps.length === 0 ? 0 : -1,
    remaining: 0,
    animationEpoch: 0,
  });
  const syncedProgramRef = useRef(program);
  const syncedWaitRef = useRef(waitBeforeStart);

  const [speedState, setSpeedState] = useState(1);
  const [view, setView] = useState<PlaybackView>(() =>
    viewFromRuntime(runtimeRef.current, program, prefix),
  );

  const publish = useCallback((rt: Runtime) => {
    setView(viewFromRuntime(rt, programRef.current, prefixRef.current));
  }, []);

  // If props change the program (another slide, or an edit), rewind before the
  // browser commits this render. React restarts this render synchronously, so
  // a snapshot from the previous slide is never painted against a new slide.
  let effectiveView = view;
  if (syncedProgramRef.current !== program || syncedWaitRef.current !== waitBeforeStart) {
    syncedProgramRef.current = program;
    syncedWaitRef.current = waitBeforeStart;
    programRef.current = program;
    prefixRef.current = prefix;
    slideRef.current = slide;
    const rt = runtimeRef.current;
    rt.snapshot = program.initial;
    rt.cursor = -1;
    rt.remaining = 0;
    rt.animationEpoch += 1;
    if (autoplay) {
      if (waitBeforeStart) {
        rt.phase = 'waiting';
      } else if (program.steps.length === 0) {
        rt.phase = 'done';
        rt.cursor = 0;
      } else {
        rt.phase = 'playing';
      }
    } else {
      rt.phase = 'ready';
    }
    effectiveView = viewFromRuntime(rt, program, prefix);
    setView(effectiveView);
  }

  // One requestAnimationFrame loop is alive only while playing.
  useEffect(() => {
    if (effectiveView.phase !== 'playing') return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const rt = runtimeRef.current;
      if (rt.phase !== 'playing') return;
      const dt = Math.max(0, now - last) * speedRef.current;
      last = now;
      advanceRuntime(rt, dt, programRef.current, slideRef.current);
      publish(rt);
      if (rt.phase === 'playing') raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [effectiveView.phase, publish]);

  const restart = useCallback(() => {
    const rt = runtimeRef.current;
    rt.snapshot = programRef.current.initial;
    rt.cursor = -1;
    rt.remaining = 0;
    rt.animationEpoch += 1;
    rt.phase = programRef.current.steps.length === 0 ? 'done' : 'playing';
    publish(rt);
  }, [publish]);

  const play = useCallback(() => {
    const rt = runtimeRef.current;
    if (rt.phase === 'playing') return;
    if (rt.phase === 'paused' || rt.phase === 'waiting') {
      rt.phase = 'playing';
      publish(rt);
      return;
    }
    restart();
  }, [publish, restart]);

  const pause = useCallback(() => {
    const rt = runtimeRef.current;
    if (rt.phase !== 'playing') return;
    rt.phase = 'paused';
    publish(rt);
  }, [publish]);

  const toggle = useCallback(() => {
    const rt = runtimeRef.current;
    if (rt.phase === 'playing') pause();
    else play();
  }, [pause, play]);

  const skipToNextAnimation = useCallback(() => {
    const rt = runtimeRef.current;
    const currentProgram = programRef.current;
    const steps = currentProgram.steps;
    if (rt.phase !== 'playing') return false;
    const startCursor = Math.max(0, rt.cursor);
    let gate = -1;
    for (let i = startCursor; i < steps.length; i++) {
      if (steps[i].waitForUser) {
        gate = i;
        break;
      }
    }
    if (gate >= 0) {
      let next = gate + 1;
      while (next < steps.length && steps[next].waitForUser) next++;
      if (next < steps.length) {
        // The current step's action was already applied when the step began;
        // apply only the remaining steps of this segment, then enter the first
        // playable step after the gate without waiting for another Space.
        let snapshot = rt.snapshot;
        for (let i = Math.max(0, rt.cursor + 1); i < gate; i++) {
          const action = steps[i].action;
          if (action) snapshot = applyProgramAction(slideRef.current, snapshot, action);
        }
        rt.snapshot = snapshot;
        rt.cursor = next;
        rt.phase = 'playing';
        rt.remaining = steps[next].duration;
        const nextAction = steps[next].action;
        if (nextAction) rt.snapshot = applyProgramAction(slideRef.current, rt.snapshot, nextAction);
        publish(rt);
        return true;
      }
    }
    rt.snapshot = currentProgram.final;
    rt.phase = 'done';
    rt.cursor = steps.length;
    rt.remaining = 0;
    publish(rt);
    return false;
  }, [publish]);

  const skipToFinal = useCallback(() => {
    const rt = runtimeRef.current;
    if (rt.phase === 'done') return;
    rt.snapshot = programRef.current.final;
    rt.phase = 'done';
    rt.cursor = programRef.current.steps.length;
    rt.remaining = 0;
    publish(rt);
  }, [publish]);

  const previousCheckpoint = useCallback(() => {
    const rt = runtimeRef.current;
    const currentProgram = programRef.current;
    const steps = currentProgram.steps;
    if (steps.length === 0 || rt.phase === 'ready') return false;
    if (rt.phase === 'waiting' && rt.cursor < 0) return false;
    const cursor = rt.phase === 'done' ? steps.length : rt.cursor;
    let targetGate = -1;
    for (let i = 0; i < steps.length && i < cursor; i++) {
      if (steps[i].waitForUser) targetGate = i;
    }
    if (targetGate >= 0) {
      let snapshot = currentProgram.initial;
      for (let i = 0; i <= targetGate; i++) {
        const action = steps[i].action;
        if (action) snapshot = applyProgramAction(slideRef.current, snapshot, action);
      }
      rt.snapshot = snapshot;
      rt.cursor = targetGate;
      rt.remaining = 0;
      rt.phase = 'waiting';
      publish(rt);
      return true;
    }
    // No earlier gate: go back to the slide's opening frame, paused. In a deck
    // with a start gate this is the "press Space to begin" frame.
    rt.snapshot = currentProgram.initial;
    rt.cursor = -1;
    rt.remaining = 0;
    rt.phase = waitBeforeStart ? 'waiting' : 'paused';
    publish(rt);
    return true;
  }, [publish, waitBeforeStart]);

  const setSpeed = useCallback((speed: number) => {
    const clamped = Math.max(0.25, Math.min(4, speed));
    speedRef.current = clamped;
    setSpeedState(clamped);
  }, []);

  return {
    ...effectiveView,
    slide,
    program,
    totalMs,
    speed: speedState,
    setSpeed,
    play,
    pause,
    toggle,
    restart,
    previousCheckpoint,
    skipToNextAnimation,
    skipToFinal,
  };
}
