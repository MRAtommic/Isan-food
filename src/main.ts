/// <reference types="vite/client" />
import './styles.css';
import { GameEngine } from './game/GameEngine';
import { GameUI } from './ui/GameUI';

const canvasRoot = document.getElementById('canvas-root')!;
const worldLabels = document.getElementById('world-labels')!;
const uiRoot = document.getElementById('ui-root')!;

// Guarantee strictly ONE active WebGL canvas & engine loop even across hot reloads
canvasRoot.innerHTML = '';
worldLabels.innerHTML = '';

let ui: GameUI;

const engine = new GameEngine(
  canvasRoot,
  (snap) => ui?.render(snap),
  (labels) => ui?.renderWorldLabels(labels)
);

ui = new GameUI(uiRoot, worldLabels, engine);

// Clean teardown on Vite HMR so duplicate engines never fight or bounce back to title
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    engine.dispose();
    canvasRoot.innerHTML = '';
    worldLabels.innerHTML = '';
  });
}

(window as unknown as { __kruaIsan: GameEngine }).__kruaIsan = engine;

// Register lightweight PWA Service Worker so Android/iOS users can install "ครัวอีสาน" as a standalone app
if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
