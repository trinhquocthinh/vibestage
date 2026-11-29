import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/plus-jakarta-sans';
import { canvasToBlob, composeSocialCardCanvas, triggerBlobDownload } from '../shared/exportCanvas4x5.ts';
import { createTiltCardScene } from './createTiltCardScene.ts';

async function bootTiltPrototype(): Promise<void> {
  await document.fonts.ready;
  const host = document.getElementById('stage-canvas');
  const exportBtn = document.getElementById('export-btn');
  if (!host || !exportBtn) return;

  const controller = createTiltCardScene(host);
  controller.setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  host.addEventListener('pointermove', (event) => {
    const rect = host.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    controller.setPointerTilt(nx, ny);
  });
  host.addEventListener('pointerleave', () => controller.setPointerTilt(0, 0));

  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      controller.resize(entry.contentRect.width, entry.contentRect.height);
    }
  });
  observer.observe(host);

  exportBtn.addEventListener('click', async () => {
    const frame = controller.renderAtHeroKeyframe(1080, 1350);
    const composed = composeSocialCardCanvas({
      sourceCanvas: frame,
      width: 1080,
      height: 1350,
      showCornerSignature: true,
    });
    const blob = await canvasToBlob(composed, 'image/png');
    triggerBlobDownload(blob, 'vibestage-tilt-card-4x5.png');
  });
}

void bootTiltPrototype();
