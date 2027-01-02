const toast = document.getElementById('toast');
function showToast(message, type) {
  toast.textContent = message;
  toast.className = 'toast show ' + (type || '');
  setTimeout(() => { toast.className = 'toast'; }, 4000);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ---------------- From dropdown ----------------
 * The hidden <select id="fromSelect"> keeps the value (used by Send);
 * fromPicker below is the styled list the user sees. */
const fromSelect = document.getElementById('fromSelect');
const fromAccounts = [];

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AVATAR_COLORS = ['#3449C7', '#0E7C86', '#7B3FC4', '#C2571A', '#2E7D32', '#B4235A', '#556B2F', '#1F6FB8'];
function fromAvatar(email) {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `<span class="fp-avatar" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}">${escHtml((email[0] || '?').toUpperCase())}</span>`;
}

const fromPicker = (() => {
  const wrap = fromSelect.closest('.cx-select');
  wrap.classList.add('fp');
  fromSelect.classList.add('fp-native');
  fromSelect.tabIndex = -1;
  fromSelect.setAttribute('aria-hidden', 'true');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'fp-trigger';
  trigger.id = 'fromPickerBtn';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const menu = document.createElement('ul');
  menu.className = 'fp-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  wrap.prepend(trigger);
  wrap.appendChild(menu);
  document.querySelector('label[for="fromSelect"]')?.setAttribute('for', 'fromPickerBtn');

  let focused = -1;

  function renderTrigger() {
    const acc = fromAccounts.find(a => a.email === fromSelect.value);
    trigger.classList.toggle('has-value', !!acc);
    trigger.innerHTML = acc
      ? `${fromAvatar(acc.email)}<span class="fp-text"><b>${escHtml(acc.email)}</b><small>${escHtml(acc.username)}</small></span>`
      : `<span class="fp-placeholder">Select a mail ID</span>`;
  }

  function renderMenu() {
    if (!fromAccounts.length) {
      // same link as the Mapping tab (works on the PC and in the phone build)
      const mappingTab = [...document.querySelectorAll('.tabs a')].find(a => a.textContent.trim() === 'Mapping');
      const mappingHref = mappingTab?.getAttribute('href') || '/mapping';
      menu.innerHTML = `<li class="fp-empty">No mail accounts yet. <a href="${escHtml(mappingHref)}">Add one in Mapping</a></li>`;
      return;
    }
    menu.innerHTML = fromAccounts.map((a, i) => `
      <li role="option" data-i="${i}" aria-selected="${a.email === fromSelect.value}" class="${i === focused ? 'focused' : ''}">
        ${fromAvatar(a.email)}
        <span class="fp-text"><b>${escHtml(a.email)}</b><small>${escHtml(a.username)}${a.host_name ? ' · ' + escHtml(a.host_name) : ''}</small></span>
        <span class="fp-check" aria-hidden="true">✓</span>
      </li>`).join('');
  }

  function open() {
    focused = Math.max(0, fromAccounts.findIndex(a => a.email === fromSelect.value));
    renderMenu();
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    menu.querySelector('li.focused')?.scrollIntoView({ block: 'nearest' });
  }
  function close() {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }
  function choose(i) {
    const acc = fromAccounts[i];
    if (!acc) return;
    fromSelect.value = acc.email;
    fromSelect.dispatchEvent(new Event('change', { bubbles: true }));
    renderTrigger();
    close();
    trigger.focus();
  }

  trigger.addEventListener('click', () => (menu.hidden ? open() : close()));
  menu.addEventListener('mousedown', (e) => e.preventDefault());   // keep focus on the trigger
  menu.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) choose(Number(li.dataset.i));
  });
  trigger.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      if (menu.hidden) { open(); return; }
      if (!fromAccounts.length) return;
      focused = (focused + (e.key === 'ArrowDown' ? 1 : -1) + fromAccounts.length) % fromAccounts.length;
      renderMenu();
      menu.querySelector('li.focused')?.scrollIntoView({ block: 'nearest' });
    } else if ((e.key === 'Enter' || e.key === ' ') && !menu.hidden) {
      e.preventDefault();
      choose(focused);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      close();
    }
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });

  renderTrigger();
  return { refresh() { renderTrigger(); if (!menu.hidden) renderMenu(); } };
})();

async function loadFromOptions() {
  try {
    const res = await fetch('/api/mapping/list');
    const json = await res.json();
    if (json.ok) {
      json.data.forEach(row => {
        const opt = document.createElement('option');
        opt.value = row.email;
        opt.textContent = `${row.email}(${row.username})`;
        fromSelect.appendChild(opt);
        fromAccounts.push(row);
      });
    }
  } catch (e) { /* backend offline */ }
  fromPicker.refresh();
}
loadFromOptions();

/* ---------------- To chips ---------------- */
const toChipBox = document.getElementById('toChipBox');
const toInput = document.getElementById('toInput');
let toEmails = [];

function renderChips() {
  toChipBox.querySelectorAll('.chip').forEach(c => c.remove());
  toEmails.forEach((addr, idx) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `${addr} <button type="button" data-idx="${idx}">&times;</button>`;
    toChipBox.insertBefore(chip, toInput);
  });
}

toChipBox.addEventListener('click', (e) => {
  if (e.target.tagName === 'BUTTON') {
    toEmails.splice(Number(e.target.dataset.idx), 1);
    renderChips();
  }
});

function tryAddEmail(raw) {
  const addr = raw.trim().replace(/,$/, '');
  if (!addr) return;
  if (!EMAIL_RE.test(addr)) {
    showToast(`"${addr}" doesn't look like a valid email.`, 'error');
    return;
  }
  if (!toEmails.includes(addr)) toEmails.push(addr);
  renderChips();
}

toInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    tryAddEmail(toInput.value);
    toInput.value = '';
  } else if (e.key === 'Backspace' && !toInput.value && toEmails.length) {
    toEmails.pop();
    renderChips();
  }
});
toInput.addEventListener('blur', () => {
  if (toInput.value.trim()) { tryAddEmail(toInput.value); toInput.value = ''; }
});

/* ---------------- Cc / Bcc toggle ---------------- */
document.getElementById('ccToggle').addEventListener('click', () => {
  document.getElementById('ccRow').style.display = 'flex';
});
document.getElementById('bccToggle').addEventListener('click', () => {
  document.getElementById('bccRow').style.display = 'flex';
});

/* ---------------- Rich text toolbar ---------------- */
const editor = document.getElementById('editor');

document.querySelectorAll('.toolbar button[data-cmd]').forEach(btn => {
  btn.addEventListener('click', () => {
    const cmd = btn.dataset.cmd;
    editor.focus();
    if (cmd === 'createLink') {
      const url = prompt('Enter the link URL:', 'https://');
      if (url) document.execCommand(cmd, false, url);
    } else {
      document.execCommand(cmd, false, null);
    }
  });
});

/* ---------------- Images in the body ----------------
   Every picture (Insert image button, paste, drag & drop) is resized and
   given a style that shows it 600px wide on a computer and the full screen
   width on a phone. The server sends it as an inline picture (cid:), which
   Gmail and Outlook show. */
const IMG_SHOW_W = 600;            // width in the email on a computer
const IMG_FILE_W = 1200;           // pixels kept (2x, sharp on phones)
const imageInput = document.getElementById('imageInput');
let editorRange = null;            // caret position, kept while the file dialog is open

function saveEditorRange() {
  const sel = window.getSelection();
  if (sel.rangeCount && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    editorRange = sel.getRangeAt(0).cloneRange();
  }
}
['keyup', 'mouseup', 'input', 'focus'].forEach(ev => editor.addEventListener(ev, saveEditorRange));

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}

