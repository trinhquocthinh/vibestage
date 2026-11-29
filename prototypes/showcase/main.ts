import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/plus-jakarta-sans';
import {
  canvasToBlob,
  composeSocialCardCanvas,
  triggerBlobDownload,
} from '../shared/exportCanvas4x5.ts';
import type { ParameterControlSpec, PresetId } from '../shared/sceneTypes.ts';
import { bindPrivacyDialog } from './privacyDialog.ts';
import {
  PRESET_CATALOG,
  SharedPrototypePool,
  type AnyPrototypeController,
} from './scenePool.ts';
import { bindWaitlistForm, trackShowcaseEvent } from './waitlistForm.ts';

let hasEditedOnce = false;

function renderControlPanel(
  host: HTMLElement,
  controller: AnyPrototypeController,
  onFirstEdit: () => void,
): void {
  host.innerHTML = '';
  const current = controller.getParams();

  for (const spec of controller.controls) {
    const item = document.createElement('div');
    item.className = `control-item ${spec.kind === 'text' || spec.kind === 'color' ? 'is-wide' : ''}`;
    item.appendChild(buildControlHead(spec, current[spec.key]));
    item.appendChild(buildControlInput(spec, current[spec.key], controller, item, onFirstEdit));
    host.appendChild(item);
  }
}

function buildControlHead(spec: ParameterControlSpec, value: string | number | undefined): HTMLElement {
  const head = document.createElement('div');
  head.className = 'control-head';
  const label = document.createElement('label');
  label.textContent = spec.label;
  label.htmlFor = `ctrl-${spec.key}`;
  head.appendChild(label);

  if (spec.kind === 'range' && typeof value === 'number') {
    const readout = document.createElement('span');
    readout.className = 'tabular';
    readout.dataset.readout = spec.key;
    readout.textContent = value.toFixed(2);
    head.appendChild(readout);
  }
  return head;
}

