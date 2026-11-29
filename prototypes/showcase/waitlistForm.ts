// Quản lý form đăng ký Waitlist Chặng 0 (SPEC-018) và gửi sự kiện ẩn danh (SPEC-017).

const MEASUREMENT_KEY = 'vs_g0_mid';
const REF_KEY = 'vs_g0_ref';

export function resolveChannelRef(): string | undefined {
  const params = new URLSearchParams(window.location.search);
  const urlRef = params.get('ref')?.trim();
  if (urlRef) {
    try {
      sessionStorage.setItem(REF_KEY, urlRef.slice(0, 48));
    } catch {
      // Bỏ qua khi in-app browser chặn sessionStorage
    }
    return urlRef.slice(0, 48);
  }
  try {
    return sessionStorage.getItem(REF_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function getDailyMeasurementId(): string {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = sessionStorage.getItem(MEASUREMENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; id?: string };
      if (parsed.date === today && parsed.id) return parsed.id;
    }
    const id = crypto.randomUUID();
    sessionStorage.setItem(MEASUREMENT_KEY, JSON.stringify({ date: today, id }));
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function trackShowcaseEvent(
  name: 'preset_opened' | 'param_changed_first' | 'social_export_committed',
  presetId: string,
): void {
  const ref = resolveChannelRef();
  const payload = {
    measurementId: getDailyMeasurementId(),
    events: [
      {
        name,
        occurredAtMs: Date.now(),
        props: { presetId, ...(ref ? { ref } : {}) },
      },
    ],
  };

  void fetch('/api/v1/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => undefined);
}

export function bindWaitlistForm(formEl: HTMLFormElement): void {
  const emailInput = formEl.querySelector<HTMLInputElement>('#waitlist-email');
  const consentInput = formEl.querySelector<HTMLInputElement>('#waitlist-consent');
  const submitBtn = formEl.querySelector<HTMLButtonElement>('#waitlist-submit');
  const statusEl = formEl.querySelector<HTMLElement>('#waitlist-status');
  if (!emailInput || !consentInput || !submitBtn || !statusEl) return;

  void handleUnsubscribeQuery(statusEl);

  formEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    statusEl.hidden = true;
    statusEl.className = 'status-banner';

    if (!consentInput.checked) {
      showStatus(statusEl, 'error', 'ERR_WAITLIST_CONSENT_REQUIRED: Please confirm consent before joining.');
      return;
    }

    const email = emailInput.value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showStatus(statusEl, 'error', 'Please enter a valid email address.');
      return;
    }

    submitBtn.disabled = true;
    const originalLabel = submitBtn.textContent ?? 'Join Waitlist';
    submitBtn.textContent = 'Joining...';

    try {
      const ref = resolveChannelRef();
      const response = await fetch('/api/v1/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, consent: consentInput.checked, ...(ref ? { ref } : {}) }),
      });
      const data = (await response.json()) as { joined?: boolean; error?: { code?: string; message?: string } };
      if (!response.ok) {
        const msg = data.error?.message ?? 'Could not join waitlist right now.';
        showStatus(statusEl, 'error', data.error?.code ? `${data.error.code}: ${msg}` : msg);
        return;
      }
      showStatus(statusEl, 'success', "You're on the list — we'll email you when Beta opens.");
      emailInput.value = '';
    } catch {
      showStatus(statusEl, 'error', 'Network error while submitting. Please try again.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
}

async function handleUnsubscribeQuery(statusEl: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  if (params.get('unsubscribe') !== '1') return;
  const email = params.get('email');
  const token = params.get('token');
  if (!email || !token) return;

  try {
    const res = await fetch('/api/v1/waitlist', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, token }),
    });
    if (res.ok) {
      showStatus(statusEl, 'success', 'Your email has been permanently removed from the waitlist.');
    } else {
      showStatus(statusEl, 'error', 'Unsubscribe link is invalid or expired.');
    }
  } catch {
    showStatus(statusEl, 'error', 'Unable to process removal right now.');
  }
}

function showStatus(el: HTMLElement, kind: 'error' | 'success', message: string): void {
  el.hidden = false;
  el.className = `status-banner ${kind === 'error' ? 'status-error' : 'status-success'}`;
  el.textContent = message;
}