// Resize to at most IMG_FILE_W wide. Photos become JPEG (small); PNG stays PNG
// when it is still small (sharp text, transparent logos). GIF is kept as it is.
async function imageForEmail(file) {
  const img = await loadImage(file);
  const showW = Math.min(IMG_SHOW_W, img.naturalWidth);
  if (file.type === 'image/gif') {
    const src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
    return { src, showW };
  }
  const scale = Math.min(1, IMG_FILE_W / img.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  let src = '';
  if (file.type === 'image/png') {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    src = canvas.toDataURL('image/png');
  }
  if (!src || src.length > 700 * 1024) {           // too big as PNG -> JPEG on white
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    src = canvas.toDataURL('image/jpeg', 0.86);
  }
  return { src, showW };
}

async function insertImages(files) {
  const imgs = [...files].filter(f => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
  if (!imgs.length) return;
  editor.focus();
  if (editorRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(editorRange);
  }
  for (const f of imgs) {
    try {
      const { src, showW } = await imageForEmail(f);
      document.execCommand('insertHTML', false, `<img src="${src}" alt="" data-new-img="1"><br>`);
      // Chrome trims "default" styles like height:auto from insertHTML, so set them here.
      editor.querySelectorAll('img[data-new-img]').forEach(img => {
        img.removeAttribute('data-new-img');
        img.setAttribute('width', showW);
        img.setAttribute('style',
          `display:block;width:100%;max-width:${showW}px;height:auto;border:0;outline:none;text-decoration:none;`);
      });
    } catch {
      showToast(`"${f.name}" could not be read as an image.`, 'error');
    }
  }
  saveEditorRange();
}

document.getElementById('insertImageBtn').addEventListener('click', () => {
  saveEditorRange();
  imageInput.value = '';
  imageInput.click();
});
imageInput.addEventListener('change', () => insertImages(imageInput.files));

// Pasted or dropped pictures get the same resize and fit as the button.
editor.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  e.preventDefault();
  saveEditorRange();
  insertImages(files);
});
editor.addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  e.preventDefault();
  const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (r && editor.contains(r.startContainer)) editorRange = r;
  insertImages(files);
});

/* ---------------- Auto-link URLs (blue, clickable) ---------------- */
// Matches http(s)://… or www.… ; trailing punctuation like "." or ")" is left out.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}]/gi;
const LINK_STYLE = 'color:#1a73e8;text-decoration:underline;';

function makeLink(text) {
  const a = document.createElement('a');
  a.href = /^www\./i.test(text) ? 'https://' + text : text;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.setAttribute('style', LINK_STYLE);
  a.textContent = text;
  return a;
}

// Turns URLs inside one text node into <a> links. If caretOffset is given,
// returns where the caret should go afterwards ({node, offset}).
function linkifyTextNode(textNode, caretOffset) {
  const text = textNode.nodeValue;
  URL_RE.lastIndex = 0;
  if (!URL_RE.test(text)) return null;
  URL_RE.lastIndex = 0;

  const frag = document.createDocumentFragment();
  let last = 0, caret = null, m;
  const addText = (s, start) => {
    if (!s) return;
    const t = document.createTextNode(s);
    frag.appendChild(t);
    if (caretOffset != null && !caret && caretOffset >= start && caretOffset <= start + s.length) {
      caret = { node: t, offset: caretOffset - start };
    }
  };
  while ((m = URL_RE.exec(text))) {
    addText(text.slice(last, m.index), last);
    frag.appendChild(makeLink(m[0]));
    last = m.index + m[0].length;
  }
  addText(text.slice(last), last);
  if (caretOffset != null && !caret) {
    // Caret was right at the end of a link: put it just after the link.
    const after = document.createTextNode('');
    frag.appendChild(after);
    caret = { node: after, offset: 0 };
  }
  textNode.parentNode.replaceChild(frag, textNode);
  return caret;
}

// Linkify every plain-text URL under root (skips text already inside a link).
function linkifyAll(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.parentElement && n.parentElement.closest('a')
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(n => linkifyTextNode(n));
  // Make sure every link (including ones from the toolbar) is blue in the sent email.
  root.querySelectorAll('a').forEach(a => {
    if (!a.getAttribute('style')) a.setAttribute('style', LINK_STYLE);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  });
}

// After Space / Enter, linkify the text just typed and keep the caret in place.
editor.addEventListener('keyup', (e) => {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);

  let node = range.startContainer;
  let offset = range.startOffset;
  if (e.key === 'Enter') {
    // Caret is on the new line; the URL is on the line before it.
    linkifyAll(editor);
    return;
  }
  if (node.nodeType !== Node.TEXT_NODE || (node.parentElement && node.parentElement.closest('a'))) return;
  const caret = linkifyTextNode(node, offset);
  if (caret) {
    const r = document.createRange();
    r.setStart(caret.node, caret.offset);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }
});
editor.addEventListener('paste', () => setTimeout(() => linkifyAll(editor), 0));
editor.addEventListener('blur', () => linkifyAll(editor));

// Clicking a link in the editor opens it in a new browser tab.
editor.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a || !editor.contains(a)) return;
  // Don't open when the user is selecting text by dragging.
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) return;
  e.preventDefault();
  window.open(a.href, '_blank', 'noopener');
});
editor.addEventListener('mouseover', (e) => {
  const a = e.target.closest('a');
  if (a && !a.title) a.title = 'Click to open ' + a.href;
});

document.getElementById('fontName').addEventListener('change', (e) => {
  editor.focus();
  document.execCommand('fontName', false, e.target.value);
});
document.getElementById('fontSize').addEventListener('change', (e) => {
  editor.focus();
  document.execCommand('fontSize', false, e.target.value);
});
document.getElementById('textColor').addEventListener('input', (e) => {
  editor.focus();
  document.execCommand('foreColor', false, e.target.value);
});

/* ---------------- Attachments ---------------- */
const attachBtn = document.getElementById('attachBtn');
const attachInput = document.getElementById('attachInput');
const attachChips = document.getElementById('attachChips');
const folderBtn = document.getElementById('folderBtn');
const folderInput = document.getElementById('folderInput');
let looseFiles = [];      // picked one by one with "Attach files"
let folderFiles = [];     // every file of the folder picked with "Bulk File"
let folderOn = [];        // tick per folder file (false = unticked, not sent) — like the bulk list
let folderActive = [];    // indexes (into folderFiles) of the ticked files
let folderName = '';
let attachedFiles = [];   // "Attach files" + ticked folder files: what matching and Send use
const folderBtnLabel = document.getElementById('folderBtnLabel');

function syncAttached() {
  folderActive = folderFiles.map((_, i) => i).filter(i => folderOn[i] !== false);
  attachedFiles = [...looseFiles, ...folderActive.map(i => folderFiles[i])];
  renderAttachChips();
  renderFolderButtons();
}

// "Bulk File" opens the Bulk File page; once files are uploaded it shows the count.
function renderFolderButtons() {
  const total = folderFiles.length, sel = folderActive.length;
  // Bulk File (Dynamic) needs the people's Excel: enabled only after a Bulk Upload
  const ready = bulkRecords.length > 0;
  folderBtn.disabled = !ready;
  folderBtn.title = ready ? 'Upload each person\'s files: each person gets only their own file'
    : 'Upload the Excel with Bulk Upload first';
  folderBtnLabel.textContent = !total ? 'Bulk File' : sel === total ? `Bulk File (${total})` : `Bulk File (${sel} of ${total})`;
  folderBtn.classList.toggle('bf-has', total > 0);
  renderFileColBtn();
}

attachBtn.addEventListener('click', () => attachInput.click());
attachInput.addEventListener('change', () => {
  Array.from(attachInput.files).forEach(f => looseFiles.push(f));
  attachInput.value = '';
  syncAttached();
});

/* "Bulk File": opens the Bulk File page (from the right). There, "Upload Folder" (a whole
 * folder, sub-folders too) or dragging a folder onto the box adds files; they are listed
 * below. Note: with the Upload Folder button Chrome/Edge always ask "Upload N files to this
 * site?" (a page can't turn that off); dragging the folder in does not ask.
 * Uploading again adds to the list (the same file twice is skipped). Hidden / system files like desktop.ini or
 * ~$temp.docx are skipped. Nothing counts until "Confirm" is clicked: closing the page any
 * other way (×, Cancel, Esc, click outside) puts the files back the way they were. */
