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
      const mappingHref = document.querySelector('.tabs a')?.getAttribute('href') || '/';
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
let attachedFiles = [];

attachBtn.addEventListener('click', () => attachInput.click());
attachInput.addEventListener('change', () => {
  Array.from(attachInput.files).forEach(f => attachedFiles.push(f));
  attachInput.value = '';
  renderAttachChips();
});

function renderAttachChips() {
  attachChips.innerHTML = '';
  attachedFiles.forEach((f, idx) => {
    const chip = document.createElement('span');
    chip.className = 'attach-chip';
    chip.innerHTML = `📎 ${f.name} <button type="button" data-idx="${idx}">&times;</button>`;
    attachChips.appendChild(chip);
  });
}
attachChips.addEventListener('click', (e) => {
  if (e.target.tagName === 'BUTTON') {
    attachedFiles.splice(Number(e.target.dataset.idx), 1);
    renderAttachChips();
  }
});

/* ---------------- Bulk upload ---------------- */
const bulkUploadBtn = document.getElementById('bulkUploadBtn');
const bulkFileInput = document.getElementById('bulkFileInput');
const viewBulkBtn = document.getElementById('viewBulkBtn');
const bulkModal = document.getElementById('bulkModal');
const bulkTableBody = document.getElementById('bulkTableBody');
const bulkCountPill = document.getElementById('bulkCountPill');
let bulkRecords = [];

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
      bulkRecords = json.records;
      viewBulkBtn.style.display = 'inline-flex';
      viewBulkBtn.textContent = `View List (${bulkRecords.length})`;
      bulkUploadBtn.textContent = 'Replace File';
      showToast(`${bulkRecords.length} recipients loaded from file.`, 'success');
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

viewBulkBtn.addEventListener('click', () => {
  bulkTableBody.innerHTML = bulkRecords.map((r, i) =>
    `<tr><td class="row-check"><input type="checkbox" class="bulk-row-check" data-index="${i}" ${r.selected !== false ? 'checked' : ''}></td>` +
    `<td class="row-index">${i + 1}</td><td>${r.name || '—'}</td><td>${r.email}</td></tr>`
  ).join('');
  updateBulkCounts();
  bulkModal.classList.add('open');
});

bulkSelectAll.addEventListener('change', () => {
  const on = bulkSelectAll.checked;
  bulkRecords.forEach(r => { r.selected = on; });
  bulkTableBody.querySelectorAll('.bulk-row-check').forEach(cb => { cb.checked = on; });
  updateBulkCounts();
});

bulkTableBody.addEventListener('change', (e) => {
  if (!e.target.classList.contains('bulk-row-check')) return;
  bulkRecords[Number(e.target.dataset.index)].selected = e.target.checked;
  updateBulkCounts();
});
document.getElementById('closeBulkModal').addEventListener('click', () => {
  bulkModal.classList.remove('open');
});

/* ---------------- Send ---------------- */
const sendBtn = document.getElementById('sendBtn');

sendBtn.addEventListener('click', async () => {
  const from = fromSelect.value;
  const subject = document.getElementById('subjectInput').value.trim();
  linkifyAll(editor);
  const body = editor.innerHTML.trim();
  const cc = document.getElementById('ccInput').value.trim();
  const bcc = document.getElementById('bccInput').value.trim();

  if (!from) { showToast('Choose a From address.', 'error'); return; }
  if (!toEmails.length && !bulkRecords.length) { showToast('Add at least one recipient, or use Bulk Upload.', 'error'); return; }
  if (bulkRecords.length && !selectedBulkRecords().length) { showToast('Select at least one recipient in the bulk list.', 'error'); return; }
  if (!subject) { showToast('Subject is mandatory.', 'error'); return; }
  if (!body) { showToast('Write a message body.', 'error'); return; }

  const fd = new FormData();
  fd.append('from_email', from);
  fd.append('subject', subject);
  fd.append('body', body);
  fd.append('cc', cc);
  fd.append('bcc', bcc);
  fd.append('to_list', JSON.stringify(toEmails));
  fd.append('bulk_list', JSON.stringify(selectedBulkRecords().map(({ selected, ...r }) => r)));
  attachedFiles.forEach(f => fd.append('attachments', f));

  sendBtn.disabled = true;
  sendBtn.textContent = 'Sending…';

  try {
    const res = await fetch('/api/send-email', { method: 'POST', body: fd });
    const json = await res.json();
    if (json.ok) {
      showToast(`Sent successfully (${json.sent} email${json.sent === 1 ? '' : 's'}).`, 'success');
      resetComposer();
    } else {
      showToast(json.error || `Sent ${json.sent}, failed ${json.failed}.`, 'error');
    }
  } catch (e) {
    showToast('Network error while sending.', 'error');
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send';
  }
});

function resetComposer() {
  toEmails = []; renderChips();
  bulkRecords = []; viewBulkBtn.style.display = 'none'; bulkUploadBtn.textContent = 'Bulk Upload';
  attachedFiles = []; renderAttachChips();
  document.getElementById('subjectInput').value = '';
  document.getElementById('ccInput').value = '';
  document.getElementById('bccInput').value = '';
  editor.innerHTML = '';
}
