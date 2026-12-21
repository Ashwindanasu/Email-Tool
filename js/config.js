/* Phone (GitHub Pages) version only: connects the app to MailDesk on the PC.
 * The PC server address is saved on this device (localStorage).
 * API calls (/api/..., /login, /logout) go to that address. */
(function () {
  const KEY = 'maildesk-server';
  const API = (localStorage.getItem(KEY) || '').replace(/\/+$/, '');
  window.MD_API = API;

  const PAGES = { '/mapping': 'mapping.html', '/': 'email.html', '/email-sent': 'email.html', '/history': 'history.html', '/login': 'login.html' };
  window.mdPage = (p) => PAGES[(p || '').split('?')[0]] || (p && !p.startsWith('/') ? p : 'email.html');

  const isServerPath = (u) => typeof u === 'string' && /^\/(api\/|login$|logout$)/.test(u);
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (!isServerPath(input)) return origFetch(input, init);
    if (!API) {
      return Promise.resolve(new Response(JSON.stringify({
        ok: false, error: 'Not connected to the PC. Tap the "PC" button at the top and enter the server address.'
      }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
    }
    return origFetch(API + input, Object.assign({ credentials: 'include' }, init || {}))
      .catch(() => new Response(JSON.stringify({
        ok: false, error: 'Cannot reach MailDesk on the PC. Is the PC on?'
      }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
  };

  function addServerButton() {
    const css = document.createElement('style');
    css.textContent =
      '.md-srv{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;flex-shrink:0;' +
      'border-radius:999px;border:1px solid #D9DCE8;background:#fff;color:#2B2F45;' +
      'font-family:inherit;font-size:12.5px;font-weight:600;cursor:pointer}' +
      '.md-srv.float{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2000;' +
      'box-shadow:0 4px 14px rgba(30,40,90,.15)}' +
      '.md-srv i{width:8px;height:8px;border-radius:50%;background:#C62828;display:inline-block}' +
      '.md-srv.on i{background:#2E7D32}' +
      '.md-banner{background:#FFF4E5;color:#7A4A00;border-bottom:1px solid #F5D9A8;' +
      'padding:calc(8px + env(safe-area-inset-top)) 14px 8px;font-size:12.5px;font-weight:500;text-align:center}' +
      '.md-banner + .topbar{padding-top:10px !important}';
    document.head.appendChild(css);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'md-srv' + (API ? ' on' : '');
    btn.innerHTML = '<i></i>PC';
    btn.title = API ? 'Connected to ' + API : 'Not connected to the PC';
    btn.addEventListener('click', () => {
      const v = prompt('MailDesk server address on your PC (starts with https://).\nLeave empty to disconnect.', API);
      if (v === null) return;
      const clean = v.trim().replace(/\/+$/, '');
      if (clean && !/^https:\/\//i.test(clean)) { alert('The address must start with https://'); return; }
      if (clean) localStorage.setItem(KEY, clean); else localStorage.removeItem(KEY);
      location.reload();
    });
    // Top bar (built by pwa.js) when there is one, else a floating button (login page).
    const right = document.querySelector('.hx-topbar-right') || document.querySelector('.topbar');
    if (right) right.insertBefore(btn, right.firstChild);
    else { btn.classList.add('float'); document.body.appendChild(btn); }

    if (!API) {
      const b = document.createElement('div');
      b.className = 'md-banner';
      b.textContent = 'Not connected to your PC. Tap the red "PC" button to connect.';
      document.body.insertBefore(b, document.body.firstChild);
    }
  }
  // wait one tick so pwa.js's DOMContentLoaded handler has built the top bar
  const start = () => setTimeout(addServerButton, 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