const SKIP_FILE = /^(\.|~\$)|^(thumbs\.db|desktop\.ini)$/i;
const bfDrop = document.getElementById('bfDrop');
let bfSnapshot = null;   // files as they were when the page opened
folderBtn.addEventListener('click', () => openFolderModal());
/* Upload Folder: when the page is opened on the PC that runs MailDesk (localhost), the
 * server opens the Windows folder window and hands over the files, so the browser never
 * asks "Upload N files to this site?". From another PC / the phone it falls back to the
 * browser's own folder picker (which does ask). */
const bfFolderBtn = document.getElementById('bfFolderBtn');
const bfFolderLabel = document.getElementById('bfFolderLabel');
const onThisPC = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let bfPicking = false;
bfFolderBtn.addEventListener('click', async () => {
  if (!onThisPC) { folderInput.click(); return; }
  if (bfPicking) return;
  bfPicking = true;
  bfFolderBtn.disabled = true;
  bfFolderLabel.textContent = 'Choose the folder…';
  try {
    const res = await fetch('/api/local/pick-folder', { method: 'POST' });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.ok) {
      if (j.error === 'not_local' || res.status === 403) { folderInput.click(); return; }
      showToast(j.error || 'Could not open the folder.', 'error'); return;
    }
    if (j.cancelled) return;
    if (!j.files.length) { showToast('That folder has no files.', 'error'); return; }
    const files = new Array(j.files.length);
    let done = 0, next = 0;
    const worker = async () => {
      while (next < j.files.length) {
        const k = next++;
        const it = j.files[k];
        const r = await fetch(`/api/local/file?t=${encodeURIComponent(j.token)}&p=${encodeURIComponent(it.rel)}`);
        if (!r.ok) throw new Error(`Could not read ${it.rel}`);
        const blob = await r.blob();
        const f = new File([blob], it.rel.split('/').pop(), { type: blob.type });
        f.bfPath = `${j.name}/${it.rel}`;
        files[k] = f;
        bfFolderLabel.textContent = `Loading ${++done} of ${j.files.length}…`;
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, j.files.length) }, worker));
    addBulkFiles(files);
  } catch (e) {
    showToast(e.message || 'Could not load the folder.', 'error');
  } finally {
    bfPicking = false;
    bfFolderBtn.disabled = false;
    bfFolderLabel.textContent = 'Upload Folder';
  }
});
document.getElementById('bfClearBtn').addEventListener('click', () => {
  if (!confirm(`Remove all ${folderFiles.length} files from Bulk File?`)) return;
  folderFiles = []; folderOn = []; folderName = '';
  syncAttached();
  renderFolderTable();
});

// "Folder/sub/file.pdf" for a file from Upload Folder or a dropped folder ('' for a loose file)
const relPath = (f) => f.webkitRelativePath || f.bfPath || '';

function addBulkFiles(list) {
  const fileKey = (f) => `${relPath(f) || f.name}|${f.size}`;
  const have = new Set(folderFiles.map(fileKey));
  const files = Array.from(list).filter(f => !SKIP_FILE.test(f.name) && !have.has(fileKey(f)));
  if (!files.length) { showToast(list.length ? 'Those files are already in the list.' : 'No files found.', 'error'); return; }
  const first = !folderFiles.length;
  folderFiles = [...folderFiles, ...files];
  folderOn = [...folderOn, ...files.map(() => true)];
  if (!folderName) folderName = relPath(files[0]).split('/')[0] || 'Bulk File';
  syncAttached();
  folderSearch.value = '';
  renderFolderTable();
  showToast(`${files.length} file${files.length === 1 ? '' : 's'} added.`, 'success');
  if (first || !attachPattern) focusNameBox();   // next step: the file name
}
folderInput.addEventListener('change', () => { addBulkFiles(folderInput.files); folderInput.value = ''; });

// Drag a folder (or files) onto the upload box. Folders are read with all sub-folders.
function readDropEntry(entry, path) {
  if (entry.isFile) {
    return new Promise((res) => entry.file((f) => { f.bfPath = path + f.name; res([f]); }, () => res([])));
  }
  const reader = entry.createReader();
  const all = [];
  return new Promise((res) => {
    const next = () => reader.readEntries(async (batch) => {   // gives ~100 at a time; read until empty
      if (!batch.length) {
        const parts = await Promise.all(all.map(e => readDropEntry(e, `${path}${entry.name}/`)));
        res(parts.flat());
      } else { all.push(...batch); next(); }
    }, () => res([]));
    next();
  });
}
['dragenter', 'dragover'].forEach(ev => bfDrop.addEventListener(ev, (e) => { e.preventDefault(); bfDrop.classList.add('over'); }));
bfDrop.addEventListener('dragleave', (e) => { if (!bfDrop.contains(e.relatedTarget)) bfDrop.classList.remove('over'); });
// a drop that misses the box must not open the file in the browser tab
['dragover', 'drop'].forEach(ev => document.getElementById('folderModal').addEventListener(ev, (e) => e.preventDefault()));
bfDrop.addEventListener('drop', async (e) => {
  e.preventDefault();
  bfDrop.classList.remove('over');
  const entries = Array.from(e.dataTransfer.items || [])
    .map(it => (it.webkitGetAsEntry ? it.webkitGetAsEntry() : null)).filter(Boolean);
  if (!entries.length) { addBulkFiles(e.dataTransfer.files); return; }
  const files = (await Promise.all(entries.map(en => readDropEntry(en, '')))).flat();
  addBulkFiles(files);
});

function renderAttachChips() {
  attachChips.innerHTML = '';
  if (folderFiles.length) {
    const chip = document.createElement('span');
    chip.className = 'attach-chip folder-chip';
    const total = folderFiles.length, sel = folderActive.length;
    chip.innerHTML = `📁 ${escHtml(folderName)} · ${sel === total ? '' : `${sel} of `}${total} file${total === 1 ? '' : 's'} ` +
      `<button type="button" class="chip-view" data-view-folder="1" title="See the files in this folder">View</button>` +
      `<button type="button" data-folder="1" title="Remove folder">&times;</button>`;
    attachChips.appendChild(chip);
  }
  looseFiles.forEach((f, idx) => {
    const chip = document.createElement('span');
    chip.className = 'attach-chip';
    chip.innerHTML = `<span class="chip-name" data-view-idx="${idx}" title="Click to view">📎 ${escHtml(f.name)}</span> ` +
      `<button type="button" data-idx="${idx}">&times;</button>`;
    attachChips.appendChild(chip);
  });
}
attachChips.addEventListener('click', (e) => {
  const t = e.target.closest('[data-view-folder], [data-view-idx], button');
  if (!t) return;
  if (t.dataset.viewFolder) { openFolderModal(); return; }
  if (t.dataset.viewIdx) { previewFile(looseFiles[Number(t.dataset.viewIdx)]); return; }
  if (t.dataset.folder) { folderFiles = []; folderOn = []; folderName = ''; }
  else looseFiles.splice(Number(t.dataset.idx), 1);
  syncAttached();
});

/* ---------------- See the Bulk File folder + view a file on this page ---------------- */
const folderModal = document.getElementById('folderModal');
const folderTableBody = document.getElementById('folderTableBody');
const folderSearch = document.getElementById('folderSearch');
const previewModal = document.getElementById('previewModal');
const previewBody = document.getElementById('previewBody');
let previewUrl = null;

const fmtSize = (b) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

const folderSelectAll = document.getElementById('folderSelectAll');

// folder file index -> names of the people in the bulk list who get it
function folderOwners() {
  const owners = new Map();
  if (!bulkRecords.length || !attachPattern) return owners;
  const offset = looseFiles.length;
  selectedBulkRecords().forEach(r => filesForRecord(r).idx.forEach(i => {
    const k = folderActive[i - offset];
    if (k === undefined) return;
    if (!owners.has(k)) owners.set(k, []);
    owners.get(k).push(r.name || r.email);
  }));
  return owners;
}

