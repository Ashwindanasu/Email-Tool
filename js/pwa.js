/* Makes MailDesk installable as an app (PWA) and adds the top-bar extras:
 *  - registers the service worker (sw.js)
 *  - "Install app" button when the browser allows installing
 *  - "Log out" button
 *  - if the login session has expired, any API call sends you to the login page
 */
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* not fatal */ });
    });
  }

  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
                     window.matchMedia('(display-mode: window-controls-overlay)').matches;
  if (standalone) document.documentElement.classList.add('is-app');

  // Session expired → API answers 401 → go to the login page.
  const origFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const res = await origFetch(...args);
    if (res.status === 401 && !location.pathname.endsWith('login.html')) {
      location.href = 'login.html';
    }
    return res;
  };

  let deferredPrompt = null;
  let installBtn = null;

  const ICON_INSTALL =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
    '<path d="M7 10l5 5 5-5M12 15V3"/></svg>';
  const ICON_LOGOUT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>' +
    '<path d="M16 17l5-5-5-5M21 12H9"/></svg>';

  function buildTopbarExtras() {
    const topbar = document.querySelector('.topbar');
    if (!topbar || topbar.querySelector('.hx-topbar-right')) return;
    const tabs = topbar.querySelector('.tabs');
    const right = document.createElement('div');
    right.className = 'hx-topbar-right';
    topbar.insertBefore(right, tabs);

    installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.className = 'hx-install';
    installBtn.hidden = !deferredPrompt;
    installBtn.title = 'Install MailDesk as an app on this device';
    installBtn.innerHTML = ICON_INSTALL + 'Install app';
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) { /* ignore */ }
      deferredPrompt = null;
      installBtn.hidden = true;
    });

    const logout = document.createElement('a');
    logout.href = 'login.html';
    logout.addEventListener('click', (e) => { e.preventDefault(); fetch('/logout').finally(() => { location.href = 'login.html'; }); });
    logout.className = 'hx-logout';
    logout.title = 'Log out';
    logout.setAttribute('aria-label', 'Log out');
    logout.innerHTML = ICON_LOGOUT;

    right.appendChild(installBtn);
    if (tabs) right.appendChild(tabs);
    right.appendChild(logout);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildTopbarExtras);
  else buildTopbarExtras();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();               // show our own button instead of the mini-bar
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });
})();
