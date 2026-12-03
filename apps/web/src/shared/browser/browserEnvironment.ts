const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

interface LegacyMediaQueryList {
  readonly matches: boolean;
  addEventListener?: (type: 'change', listener: (event: { readonly matches: boolean }) => void) => void;
  removeEventListener?: (type: 'change', listener: (event: { readonly matches: boolean }) => void) => void;
  addListener?: (listener: (event: { readonly matches: boolean }) => void) => void;
  removeListener?: (listener: (event: { readonly matches: boolean }) => void) => void;
}

// Kiểm tra nhẹ khả năng WebGL của trình duyệt mà KHÔNG tạo probe context thừa (bảo toàn TC-025 & in-app WebView).
export function isWebGLSupported(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const win = window as unknown as {
      readonly WebGLRenderingContext?: unknown;
      readonly WebGL2RenderingContext?: unknown;
    };
    return Boolean(win.WebGLRenderingContext || win.WebGL2RenderingContext);
  } catch {
    return false;
  }
}

// Đọc prefers-reduced-motion an toàn cho SSR và in-app WebView hạn chế quyền truy cập.
export function readPrefersReducedMotion(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return Boolean(window.matchMedia(REDUCED_MOTION_QUERY)?.matches);
  } catch {
    return false;
  }
}

// Đăng ký lắng nghe prefers-reduced-motion tương thích cả addEventListener mới lẫn addListener trên WebView iOS/Android cũ.
export function subscribeReducedMotionChange(onChange: (matches: boolean) => void): () => void {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return () => undefined;
    }
    const media = window.matchMedia(REDUCED_MOTION_QUERY) as unknown as LegacyMediaQueryList | null;
    if (!media) return () => undefined;
    const handler = (event: { readonly matches: boolean }) => onChange(Boolean(event.matches));
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', handler);
      return () => {
        try {
          media.removeEventListener?.('change', handler);
        } catch {
          // Bỏ qua lỗi cleanup trong sandboxed WebView.
        }
      };
    }
    if (typeof media.addListener === 'function') {
      media.addListener(handler);
      return () => {
        try {
          media.removeListener?.(handler);
        } catch {
          // Bỏ qua lỗi cleanup trong sandboxed WebView.
        }
      };
    }
    return () => undefined;
  } catch {
    return () => undefined;
  }
}

function copyViaTextareaFallback(text: string): boolean {
  if (
    typeof document === 'undefined' ||
    !document.body ||
    typeof document.createElement !== 'function' ||
    typeof document.execCommand !== 'function'
  ) {
    return false;
  }
  const activeEl = document.activeElement as HTMLElement | null;
  const prevFocus = activeEl && typeof activeEl.focus === 'function' ? activeEl : null;
  const host = prevFocus?.closest?.('dialog[open]') ?? document.body;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  host.appendChild(textarea);
  try {
    textarea.focus?.({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange?.(0, text.length);
    return Boolean(document.execCommand('copy'));
  } catch {
    return false;
  } finally {
    textarea.remove();
    try {
      if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
    } catch {
      // Bỏ qua lỗi khôi phục focus trong WebView hạn chế.
    }
  }
}

// Sao chép văn bản an toàn: ưu tiên Clipboard API, tự lùi về textarea + execCommand('copy') khi in-app browser X/Zalo chặn.
export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Rơi xuống nhánh textarea fallback bên dưới.
  }
  try {
    return copyViaTextareaFallback(text);
  } catch {
    return false;
  }
}