function visibleFolderRows() {
  const q = folderSearch.value.trim().toLowerCase();
  return folderFiles.map((f, i) => ({ f, i }))
    .filter(({ f }) => !q || (relPath(f) || f.name).toLowerCase().includes(q));
}

function updateFolderCounts() {
  const total = folderFiles.length, sel = folderActive.length;
  const pill = document.getElementById('folderCountPill');
  pill.hidden = !total;
  pill.textContent = sel === total ? total : `${sel} / ${total}`;
  const vis = visibleFolderRows();
  const visOn = vis.filter(({ i }) => folderOn[i] !== false).length;
  folderSelectAll.checked = vis.length > 0 && visOn === vis.length;
  folderSelectAll.indeterminate = visOn > 0 && visOn < vis.length;
}

function renderFolderTable() {
  const showOwners = bulkRecords.length > 0 && !!attachPattern;
  const owners = folderOwners();
  document.getElementById('folderOwnerHead').hidden = !showOwners;
  const rows = visibleFolderRows();
  folderTableBody.innerHTML = rows.length ? rows.map(({ f, i }) => {
    const on = folderOn[i] !== false;
    const sub = relPath(f).split('/').slice(1, -1).join(' / ');
    const who = owners.get(i);
    const goesTo = !on ? '<span class="ff-none">Unticked · not sent</span>'
      : who ? `<span class="file-ok">${escHtml(who.join(', '))}</span>` : '<span class="ff-none">Not in the list</span>';
    return `<tr class="${on ? '' : 'ff-off'}">` +
      `<td class="row-check"><input type="checkbox" class="folder-row-check" data-i="${i}" ${on ? 'checked' : ''}></td>` +
      `<td class="row-index">${i + 1}</td>` +
      `<td><b class="ff-name">${escHtml(f.name)}</b>${sub ? `<small class="ff-sub">in ${escHtml(sub)}</small>` : ''}</td>` +
      `<td class="ff-size">${fmtSize(f.size)}</td>` +
      (showOwners ? `<td>${goesTo}</td>` : '') +
      `<td class="ff-act"><button type="button" class="hx-btn hx-btn-light hx-btn-sm" data-preview="${i}">View</button></td></tr>`;
  }).join('') : `<tr><td colspan="6" class="empty">No file matches "${escHtml(folderSearch.value)}".</td></tr>`;
  updateFolderCounts();
  // Empty: only the big upload area. With files: smaller upload area, list below.
  const has = folderFiles.length > 0;
  document.getElementById('bfNameBox').hidden = !has;
  document.getElementById('bfTop').classList.toggle('split', has);   // Upload | File name side by side
  if (has) {   // left card: "📁 rough   4 files · 1.4 MB"
    document.getElementById('bfSumName').textContent = folderName || 'Bulk File';
    document.getElementById('bfSumInfo').textContent =
      `${folderFiles.length} file${folderFiles.length === 1 ? '' : 's'} · ${fmtSize(folderFiles.reduce((t, f) => t + f.size, 0))}`;
  }
  renderNameMatch();
  document.getElementById('bfListBar').hidden = !has;
  document.getElementById('bfListWrap').hidden = !has;
  document.getElementById('bfClearBtn').hidden = !has;
  bfDrop.classList.toggle('compact', has);
  const on = folderOn.filter(Boolean).length;
  document.getElementById('bfFootNote').innerHTML = has
    ? `<b>${on}</b> of ${folderFiles.length} file${folderFiles.length === 1 ? '' : 's'} will be used.`
    : 'No files yet.';
}

function openFolderModal() {
  bfSnapshot = { files: [...folderFiles], on: [...folderOn], name: folderName, pattern: attachPattern };
  folderSearch.value = '';
  setupNameBox();   // also draws the list
  folderModal.classList.add('open');
}
// Confirm: keep the files and file name. Cancel / × / Esc / click outside: put them back as they were.
function confirmFolderModal() {
  if (folderFiles.length) {
    const problem = patternProblem(modePattern.value);
    if (problem) { modeErr.textContent = problem; modeErr.hidden = false; focusNameBox(); return; }
  }
  bfSnapshot = null;
  folderModal.classList.remove('open');
  syncAttached();
  const on = folderActive.length;
  if (on) showToast(`Bulk File: ${on} file${on === 1 ? '' : 's'} ready.`, 'success');
}
function cancelFolderModal() {
  if (bfSnapshot) {
    folderFiles = bfSnapshot.files; folderOn = bfSnapshot.on; folderName = bfSnapshot.name;
    attachPattern = bfSnapshot.pattern;
    bfSnapshot = null;
    syncAttached();
  }
  folderModal.classList.remove('open');
}
folderSearch.addEventListener('input', renderFolderTable);
folderTableBody.addEventListener('click', (e) => {
  const b = e.target.closest('[data-preview]');
  if (b) previewFile(folderFiles[Number(b.dataset.preview)]);
});
// Untick a file = it is not sent (to anyone). Select all works on the rows shown (search).
folderTableBody.addEventListener('change', (e) => {
  if (!e.target.classList.contains('folder-row-check')) return;
  folderOn[Number(e.target.dataset.i)] = e.target.checked;
  syncAttached();
  renderFolderTable();
});
folderSelectAll.addEventListener('change', () => {
  visibleFolderRows().forEach(({ i }) => { folderOn[i] = folderSelectAll.checked; });
  syncAttached();
  renderFolderTable();
});
document.getElementById('closeFolderModal').addEventListener('click', cancelFolderModal);
document.getElementById('bfCancelBtn').addEventListener('click', cancelFolderModal);
document.getElementById('bfConfirmBtn').addEventListener('click', confirmFolderModal);
folderModal.addEventListener('click', (e) => { if (e.target === folderModal) cancelFolderModal(); });

