// Điều khiển hộp thoại Chính sách Bảo mật Chặng 0 (BR-051).

export function bindPrivacyDialog(): void {
  const openBtn = document.getElementById('open-privacy-btn');
  const closeBtn = document.getElementById('close-privacy-btn');
  const backdrop = document.getElementById('privacy-dialog');
  if (!openBtn || !closeBtn || !backdrop) return;

  const open = () => {
    backdrop.hidden = false;
    closeBtn.focus();
  };
  const close = () => {
    backdrop.hidden = true;
    openBtn.focus();
  };

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !backdrop.hidden) close();
  });
}
