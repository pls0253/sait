/* ============================================================
   PWA Module — Install prompt & service worker
   ============================================================ */

let deferredPrompt = null;

export function initPWA(installBtn) {
  // Listen for beforeinstallprompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });

  // Check if already in standalone mode
  if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
    if (installBtn) installBtn.hidden = true;
  }
}

export function showInstallPrompt(dialog) {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isFile = location.protocol === 'file:';

  const hint = dialog.querySelector('#installHint') || dialog.querySelector('p');

  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => {
      deferredPrompt = null;
    });
    return;
  }

  // Manual instructions
  let html = '<b>Как добавить ярлык</b><p>';
  if (isIOS) {
    html += 'Нажмите «Поделиться» <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle;margin:0 2px"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg> в Safari и выберите «На экран Домой».';
  } else {
    html += '1. Откройте меню браузера (три точки или значок «≡»).<br>';
    html += '2. Выберите «Добавить ярлык», «Добавить на главный экран» или «Установить приложение».<br>';
    html += '3. Подтвердите добавление.';
  }
  html += '</p>';

  if (isFile) {
    html += '<p style="margin-top:12px;color:var(--warning);font-size:13px">⚠ Страница открыта как локальный файл. Ярлык надёжнее добавлять со страницы, открытой по HTTPS.</p>';
  }

  hint.innerHTML = html;
  dialog.showModal();
}

// Generate manifest dynamically (VitePWA handles this in build)
export function generateManifest() {
  return {
    name: 'Маршруты Ярославля',
    short_name: 'Маршруты',
    description: 'Планировщик маршрутов общественного транспорта по Ярославлю',
    theme_color: '#0d5c75',
    background_color: '#f0f4f7',
    display: 'standalone',
    orientation: 'portrait-primary',
    scope: '/',
    start_url: '/',
    lang: 'ru',
    categories: ['travel', 'navigation', 'utilities']
  };
}