// Show a file inside the page: PDF, images, text. Other types get a Download button.
function previewFile(file) {
  if (!file) return;
  closePreview();
  previewUrl = URL.createObjectURL(file);
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const type = file.type || '';
  document.getElementById('previewTitle').textContent = file.name;
  document.getElementById('previewSize').textContent = fmtSize(file.size);
  const dl = document.getElementById('previewDownload');
  dl.href = previewUrl; dl.download = file.name;
  if (type === 'application/pdf' || ext === 'pdf') {
    previewBody.innerHTML = `<iframe title="${escHtml(file.name)}" src="${previewUrl}"></iframe>`;
  } else if (type.startsWith('image/')) {
    previewBody.innerHTML = `<div class="pv-img"><img alt="${escHtml(file.name)}" src="${previewUrl}"></div>`;
  } else if (type.startsWith('text/') || ['txt', 'csv', 'log', 'json', 'xml'].includes(ext)) {
    previewBody.innerHTML = '<pre class="pv-text">Loading…</pre>';
    file.slice(0, 512 * 1024).text().then(t => { const pre = previewBody.querySelector('.pv-text'); if (pre) pre.textContent = t; });
  } else {
    previewBody.innerHTML = `<div class="pv-none"><b>.${escHtml(ext || 'file')}</b> files can't be shown here.` +
      `<span>Click <b>Download</b> to open it on your PC.</span></div>`;
  }
  previewModal.classList.add('open');
}
function closePreview() {
  previewModal.classList.remove('open');
  previewBody.innerHTML = '';
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
}
document.getElementById('closePreviewModal').addEventListener('click', closePreview);
previewModal.addEventListener('click', (e) => { if (e.target === previewModal) closePreview(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (previewModal.classList.contains('open')) closePreview();
  else if (folderModal.classList.contains('open')) cancelFolderModal();
});

/* ---------------- Bulk upload ---------------- */
const bulkUploadBtn = document.getElementById('bulkUploadBtn');
const bulkFileInput = document.getElementById('bulkFileInput');
const viewBulkBtn = document.getElementById('viewBulkBtn');
const bulkModal = document.getElementById('bulkModal');
const bulkTableBody = document.getElementById('bulkTableBody');
const bulkCountPill = document.getElementById('bulkCountPill');
let bulkAll = [];       // every row of the Excel; a repeated email has dup: true
let bulkRecords = [];   // the rows in use: bulkAll without the repeats, unless "Allow Duplicate" is ticked
let bulkColumns = [];   // column titles of the uploaded Excel, offered by typing "/"
const bulkAllowDup = document.getElementById('bulkAllowDup');
const bulkDupCount = document.getElementById('bulkDupCount');

function applyDupSetting() {
  bulkRecords = bulkAllowDup.checked ? bulkAll.slice() : bulkAll.filter(r => !r.dup);
  const dups = bulkAll.filter(r => r.dup).length;
  bulkDupCount.hidden = !dups;
  bulkDupCount.textContent = `${dups} repeat${dups === 1 ? '' : 's'}`;
  bulkDupCount.title = `${dups} row${dups === 1 ? '' : 's'} repeat an email that is already in the list`;
}

bulkUploadBtn.addEventListener('click', () => bulkFileInput.click());

bulkFileInput.addEventListener('change', async () => {
  const file = bulkFileInput.files[0];
  if (!file) return;

  const fd = new FormData();
  fd.append('file', file);

  bulkUploadBtn.textContent = 'Uploading…';
  bulkUploadBtn.disabled = true;

  try {
    const res = await fetch('/api/bulk-upload', { method: 'POST', body: fd });
    const json = await res.json();
    if (json.ok) {
      bulkAll = json.records;
      bulkColumns = json.columns || [];
      applyDupSetting();
      viewBulkBtn.style.display = 'inline-flex';
      updateBulkCounts();
      bulkUploadBtn.textContent = 'Replace File';
      const dups = bulkAll.filter(r => r.dup).length;
      const dupNote = !dups ? '' : bulkAllowDup.checked
        ? ` (${dups} repeated email${dups === 1 ? '' : 's'} included.)`
        : ` ${dups} repeated email${dups === 1 ? ' is' : 's are'} left out. Tick "Allow Duplicate" in View List to include them.`;
      showToast(`${bulkRecords.length} recipients loaded.` + dupNote +
        (bulkColumns.length && !dups ? ' Type / in the message to add a column like /Name.' : ''), 'success');
      if (attachPattern && patternProblem(attachPattern)) attachPattern = '';   // new Excel lacks its columns
      renderFolderButtons();   // enables Bulk File, refreshes the File name button
    } else {
      showToast(json.error || 'Could not read that file.', 'error');
      bulkUploadBtn.textContent = 'Bulk Upload';
    }
  } catch (e) {
    showToast('Network error while uploading.', 'error');
    bulkUploadBtn.textContent = 'Bulk Upload';
  } finally {
    bulkUploadBtn.disabled = false;
    bulkFileInput.value = '';
  }
});

const bulkSelectAll = document.getElementById('bulkSelectAll');

function selectedBulkRecords() {
  return bulkRecords.filter(r => r.selected !== false);
}

function updateBulkCounts() {
  const sel = selectedBulkRecords().length;
  const total = bulkRecords.length;
  bulkCountPill.textContent = sel === total ? total : `${sel} / ${total}`;
  viewBulkBtn.textContent = sel === total ? `View List (${total})` : `View List (${sel} of ${total})`;
  bulkSelectAll.checked = total > 0 && sel === total;
  bulkSelectAll.indeterminate = sel > 0 && sel < total;
}

/* ---------------- Per-person files (Bulk File) ----------------
 * The Bulk File page has a "File name" box: typed with Excel columns in {braces}: "{File Name}", "{Name}.pdf",
 * "{Date}_{Sector}_{Phone Number}". Each person's own row fills it in and that
 * file from the folder goes to that person (like the WhatsApp Sender). A value
 * may hold several names separated by ";". Matching is exact (capitals, spaces and
 * symbols count); only the ending may be left out: "Ashwin" matches Ashwin.pdf.
 * Files added with "Attach files" still go to everyone. */
const fileColBtn = document.getElementById('fileColBtn');
const modePattern = document.getElementById('modePattern');
const modeChips = document.getElementById('modeChips');
const modeErr = document.getElementById('modeErr');
let attachPattern = '';   // the typed file name, e.g. "{Name}.pdf"

const PATTERN_RE = /\{([^{}]+)\}/g;
const patternColumns = (p) => [...p.matchAll(PATTERN_RE)].map(m => m[1].trim());
// {Name} and {Email} always work, like in the message
const knownColumns = () => new Set([...bulkColumns, 'Name', 'Email'].map(c => c.toLowerCase()));

// What is wrong with a typed file name, or '' when it is fine
function patternProblem(p) {
  if (!p.trim()) return 'Type the file name, for example {Name}.pdf';
  if (!patternColumns(p).length) return 'Add at least one column in { }, for example {Name}.pdf';
  const known = knownColumns();
  const bad = patternColumns(p).find(c => !known.has(c.toLowerCase()));
  return bad ? `"${bad}" is not a column in the Excel.` : '';
}

// This person's file name: {Column} -> the value in their row
function fileNameFor(r, p) {
  const lookup = { name: r.name || '', email: r.email || '' };
  Object.entries(r.fields || {}).forEach(([k, v]) => { if (v !== '' && v != null) lookup[k.trim().toLowerCase()] = v; });
  const empty = [];
  const text = p.replace(PATTERN_RE, (_, c) => {
    const v = String(lookup[c.trim().toLowerCase()] ?? '').trim();
    if (!v) empty.push(c.trim());
    return v;
  });
  return { text, empty };
}

// Per-person sending is on when there is a bulk list and a Bulk File folder.
const isDynamic = () => bulkRecords.length > 0 && folderFiles.length > 0;

const FILE_COLUMN_NAMES = ['file name', 'filename', 'file', 'files', 'file names', 'pdf', 'pdf file', 'pdf name',
  'pdf file name', 'attachment', 'attachments', 'attachment name', 'document', 'document name', 'boarding pass'];

function guessFileColumn() {
  const norm = (s) => s.toLowerCase().replace(/[_\s]+/g, ' ').trim();
  return bulkColumns.find(c => FILE_COLUMN_NAMES.includes(norm(c)))
    || bulkColumns.find(c => /file|pdf|attach/i.test(c)) || '';
}

// The "File name" box on the Bulk File page. Typing updates "Goes to" in the list right
// away; Confirm checks it. Click a column to add {Column} where the cursor is.
function setupNameBox() {
  const guess = guessFileColumn();
  modePattern.value = attachPattern || (guess ? `{${guess}}` : '');
  modePattern.disabled = !bulkColumns.length;
  modePattern.placeholder = bulkColumns.length ? 'For example: {Name}.pdf' : 'The Excel has no column titles';
  modeChips.innerHTML = bulkColumns.map(c =>
    `<button type="button" class="mode-chip" data-col="${escHtml(c)}" title="Add {${escHtml(c)}}">${escHtml(c)}</button>`).join('');
  modeErr.hidden = true;
  applyPattern();
}
function applyPattern() {
  const v = modePattern.value.trim();
  attachPattern = v && !patternProblem(v) ? v : '';
  // light up the columns used in the name
  const used = new Set(patternColumns(v).map(c => c.toLowerCase()));
  modeChips.querySelectorAll('.mode-chip').forEach(ch => ch.classList.toggle('on', used.has(ch.dataset.col.toLowerCase())));
  renderFileColBtn();
  renderFolderTable();   // also refreshes the "matched" badge
}
// "3 of 4 people matched" badge next to File name
function renderNameMatch() {
  const badge = document.getElementById('bfNameMatch');
  if (attachPattern && folderFiles.length && bulkRecords.length) {
    const people = selectedBulkRecords();
    const found = people.filter(r => { const m = filesForRecord(r); return m.idx.length && !m.missing.length; }).length;
    badge.textContent = `${found} of ${people.length} people matched`;
    badge.classList.toggle('warn', found < people.length);
    badge.hidden = false;
  } else badge.hidden = true;
}
function focusNameBox() {
  modePattern.focus();
  modePattern.setSelectionRange(modePattern.value.length, modePattern.value.length);
}
modePattern.addEventListener('input', () => { modeErr.hidden = true; applyPattern(); });
modePattern.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmFolderModal(); } });
modeChips.addEventListener('mousedown', (e) => { if (e.target.closest('.mode-chip')) e.preventDefault(); });
modeChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.mode-chip');
  if (!chip) return;
  const token = `{${chip.dataset.col}}`;
  const s = modePattern.selectionStart ?? modePattern.value.length, t = modePattern.selectionEnd ?? s;
  modePattern.value = modePattern.value.slice(0, s) + token + modePattern.value.slice(t);
  modePattern.focus();
  modePattern.setSelectionRange(s + token.length, s + token.length);
  modeErr.hidden = true;
  applyPattern();
});

