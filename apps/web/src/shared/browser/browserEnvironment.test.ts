import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  copyTextSafely,
  isWebGLSupported,
  readPrefersReducedMotion,
  subscribeReducedMotionChange,
} from './browserEnvironment.js';

describe('browserEnvironment (NFR-6, AS-4 — fallback in-app browser X/Zalo)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('isWebGLSupported trả false khi thiếu window/WebGLRenderingContext hoặc bị SecurityError và true khi có WebGL', () => {
    vi.stubGlobal('window', undefined);
    expect(isWebGLSupported()).toBe(false);

    vi.stubGlobal('window', {});
    expect(isWebGLSupported()).toBe(false);

    vi.stubGlobal('window', { WebGLRenderingContext: function WebGLRenderingContext() {} });
    expect(isWebGLSupported()).toBe(true);

    vi.stubGlobal('window', {
      get WebGLRenderingContext() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    expect(isWebGLSupported()).toBe(false);
  });

  it('readPrefersReducedMotion & subscribeReducedMotionChange hỗ trợ addListener cũ và bắt an toàn SecurityError', () => {
    const legacyHandlers: Array<(e: { matches: boolean }) => void> = [];
    const addListener = vi.fn((fn: (e: { matches: boolean }) => void) => {
      legacyHandlers.push(fn);
    });
    const removeListener = vi.fn();
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: true, addListener, removeListener })),
    });

    expect(readPrefersReducedMotion()).toBe(true);
    const changes: boolean[] = [];
    const unsubscribe = subscribeReducedMotionChange((m) => changes.push(m));
    expect(addListener).toHaveBeenCalledTimes(1);
    legacyHandlers[0]?.({ matches: false });
    expect(changes).toEqual([false]);
    unsubscribe();
    expect(removeListener).toHaveBeenCalledTimes(1);

    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => {
        throw new DOMException('Blocked', 'SecurityError');
      }),
    });
    expect(readPrefersReducedMotion()).toBe(false);
    expect(() => subscribeReducedMotionChange(() => undefined)()).not.toThrow();
  });

  it('copyTextSafely ưu tiên navigator.clipboard và tự rơi về textarea + execCommand(copy) khi bị chặn', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await copyTextSafely('https://vibestage.app/stages/minh')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://vibestage.app/stages/minh');

    // Khi in-app browser từ chối navigator.clipboard -> rơi về textarea ẩn + execCommand('copy') và dọn DOM.
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: vi.fn(async () => {
          throw new DOMException('Denied', 'NotAllowedError');
        }),
      },
    });
    const removed = vi.fn();
    const fakeTextarea = {
      value: '',
      readOnly: false,
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      focus: vi.fn(),
      select: vi.fn(),
      setSelectionRange: vi.fn(),
      remove: removed,
    };
    const dialogAppendChild = vi.fn();
    const prevFocusBtn = {
      isConnected: true,
      focus: vi.fn(),
      closest: vi.fn((sel: string) => (sel === 'dialog[open]' ? { appendChild: dialogAppendChild } : null)),
    };
    const appendChild = vi.fn();
    const execCommand = vi.fn(() => true);
    vi.stubGlobal('document', {
      activeElement: prevFocusBtn,
      body: { appendChild },
      createElement: vi.fn(() => fakeTextarea),
      execCommand,
    });

    expect(await copyTextSafely('https://vibestage.app/stages/zalo')).toBe(true);
    expect(fakeTextarea.value).toBe('https://vibestage.app/stages/zalo');
    expect(fakeTextarea.readOnly).toBe(true);
    expect(dialogAppendChild).toHaveBeenCalledWith(fakeTextarea);
    expect(appendChild).not.toHaveBeenCalled();
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(removed).toHaveBeenCalledTimes(1);
    expect(prevFocusBtn.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
