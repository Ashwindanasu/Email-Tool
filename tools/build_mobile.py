"""
Builds the phone version of the MailDesk frontend for GitHub Pages.

    python tools\\build_mobile.py

Copies frontend/ to build/mobile/ and changes it so it works from
https://<user>.github.io/<repo>/ instead of from the Flask server:
  - links point to the .html files (no /email-sent, /history routes)
  - every path is relative (the site lives under /<repo>/)
  - js/config.js sends /api/... calls to the PC server address saved in
    the app (button "PC server" at the bottom right)
The original frontend/ folder is not changed.
"""

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "frontend"
OUT = ROOT / "build" / "mobile"

PAGE_MAP = {"/mapping": "mapping.html", "/": "email.html", "/email-sent": "email.html", "/history": "history.html", "/login": "login.html"}

CONFIG_JS = r"""/* Phone (GitHub Pages) version only: connects the app to MailDesk on the PC.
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
"""

INDEX_HTML = """<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>MailDesk</title>
<meta http-equiv="refresh" content="0; url=email.html">
<link rel="manifest" href="manifest.webmanifest">
</head><body><script>location.replace('email.html');</script>
<a href="email.html">Open MailDesk</a></body></html>
"""


def replace_exact(text, old, new, name):
    if old not in text:
        sys.exit(f"build_mobile: expected text not found in {name}: {old!r}\n"
                 "frontend changed - update tools/build_mobile.py")
    return text.replace(old, new)


def fix_html(text):
    for route, page in PAGE_MAP.items():
        text = text.replace(f'href="{route}"', f'href="{page}"')
    text = re.sub(r'(href|src)="/(?!/)', r'\1="', text)      # /icons/x.png -> icons/x.png
    text = text.replace("</head>", '<script src="js/config.js"></script>\n</head>', 1)
    return text


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SRC, OUT)

    for page in OUT.glob("*.html"):
        page.write_text(fix_html(page.read_text(encoding="utf-8")), encoding="utf-8", newline="\n")

    login = OUT / "login.html"
    t = login.read_text(encoding="utf-8")
    t = replace_exact(t, "location.replace(json.next || '/email-sent')", "location.replace(mdPage(json.next))", "login.html")
    login.write_text(t, encoding="utf-8", newline="\n")

    pwa = OUT / "js" / "pwa.js"
    t = pwa.read_text(encoding="utf-8")
    t = replace_exact(t, "register('/sw.js')", "register('sw.js')", "pwa.js")
    t = replace_exact(t, "location.pathname !== '/login'", "!location.pathname.endsWith('login.html')", "pwa.js")
    t = replace_exact(t, "location.href = '/login?next=' + encodeURIComponent(location.pathname);",
                      "location.href = 'login.html';", "pwa.js")
    t = replace_exact(t, "logout.href = '/logout';",
                      "logout.href = 'login.html';\n    logout.addEventListener('click', (e) => { e.preventDefault(); "
                      "fetch('/logout').finally(() => { location.href = 'login.html'; }); });", "pwa.js")
    pwa.write_text(t, encoding="utf-8", newline="\n")

    hist = OUT / "js" / "history.js"
    t = hist.read_text(encoding="utf-8")
    t = replace_exact(t, "window.location.href = '/api/", "window.location.href = window.MD_API + '/api/", "history.js")
    hist.write_text(t, encoding="utf-8", newline="\n")

    sw = OUT / "sw.js"
    t = sw.read_text(encoding="utf-8")
    t = re.sub(r"const VERSION = '([^']+)'", r"const VERSION = '\1-mobile'", t)
    t = t.replace("'/login'", "'login.html'")
    t = re.sub(r"'/(?=[a-z])(?!api/)", "'", t)               # '/css/x.css' -> 'css/x.css'
    t = t.replace("'/email-sent', '/history', ", "").replace("'/', ", "")
    t = t.replace("const SHELL = [", "const SHELL = [\n  'index.html', 'email.html', 'history.html', 'mapping.html', 'js/config.js',", 1)
    sw.write_text(t, encoding="utf-8", newline="\n")

    mf = OUT / "manifest.webmanifest"
    m = json.loads(mf.read_text(encoding="utf-8"))
    m["id"], m["scope"], m["start_url"] = "./", "./", "email.html"
    for icon in m.get("icons", []):
        icon["src"] = icon["src"].lstrip("/")
    for sc in m.get("shortcuts", []):
        sc["url"] = PAGE_MAP.get(sc["url"], sc["url"].lstrip("/"))
        for icon in sc.get("icons", []):
            icon["src"] = icon["src"].lstrip("/")
    mf.write_text(json.dumps(m, indent=2), encoding="utf-8", newline="\n")

    (OUT / "js" / "config.js").write_text(CONFIG_JS, encoding="utf-8", newline="\n")
    (OUT / "index.html").write_text(INDEX_HTML, encoding="utf-8", newline="\n")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")

    # Nothing may still point at the site root.
    leftovers = []
    for f in OUT.rglob("*"):
        if f.suffix in {".html", ".js", ".webmanifest"} and f.name != "config.js":  # config.js maps routes on purpose
            for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
                if re.search(r"""(href|src)="/(?!/)|['"]/(css|js|icons|email-sent|history|sw\.js|offline)""", line):
                    leftovers.append(f"{f.relative_to(OUT)}:{n}: {line.strip()[:100]}")
    if leftovers:
        sys.exit("build_mobile: root paths left:\n" + "\n".join(leftovers))
    print(f"Built {OUT}")


if __name__ == "__main__":
    main()