function renderFileColBtn() {
  // Dynamic only: shown next to Bulk File when there is a bulk list and Bulk File files
  fileColBtn.style.display = isDynamic() && bulkColumns.length ? 'inline-flex' : 'none';
  fileColBtn.textContent = attachPattern ? `File name: ${attachPattern}` : 'File name: not set';
}
fileColBtn.addEventListener('click', () => { openFolderModal(); focusNameBox(); });

// This person's own files from the Bulk File folder, using the typed file name (pattern).
// Returns { names: [file names made for this person], idx: [attachedFiles index], missing: ['2.pdf (not in folder)', ...] }
function filesForRecord(r, pattern = attachPattern) {
  const made = fileNameFor(r, pattern);
  const idx = [], missing = [];
  if (made.empty.length) {   // e.g. {Name} is blank in this row: no file name can be made
    return { names: [], idx, missing: [`no ${made.empty.join(', ')} in the Excel`] };
  }
  const names = made.text.split(/[;\n|]+/)
    .map(s => s.trim().replace(/^"+|"+$/g, '').split(/[\\/]/).pop().trim())
    .filter(Boolean);
  const offset = looseFiles.length;   // attachedFiles = [...looseFiles, ...ticked folder files]
  // Exact match, capitals count. The ending may be left out:
  // "Ashwin.pdf" -> Ashwin.pdf; "Ashwin" -> Ashwin.pdf (and Ashwin.xlsx too, if both are there);
  // "ashwin" does NOT match Ashwin.pdf.
  const baseName = (s) => s.replace(/\.[^.]+$/, '');
  names.forEach(name => {
    // j = position among the ticked folder files -> attachedFiles index offset + j
    const exact = folderActive.map((fi, j) => (folderFiles[fi].name === name ? offset + j : -1)).filter(i => i >= 0);
    const byBase = folderActive.map((fi, j) => (baseName(folderFiles[fi].name) === name ? offset + j : -1)).filter(i => i >= 0);
    if (exact.length > 1) {   // the same file name in two sub-folders: can't tell which one
      missing.push(`${name} (matches ${exact.length} files: ${exact.map(i => attachedFiles[i].name).join(', ')})`);
    } else if (exact.length || byBase.length) {
      (exact.length ? exact : byBase).forEach(i => { if (!idx.includes(i)) idx.push(i); });
    } else if (folderFiles.some((f, i) => folderOn[i] === false && (f.name === name || baseName(f.name) === name))) {
      missing.push(`${name} (unticked)`);
    } else missing.push(`${name} (not in folder)`);
  });
  return { names, idx, missing };
}

function fileCellHtml(r) {
  if (!attachPattern) return '<span class="file-miss">Set the file name first (File name button)</span>';
  const m = filesForRecord(r);
  if (!m.names.length) return `<span class="file-miss">✗ ${escHtml(m.missing[0] || 'no file name')}</span>`;
  const ok = m.idx.map(i => `<span class="file-ok">✓ <a href="#" class="file-link" data-att="${i}" title="View this file">${escHtml(attachedFiles[i].name)}</a></span>`);
  const bad = m.missing.map(t => `<span class="file-miss">✗ ${escHtml(t)}</span>`);
  return [...ok, ...bad].join('<br>');
}

function renderBulkTable() {
  const dynamic = isDynamic();
  document.getElementById('bulkFileHead').hidden = !dynamic;
  bulkTableBody.innerHTML = bulkRecords.map((r, i) =>
    `<tr><td class="row-check"><input type="checkbox" class="bulk-row-check" data-index="${i}" ${r.selected !== false ? 'checked' : ''}></td>` +
    `<td class="row-index">${i + 1}</td><td>${escHtml(r.name) || '—'}</td><td>${escHtml(r.email)}` +
    (r.dup ? '<span class="dup-tag" title="This email is also on an earlier row">Repeat</span>' : '') + `</td>` +
    (dynamic ? `<td class="file-col">${fileCellHtml(r)}</td>` : '') + `</tr>`
  ).join('');
  updateBulkCounts();
}

viewBulkBtn.addEventListener('click', () => {
  renderBulkTable();
  bulkModal.classList.add('open');
});

bulkAllowDup.addEventListener('change', () => {
  applyDupSetting();
  renderBulkTable();
  renderFolderButtons();   // the Bulk File matches depend on who is in the list
});

bulkSelectAll.addEventListener('change', () => {
  const on = bulkSelectAll.checked;
  bulkRecords.forEach(r => { r.selected = on; });
  bulkTableBody.querySelectorAll('.bulk-row-check').forEach(cb => { cb.checked = on; });
  updateBulkCounts();
});

bulkTableBody.addEventListener('click', (e) => {
  const a = e.target.closest('.file-link');
  if (!a) return;
  e.preventDefault();
  previewFile(attachedFiles[Number(a.dataset.att)]);
});
bulkTableBody.addEventListener('change', (e) => {
  if (!e.target.classList.contains('bulk-row-check')) return;
  bulkRecords[Number(e.target.dataset.index)].selected = e.target.checked;
  updateBulkCounts();
});
document.getElementById('closeBulkModal').addEventListener('click', () => {
  bulkModal.classList.remove('open');
});
bulkModal.addEventListener('click', (e) => { if (e.target === bulkModal) bulkModal.classList.remove('open'); });

/* ---------------- Mail merge: "/" inserts an Excel column ----------------
 * Typing "/" (at the start of a word) in the message or the subject lists the
 * uploaded file's column titles. The message gets a blue tag, the subject gets
 * {{Column}} text. On Send every tag becomes {{Column}} and the server fills in
 * each person's own value, one separate email per person. */