function buildControlInput(
  spec: ParameterControlSpec,
  value: string | number | undefined,
  controller: AnyPrototypeController,
  item: HTMLElement,
  onFirstEdit: () => void,
): HTMLElement {
  if (spec.kind === 'text') {
    const input = document.createElement('input');
    input.id = `ctrl-${spec.key}`;
    input.className = 'text-input';
    input.type = 'text';
    input.maxLength = spec.maxLength ?? 48;
    input.value = String(value ?? '');
    input.addEventListener('input', () => {
      onFirstEdit();
      controller.updateParams({ [spec.key]: input.value });
    });
    return input;
  }

  if (spec.kind === 'color') {
    const row = document.createElement('div');
    row.className = 'swatch-row';
    for (const hex of spec.swatches ?? []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.style.backgroundColor = hex;
      btn.setAttribute('aria-label', `Select color ${hex}`);
      btn.setAttribute('aria-pressed', String(value === hex));
      btn.addEventListener('click', () => {
        onFirstEdit();
        controller.updateParams({ [spec.key]: hex });
        row.querySelectorAll('button').forEach((el) => el.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
      });
      row.appendChild(btn);
    }
    return row;
  }

  const slider = document.createElement('input');
  slider.id = `ctrl-${spec.key}`;
  slider.className = 'range-input';
  slider.type = 'range';
  slider.min = String(spec.min ?? 0);
  slider.max = String(spec.max ?? 1);
  slider.step = String(spec.step ?? 0.05);
  slider.value = String(value ?? 0.5);
  slider.addEventListener('input', () => {
    onFirstEdit();
    const numeric = Number(slider.value);
    controller.updateParams({ [spec.key]: numeric });
    const readout = item.querySelector<HTMLElement>(`[data-readout="${spec.key}"]`);
    if (readout) readout.textContent = numeric.toFixed(2);
  });
  return slider;
}

async function bootShowcase(): Promise<void> {
  await document.fonts.ready;
  bindPrivacyDialog();

  const waitlistForm = document.querySelector<HTMLFormElement>('#waitlist-form');
  if (waitlistForm) bindWaitlistForm(waitlistForm);

  const webglMount = document.getElementById('webgl-mount');
  const posterImg = document.getElementById('poster-fallback') as HTMLImageElement | null;
  const controlsHost = document.getElementById('controls-grid');
  const badgeEl = document.getElementById('viewport-badge');
  const exportBtn = document.getElementById('export-4x5-btn') as HTMLButtonElement | null;
  const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-preset-tab]'));

  if (!webglMount || !posterImg || !controlsHost || !badgeEl || !exportBtn) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pool = new SharedPrototypePool(webglMount, (reason) => {
    posterImg.hidden = false;
    badgeEl.textContent = reason;
  });

  let activePreset: PresetId = 'tilt-card';

  const selectPreset = (presetId: PresetId) => {
    activePreset = presetId;
    const entry = PRESET_CATALOG.find((item) => item.id === presetId) ?? PRESET_CATALOG[0]!;
    posterImg.src = entry.posterUrl;
    posterImg.hidden = false;

    for (const tab of tabButtons) {
      tab.setAttribute('aria-pressed', String(tab.dataset.presetTab === presetId));
    }

    const controller = pool.mount(presetId, reducedMotion);
    if (controller) {
      posterImg.hidden = true;
      badgeEl.textContent = 'LIVE WEBGL · 1 SHARED CONTEXT';
      renderControlPanel(controlsHost, controller, () => {
        if (!hasEditedOnce) {
          hasEditedOnce = true;
          trackShowcaseEvent('param_changed_first', presetId);
        }
      });
    } else {
      controlsHost.innerHTML = '';
      badgeEl.textContent = reducedMotion
        ? 'REDUCED MOTION · STATIC POSTER'
        : 'FALLBACK · STATIC POSTER';
    }
    trackShowcaseEvent('preset_opened', presetId);
  };

  for (const tab of tabButtons) {
    tab.addEventListener('click', () => {
      const nextId = tab.dataset.presetTab as PresetId | undefined;
      if (nextId) selectPreset(nextId);
    });
  }

  webglMount.addEventListener('pointermove', (event) => {
    const controller = pool.getActive();
    if (!controller) return;
    const rect = webglMount.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    controller.setPointerTilt(nx, ny);
  });
  webglMount.addEventListener('pointerleave', () => pool.getActive()?.setPointerTilt(0, 0));

  const observer = new ResizeObserver((entries) => {
    const controller = pool.getActive();
    if (!controller) return;
    for (const entry of entries) {
      controller.resize(entry.contentRect.width, entry.contentRect.height);
    }
  });
  observer.observe(webglMount);

  exportBtn.addEventListener('click', async () => {
    const controller = pool.getActive();
    if (!controller) {
      const entry = PRESET_CATALOG.find((item) => item.id === activePreset) ?? PRESET_CATALOG[0]!;
      const link = document.createElement('a');
      link.href = entry.exportUrl;
      link.download = `vibestage-${activePreset}-4x5.png`;
      link.click();
      trackShowcaseEvent('social_export_committed', activePreset);
      return;
    }

    exportBtn.disabled = true;
    const original = exportBtn.textContent ?? 'Export 4:5 (1080×1350)';
    exportBtn.textContent = 'Rendering 1080×1350...';
    try {
      const frame = controller.renderAtHeroKeyframe(1080, 1350);
      const composed = composeSocialCardCanvas({
        sourceCanvas: frame,
        width: 1080,
        height: 1350,
        showCornerSignature: true,
      });
      const blob = await canvasToBlob(composed, 'image/png');
      triggerBlobDownload(blob, `vibestage-${activePreset}-4x5.png`);
      trackShowcaseEvent('social_export_committed', activePreset);
    } finally {
      exportBtn.disabled = false;
      exportBtn.textContent = original;
    }
  });

  selectPreset('tilt-card');
}

void bootShowcase();
