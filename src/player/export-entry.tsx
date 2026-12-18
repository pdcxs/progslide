import '@fontsource-variable/manrope/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import 'katex/dist/katex.min.css';
import '../styles/base.css';
import '../styles/slide.css';
import '../styles/player.css';
import { createRoot } from 'react-dom/client';
import type { Project } from '../shared/types';
import { DeckPlayer } from './DeckPlayer';

declare global {
  interface Window {
    __PROGSLIDE_PROJECT__: Project;
  }
}

const rootElement = document.getElementById('progslide-root');
const project = window.__PROGSLIDE_PROJECT__;

if (rootElement && project) {
  document.title = project.title || 'ProgSlide';
  createRoot(rootElement).render(<DeckPlayer project={project} standalone />);
} else if (rootElement) {
  rootElement.innerHTML =
    '<div style="padding:48px;font:16px sans-serif;color:#edf4ef;background:#071016;min-height:100vh">这份演示缺少项目数据，无法播放。</div>';
}