const subjectInput = document.getElementById('subjectInput');
const SLASH_RE = /(^|[\s (])\/([^\s /]{0,40})$/;
const mergeMenu = document.createElement('ul');
mergeMenu.className = 'mm-menu';
mergeMenu.setAttribute('role', 'listbox');
mergeMenu.hidden = true;
document.body.appendChild(mergeMenu);

let mm = null;            // { target: 'editor'|'input', query, items, focused, node, start, end }
let mmDismissed = null;   // where Esc closed it, so it doesn't pop up again for the same "/"

function renderMergeMenu(anchorRect) {
  if (!bulkColumns.length) {
    mergeMenu.innerHTML = '<li class="mm-empty">Upload an Excel file with <b>Bulk Upload</b> first, then type / to pick a column.</li>';
  } else {
    mergeMenu.innerHTML = mm.items.map((col, i) =>
      `<li role="option" data-i="${i}" class="${i === mm.focused ? 'focused' : ''}">
        <span class="mm-slash">/</span><b>${escHtml(col)}</b></li>`).join('');
  }
  mergeMenu.hidden = false;
  const w = Math.min(240, window.innerWidth - 16);
  mergeMenu.style.width = w + 'px';
  let left = Math.min(Math.max(8, anchorRect.left), window.innerWidth - w - 8);
  let top = anchorRect.bottom + 6;
  const h = mergeMenu.offsetHeight;
  if (top + h > window.innerHeight - 8) top = Math.max(8, anchorRect.top - h - 6);   // no room below: open upwards
  mergeMenu.style.left = left + 'px';
  mergeMenu.style.top = top + 'px';
  mergeMenu.querySelector('li.focused')?.scrollIntoView({ block: 'nearest' });
}

function closeMergeMenu() { mm = null; mergeMenu.hidden = true; }

function openMergeMenu(state, anchorRect) {
  const q = state.query.toLowerCase();
  const items = bulkColumns.filter(c => c.toLowerCase().includes(q))
    .sort((a, b) => a.toLowerCase().startsWith(q) === b.toLowerCase().startsWith(q) ? 0 : a.toLowerCase().startsWith(q) ? -1 : 1);
  if (bulkColumns.length && !items.length) { closeMergeMenu(); return; }
  if (!bulkColumns.length && q) { closeMergeMenu(); return; }   // only nag right after the "/"
  mm = { ...state, items, focused: 0 };
  renderMergeMenu(anchorRect);
}

// --- in the message editor ---
editor.addEventListener('input', () => {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) { closeMergeMenu(); return; }
  const node = sel.anchorNode, offset = sel.anchorOffset;
  if (!node || node.nodeType !== Node.TEXT_NODE || !editor.contains(node) || node.parentElement.closest('a, .merge-tag')) {
    closeMergeMenu(); return;
  }
  const m = SLASH_RE.exec(node.data.slice(0, offset));
  if (!m) { closeMergeMenu(); mmDismissed = null; return; }
  const start = offset - m[2].length - 1;
  if (mmDismissed && mmDismissed.node === node && mmDismissed.start === start) return;
  const r = document.createRange();
  r.setStart(node, start); r.setEnd(node, offset);
  openMergeMenu({ target: 'editor', query: m[2], node, start, end: offset }, r.getBoundingClientRect());
});

// --- in the subject line and the From name (plain text boxes) ---
const fromNameInput = document.getElementById('fromNameInput');
const slashInputs = [subjectInput, fromNameInput];
slashInputs.forEach(input => input.addEventListener('input', () => {
  const pos = input.selectionStart;
  const m = SLASH_RE.exec(input.value.slice(0, pos));
  if (!m) { closeMergeMenu(); mmDismissed = null; return; }
  const start = pos - m[2].length - 1;
  if (mmDismissed && mmDismissed.node === input && mmDismissed.start === start) return;
  openMergeMenu({ target: 'input', query: m[2], node: input, start, end: pos }, input.getBoundingClientRect());
}));

function insertMergeField(col) {
  if (!mm) return;
  const { target, node, start, end } = mm;
  closeMergeMenu();
  if (target === 'input') {
    const token = `{{${col}}}`;
    node.value = node.value.slice(0, start) + token + node.value.slice(end);
    const caret = start + token.length;
    node.focus();
    node.setSelectionRange(caret, caret);
    return;
  }
  const r = document.createRange();
  r.setStart(node, start); r.setEnd(node, Math.min(end, node.length));
  r.deleteContents();
  const tag = document.createElement('span');
  tag.className = 'merge-tag';
  tag.contentEditable = 'false';
  tag.dataset.field = col;
  tag.textContent = col;
  // invisible caret spot after the tag (no real space: "/Name," must give "Ravi,"); removed on Send
  const space = document.createTextNode('​');
  r.insertNode(space);
  r.insertNode(tag);
  const sel = window.getSelection();
  const after = document.createRange();
  after.setStart(space, 1); after.collapse(true);
  sel.removeAllRanges(); sel.addRange(after);
  editor.focus();
}

function mergeMenuKeys(e) {
  if (!mm) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!mm.items.length) return;
    e.preventDefault();
    mm.focused = (mm.focused + (e.key === 'ArrowDown' ? 1 : -1) + mm.items.length) % mm.items.length;
    mergeMenu.querySelectorAll('li[data-i]').forEach((li, i) => li.classList.toggle('focused', i === mm.focused));
    mergeMenu.querySelector('li.focused')?.scrollIntoView({ block: 'nearest' });
  } else if ((e.key === 'Enter' || e.key === 'Tab') && mm.items.length) {
    e.preventDefault();
    insertMergeField(mm.items[mm.focused]);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    mmDismissed = { node: mm.node, start: mm.start };
    closeMergeMenu();
  }
}
editor.addEventListener('keydown', mergeMenuKeys);
slashInputs.forEach(input => input.addEventListener('keydown', mergeMenuKeys));
mergeMenu.addEventListener('mousedown', (e) => e.preventDefault());   // keep the caret where it is
mergeMenu.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-i]');
  if (li && mm) insertMergeField(mm.items[Number(li.dataset.i)]);
});
document.addEventListener('mousedown', (e) => { if (!mergeMenu.contains(e.target)) closeMergeMenu(); });
editor.addEventListener('blur', () => setTimeout(() => { if (mm && mm.target === 'editor') closeMergeMenu(); }, 150));
slashInputs.forEach(input => input.addEventListener('blur', () =>
  setTimeout(() => { if (mm && mm.node === input) closeMergeMenu(); }, 150)));

// From name: picking a mail ID shows its name at once - the one saved for it, else a default made from
// the address ("support@x.com" -> "Support"). The box is read-only; the pencil turns editing on.
const FROM_NAME_KEY = (email) => 'maildesk.fromName.' + email;
const fromNameBox = document.getElementById('fromNameBox');
const fromNameEdit = document.getElementById('fromNameEdit');
let lastSavedFromName = '';
let fromNameBefore = '';
function defaultFromName(email) {
  const local = String(email || '').split('@')[0];
  return local.split(/[._\-+]+/).filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
function savedFromName(email) {
  try { return localStorage.getItem(FROM_NAME_KEY(email)) || ''; } catch (e) { return ''; }
}
function showFromName() {
  const email = fromSelect.value;
  const name = email ? (savedFromName(email) || defaultFromName(email)) : '';
  fromNameInput.value = name;
  lastSavedFromName = name;
  fromNameEdit.disabled = !email;
  fromNameInput.placeholder = email ? 'Type a name' : 'Select a mail ID';
}
function startFromNameEdit() {
  if (!fromSelect.value) return;
  fromNameBefore = fromNameInput.value;
  fromNameInput.disabled = false;
  fromNameBox.classList.add('editing');
  fromNameEdit.title = 'Save the name (Enter)';
  fromNameInput.focus();
  fromNameInput.select();
}
function finishFromNameEdit(keep) {
  if (fromNameInput.disabled) return;
  if (!keep) fromNameInput.value = fromNameBefore;
  let name = fromNameInput.value.replace(/\s+/g, ' ').trim();
  if (!name) name = defaultFromName(fromSelect.value);   // empty -> back to the default name
  fromNameInput.value = name;
  fromNameInput.disabled = true;
  fromNameBox.classList.remove('editing');
  fromNameEdit.title = 'Change the name';
  if (keep && name !== fromNameBefore) {
    rememberFromName(fromSelect.value, name);
    showToast(`Sender name set to "${name}"`, 'success');
  }
}
fromNameEdit.addEventListener('mousedown', (e) => e.preventDefault());   // keep focus in the box while editing
fromNameEdit.addEventListener('click', () =>
  (fromNameInput.disabled ? startFromNameEdit() : finishFromNameEdit(true)));
fromNameInput.addEventListener('keydown', (e) => {
  if (fromNameInput.disabled || e.defaultPrevented || (mm && mm.node === fromNameInput && !mergeMenu.hidden)) return;   // merge menu uses Enter
  if (e.key === 'Enter') { e.preventDefault(); finishFromNameEdit(true); }
  else if (e.key === 'Escape') { e.preventDefault(); finishFromNameEdit(false); }
});
fromNameInput.addEventListener('blur', () => setTimeout(() => {
  if (document.activeElement !== fromNameInput && !(mm && mm.node === fromNameInput)) finishFromNameEdit(true);
}, 160));
fromSelect.addEventListener('change', () => { finishFromNameEdit(false); showFromName(); });
function rememberFromName(email, name) {
  try {
    if (name && name !== defaultFromName(email)) localStorage.setItem(FROM_NAME_KEY(email), name);
    else localStorage.removeItem(FROM_NAME_KEY(email));
  } catch (e) { /* storage off */ }
  lastSavedFromName = name;
}
window.addEventListener('resize', closeMergeMenu);
document.addEventListener('scroll', (e) => { if (e.target !== mergeMenu) closeMergeMenu(); }, true);

// Message HTML for sending: every tag becomes {{Column}}.
function editorHtmlForSend() {
  const clone = editor.cloneNode(true);
  clone.querySelectorAll('.merge-tag').forEach(t => t.replaceWith(`{{${t.dataset.field}}}`));
  return clone.innerHTML.replace(/​/g, '').trim();
}
const usedMergeFields = (text) => [...text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1]);

