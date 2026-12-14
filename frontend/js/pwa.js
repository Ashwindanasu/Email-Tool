/* Makes MailDesk installable as an app (PWA):
 *  - registers the service worker (sw.js)
 *  - shows an "Install app" button in the top bar when the browser allows it
 */
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* not fatal */ });
    });
  }

  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
                     window.matchMedia('(display-mode: window-controls-overlay)').matches;
  if (standalone) document.documentElement.classList.add('is-app');

  let deferredPrompt = null;
  let btn = null;

  function ensureButton() {
    if (btn) return btn;
    const topbar = document.querySelector('.topbar');
    if (!topbar) return null;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hx-install';
    btn.hidden = true;
    btn.title = 'Install MailDesk as an app on this computer';
    btn.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
      '<path d="M7 10l5 5 5-5M12 15V3"/></svg>Install app';
    // put it just before the tabs, on the right side of the top bar
    const tabs = topbar.querySelector('.tabs');
    const right = document.createElement('div');
    right.className = 'hx-topbar-right';
    topbar.insertBefore(right, tabs);
    right.appendChild(btn);
    right.appendChild(tabs);

    btn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) { /* ignore */ }
      deferredPrompt = null;
      btn.hidden = true;
    });
    return btn;
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();               // show our own button instead of the mini-bar
    deferredPrompt = e;
    const b = ensureButton();
    if (b) b.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (btn) btn.hidden = true;
  });
})();