/* ---------------- Send ---------------- */
const sendBtn = document.getElementById('sendBtn');

sendBtn.addEventListener('click', async () => {
  const from = fromSelect.value;
  const subject = document.getElementById('subjectInput').value.trim();
  linkifyAll(editor);
  const body = editorHtmlForSend();
  const cc = document.getElementById('ccInput').value.trim();
  const bcc = document.getElementById('bccInput').value.trim();

  if (!from) { showToast('Choose a From address.', 'error'); return; }
  if (!toEmails.length && !bulkRecords.length) { showToast('Add at least one recipient, or use Bulk Upload.', 'error'); return; }
  if (bulkRecords.length && !selectedBulkRecords().length) { showToast('Select at least one recipient in the bulk list.', 'error'); return; }
  if (!subject) { showToast('Subject is mandatory.', 'error'); return; }
  if (!body) { showToast('Write a message body.', 'error'); return; }
  const fromName = fromNameInput.value.replace(/\s+/g, ' ').trim();
  const fieldsUsed = usedMergeFields(subject + ' ' + body + ' ' + fromName);
  if (fieldsUsed.length && !bulkRecords.length) {
    showToast('Fields like /Name need a Bulk Upload list. Upload the Excel file first.', 'error'); return;
  }
  const known = new Set([...bulkColumns, 'Name', 'Email'].map(c => c.toLowerCase()));
  const unknown = fieldsUsed.filter(f => !known.has(f.toLowerCase()));
  if (unknown.length) {
    showToast(`"${unknown[0]}" is not a column in the uploaded file.`, 'error'); return;
  }

  let bulkToSend = selectedBulkRecords().map(({ selected, dup, ...r }) => r);
  let filesToUpload = attachedFiles;
  const dynamic = isDynamic();
  if (dynamic) {
    if (!attachPattern) {
      showToast('Type the file name for Bulk File, for example {Name}.pdf', 'error');
      openFolderModal(); focusNameBox(); return;
    }
    const plan = bulkToSend.map(r => ({ r, m: filesForRecord(r) }));
    const ok = plan.filter(p => p.m.idx.length && !p.m.missing.length);
    const bad = plan.filter(p => !(p.m.idx.length && !p.m.missing.length));
    if (!ok.length) {
      showToast('No one in the list has a matching file in the Bulk File folder. Open View List to see why.', 'error'); return;
    }
    if (bad.length) {
      const lines = bad.slice(0, 5).map(p => `• ${p.r.name || p.r.email}: ` +
        (p.m.missing.length ? p.m.missing.join(', ') : 'no file name in the Excel'));
      const more = bad.length > 5 ? `\n…and ${bad.length - 5} more (see View List).` : '';
      if (!confirm(`${bad.length} ${bad.length === 1 ? 'person has' : 'people have'} no matching file and will NOT get this email:\n\n` +
        lines.join('\n') + more + `\n\nSend only to the ${ok.length} ${ok.length === 1 ? 'person' : 'people'} whose files match?`)) return;
    }
    // Everyone gets the "Attach files" files + their own folder file(s).
    // Upload only the files someone gets (a big folder may hold many others).
    const common = looseFiles.map((_, i) => i);
    const used = [...new Set([...common, ...ok.flatMap(p => p.m.idx)])].sort((a, b) => a - b);
    const newIndex = new Map(used.map((oldI, newI) => [oldI, newI]));
    filesToUpload = used.map(i => attachedFiles[i]);
    bulkToSend = ok.map(p => ({ ...p.r, attach: [...common, ...p.m.idx].map(i => newIndex.get(i)) }));
  }
  const MAX_UPLOAD = 25 * 1024 * 1024;   // same limit as the server (config.MAX_CONTENT_LENGTH)
  const uploadSize = filesToUpload.reduce((s, f) => s + f.size, 0) + body.length;  // pictures live in the body
  if (uploadSize > MAX_UPLOAD - 512 * 1024) {
    showToast(`Attachments and pictures are ${(uploadSize / 1048576).toFixed(1)} MB. The limit is 25 MB per send.`, 'error'); return;
  }

  const fd = new FormData();
  fd.append('from_email', from);
  fd.append('from_name', fromName);
  fd.append('subject', subject);
  fd.append('body', body);
  fd.append('cc', cc);
  fd.append('bcc', bcc);
  fd.append('to_list', JSON.stringify(toEmails));
  fd.append('bulk_list', JSON.stringify(bulkToSend));
  fd.append('attach_mode', dynamic ? 'dynamic' : 'static');
  // f.name: files from a folder would otherwise be sent as "Folder/sub/1.pdf"
  filesToUpload.forEach(f => fd.append('attachments', f, f.name));

  sendBtn.disabled = true;
  sendBtn.textContent = 'Sending…';
  const people = bulkToSend.length || toEmails.length;
  showSendOverlay(`Sending to ${people} ${people === 1 ? 'person' : 'people'}.`);

  try {
    const res = await fetch('/api/send-email', { method: 'POST', body: fd });
    if (res.status === 413) { showToast('Attachments are too big. The limit is 25 MB per send.', 'error'); return; }
    const json = await res.json();
    if (json.ok || json.sent) rememberFromName(from, fromName);
    if (json.ok) {
      showToast(`Sent successfully (${json.sent} email${json.sent === 1 ? '' : 's'}).`, 'success');
      resetComposer();
    } else {
      showToast(json.error || `Sent ${json.sent}, failed ${json.failed}.`, 'error');
    }
  } catch (e) {
    showToast('Network error while sending.', 'error');
  } finally {
    hideSendOverlay();
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send';
  }
});

/* ---------------- Processing screen while sending ---------------- */
const sendOverlay = document.getElementById('sendOverlay');
let sendTimer = null;
const warnLeave = (e) => { e.preventDefault(); e.returnValue = ''; };

function showSendOverlay(text) {
  document.getElementById('sendOverlayText').textContent = text;
  const timeEl = document.getElementById('sendOverlayTime');
  const start = Date.now();
  const tick = () => {
    const s = Math.floor((Date.now() - start) / 1000);
    timeEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  tick();
  clearInterval(sendTimer);
  sendTimer = setInterval(tick, 1000);
  sendOverlay.hidden = false;
  document.activeElement?.blur();                  // no typing into the form behind it
  window.addEventListener('beforeunload', warnLeave);
}

function hideSendOverlay() {
  clearInterval(sendTimer);
  sendOverlay.hidden = true;
  window.removeEventListener('beforeunload', warnLeave);
}

function resetComposer() {
  toEmails = []; renderChips();
  bulkAll = []; bulkRecords = []; bulkColumns = []; applyDupSetting(); viewBulkBtn.style.display = 'none'; bulkUploadBtn.textContent = 'Bulk Upload';
  attachPattern = ''; renderFileColBtn();
  looseFiles = []; folderFiles = []; folderOn = []; folderName = ''; syncAttached();
  document.getElementById('subjectInput').value = '';
  document.getElementById('ccInput').value = '';
  document.getElementById('bccInput').value = '';
  editor.innerHTML = '';
}

renderFolderButtons();   // start state: Bulk File disabled until an Excel is uploaded
