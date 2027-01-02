const toast = document.getElementById('toast');
function showToast(message, type) {
  toast.textContent = message;
  toast.className = 'toast show ' + (type || '');
  setTimeout(() => { toast.className = 'toast'; }, 4000);
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Server sends "2026-12-11 15:44:02" (already in Indian time, IST) — parse without timezone shifting.
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function parts(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(s || '');
  if (!m) return null;
  let h = +m[4]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return { date: `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`, time: `${h}:${m[5]} ${ap}` };
}
const fmtDate = s => { const p = parts(s); return p ? `${p.date}, ${p.time}` : (s || ''); };
const fmtDay = s => { const p = parts(s); return p ? p.date : (s || ''); };
const fmtTime = s => { const p = parts(s); return p ? p.time : (s || ''); };

/* File names (saved per person as "a.pdf, b.png") shown like the Bulk File list */
const fileList = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
function fileKind(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return ['pdf', 'PDF'];
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return ['img', 'IMG'];
  if (['doc', 'docx', 'odt', 'rtf', 'txt'].includes(ext)) return ['doc', ext === 'txt' ? 'TXT' : 'DOC'];
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return ['xls', ext === 'csv' ? 'CSV' : 'XLS'];
  if (['ppt', 'pptx'].includes(ext)) return ['ppt', 'PPT'];
  if (['zip', 'rar', '7z'].includes(ext)) return ['zip', 'ZIP'];
  return ['other', (ext || 'FILE').slice(0, 4).toUpperCase()];
}
const fileChip = name => {
  const [k, label] = fileKind(name);
  return `<span class="hx-file" title="${esc(name)}"><i class="hx-ext ${k}">${label}</i><span>${esc(name)}</span></span>`;
};
// max: show this many, then "+N more"
function fileChips(s, max = Infinity) {
  const names = fileList(s);
  const shown = names.slice(0, max).map(fileChip).join('');
  return names.length > max ? shown + `<span class="hx-file-more" title="${esc(names.join(', '))}">+${names.length - max} more</span>` : shown;
}
const nf = n => Number(n || 0).toLocaleString('en-IN');
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

// Coloured initials avatar
const AVATAR_COLORS = ['#3449C7', '#1E8E6B', '#C2571A', '#8A3FC7', '#0E7C9B', '#B4365A', '#5A6B12', '#2F6FDB'];
function avatar(text, small) {
  const s = String(text || '?');
  const local = s.split('@')[0].replace(/[^A-Za-z0-9 ._-]/g, '');
  const bits = local.split(/[ ._-]+/).filter(Boolean);
  const initials = ((bits[0] || '?')[0] + (bits[1] ? bits[1][0] : '')).toUpperCase();
  let h = 0; for (const ch of s.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `<span class="hx-avatar${small ? ' sm' : ''}" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}">${esc(initials)}</span>`;
}

/* ---------------- List of sends ---------------- */
const historyBody = document.getElementById('historyBody');
const searchInput = document.getElementById('searchInput');
const statusFilter = document.getElementById('statusFilter');
const dateFrom = document.getElementById('dateFrom');
const dateTo = document.getElementById('dateTo');
const pagerInfo = document.getElementById('pagerInfo');
const pagerPages = document.getElementById('pagerPages');

const PAGE_SIZE = 25;
let page = 1;
let loadSeq = 0;

function skeletonRows(n) {
  return Array.from({ length: n }, () => `
    <tr class="hx-skel">
      <td><div class="hx-cell-main"><span class="sk sk-circle"></span><div><span class="sk" style="width:220px"></span><span class="sk sk-sm" style="width:140px"></span></div></div></td>
      <td><span class="sk" style="width:90px"></span><span class="sk sk-sm" style="width:60px"></span></td>
      <td><span class="sk" style="width:54px"></span></td>
      <td><span class="sk" style="width:150px"></span></td>
      <td><span class="sk" style="width:76px"></span></td>
      <td></td>
    </tr>`).join('');
}

function emptyRow(title, sub, isError) {
  return `<tr><td colspan="6">
    <div class="hx-empty${isError ? ' error' : ''}">
      <div class="hx-empty-icon">${isError
        ? '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>'
        : '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>'}</div>
      <b>${esc(title)}</b><span>${esc(sub)}</span>
    </div></td></tr>`;
}

function renderPager(totalSends) {
  const pages = Math.max(1, Math.ceil(totalSends / PAGE_SIZE));
  if (page > pages) page = pages;
  const start = totalSends ? (page - 1) * PAGE_SIZE + 1 : 0;
  const end = Math.min(page * PAGE_SIZE, totalSends);
  pagerInfo.innerHTML = `Showing <b>${nf(start)}–${nf(end)}</b> of <b>${nf(totalSends)}</b> send${totalSends === 1 ? '' : 's'}`;

  // compact page list: 1 … 4 5 6 … 12
  const list = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) list.push(p);
    else if (list[list.length - 1] !== '…') list.push('…');
  }
  pagerPages.innerHTML =
    `<button type="button" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">‹</button>` +
    list.map(p => p === '…'
      ? '<span class="hx-gap">…</span>'
      : `<button type="button" data-page="${p}" class="${p === page ? 'active' : ''}">${p}</button>`).join('') +
    `<button type="button" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">›</button>`;
}

async function loadHistory() {
  const seq = ++loadSeq;
  historyBody.innerHTML = skeletonRows(6);
  const qs = new URLSearchParams({
    search: searchInput.value.trim(),
    status: statusFilter.value,
    date_from: dateFrom.value,
    date_to: dateTo.value,
    page, page_size: PAGE_SIZE,
  });
  try {
    const res = await fetch('/api/history?' + qs);
    const json = await res.json();
    if (seq !== loadSeq) return;                 // a newer request is on its way
    if (!json.ok) throw new Error(json.error || 'Could not load history.');

    const t = json.totals || {};
    const rate = pct(t.sent, t.total);
    document.getElementById('statSends').textContent = nf(t.sends);
    document.getElementById('statTotal').textContent = nf(t.total);
    document.getElementById('statSent').textContent = nf(t.sent);
    document.getElementById('statFailed').textContent = nf(t.failed);
    document.getElementById('statRate').textContent = t.total ? `${rate}% success` : '–';
    document.getElementById('statRateBar').style.width = rate + '%';
    document.getElementById('statFailedSub').textContent = t.total ? `${pct(t.failed, t.total)}% not delivered` : 'Not delivered';

    if (!json.data.length) {
      const filtered = searchInput.value.trim() || statusFilter.value || dateFrom.value;
      historyBody.innerHTML = filtered
        ? emptyRow('No sends match your filters', 'Try a different search, status or date range.')
        : emptyRow('No emails sent yet', 'Emails you send from Compose Email will show up here.');
    } else {
      historyBody.innerHTML = json.data.map(r => {
        const okPct = pct(r.sent, r.total);
        return `
        <tr class="hx-row" data-batch="${esc(r.batch_id)}" tabindex="0">
          <td>
            <div class="hx-cell-main">
              ${avatar(r.from_email)}
              <div class="hx-cell-text">
                <b title="${esc(r.subject)}">${esc(r.subject || '(no subject)')}</b>
                <span>${esc(r.from_email)}</span>
                ${!r.attachments ? '' : (r.att_kinds > 1 || r.att_rows < r.total)
                  ? `<span class="hx-files"><span class="hx-file perperson"><i class="hx-ext each">EACH</i><span>${r.att_kinds > 1
                      ? `Own file for each person (${nf(r.att_rows)} of ${nf(r.total)})`
                      : `${esc(fileList(r.attachments).join(', '))} · ${nf(r.att_rows)} of ${nf(r.total)} people`}</span></span></span>`
                  : `<span class="hx-files">${fileChips(r.attachments, 2)}</span>`}
              </div>
            </div>
          </td>
          <td class="hx-nowrap"><b class="hx-date">${esc(fmtDay(r.started_at))}</b><span class="hx-time">${esc(fmtTime(r.started_at))}</span></td>
          <td><span class="hx-pill ${r.source === 'bulk' ? 'bulk' : 'manual'}">${r.source === 'bulk' ? 'Bulk' : 'Manual'}</span></td>
          <td>
            <div class="hx-delivery">
              <div class="hx-bar" title="${nf(r.sent)} success, ${nf(r.failed)} failed">
                <span class="ok" style="width:${okPct}%"></span><span class="bad" style="width:${100 - okPct}%"></span>
              </div>
              <span class="hx-delivery-num"><b>${nf(r.sent)}</b> / ${nf(r.total)}</span>
            </div>
          </td>
          <td>${r.failed
            ? `<span class="hx-status bad"><i></i>${nf(r.failed)} failed</span>`
            : `<span class="hx-status ok"><i></i>All success</span>`}</td>
          <td class="hx-go"><span aria-hidden="true">›</span></td>
        </tr>`;
      }).join('');
    }
    renderPager(t.sends || 0);
    const now = new Date();
    document.getElementById('updatedAt').textContent =
      'Updated ' + now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  } catch (e) {
    if (seq !== loadSeq) return;
    historyBody.innerHTML = emptyRow('Could not load history', e.message || 'Network error.', true);
  }
}

let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { page = 1; loadHistory(); }, 300);
});
statusFilter.addEventListener('change', () => { page = 1; loadHistory(); });
pagerPages.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-page]');
  if (!b || b.disabled) return;
  page = Number(b.dataset.page);
  loadHistory();
  document.querySelector('.hx-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
document.getElementById('refreshBtn').addEventListener('click', loadHistory);

historyBody.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-batch]');
  if (tr) openDetail(tr.dataset.batch);
});
historyBody.addEventListener('keydown', (e) => {
  const tr = e.target.closest('tr[data-batch]');
  if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDetail(tr.dataset.batch); }
});

// Single calendar range picker (js/daterange.js) fills the hidden From / To inputs.
initDateRangePicker({
  onChange(from, to) {
    dateFrom.value = from || '';
    dateTo.value = to || '';
    page = 1;
    loadHistory();
  },
});

/* ---------------- Styled status dropdown ---------------- */
(function initStatusDropdown() {
  const root = document.getElementById('statusDD');
  const btn = document.getElementById('statusDDBtn');
  const menu = document.getElementById('statusDDMenu');
  const label = document.getElementById('statusDDLabel');
  const dot = document.getElementById('statusDDDot');
  const items = [...menu.querySelectorAll('li[role=option]')];
  let focusIdx = 0;

  function sync() {
    items.forEach((li, i) => {
      const sel = li.dataset.value === statusFilter.value;
      li.setAttribute('aria-selected', sel);
      if (sel) {
        label.textContent = li.querySelector('b').textContent;
        dot.className = 'dd-dot ' + li.dataset.dot;
        focusIdx = i;
      }
    });
    btn.classList.toggle('has-value', statusFilter.value !== '');
  }
  function setFocus(i) {
    focusIdx = (i + items.length) % items.length;
    items.forEach((li, j) => li.classList.toggle('focused', j === focusIdx));
  }
  function open() {
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    setFocus(focusIdx);
    menu.focus();
  }
  function close(returnFocus) {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (returnFocus) btn.focus();
  }
  function choose(i) {
    const v = items[i].dataset.value;
    close(true);
    if (statusFilter.value !== v) {
      statusFilter.value = v;
      sync();
      statusFilter.dispatchEvent(new Event('change'));
    }
  }

  btn.addEventListener('click', () => (menu.hidden ? open() : close()));
  btn.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); }
  });
  menu.addEventListener('click', (e) => {
    const li = e.target.closest('li[role=option]');
    if (li) choose(items.indexOf(li));
  });
  menu.addEventListener('mousemove', (e) => {
    const li = e.target.closest('li[role=option]');
    if (li) setFocus(items.indexOf(li));
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocus(focusIdx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFocus(focusIdx - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(focusIdx); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close();
  });
  document.addEventListener('mousedown', (e) => {
    if (!menu.hidden && !root.contains(e.target)) close();
  });
  sync();
})();

/* ---------------- Detail panel: who got it, who didn't ---------------- */
const detailModal = document.getElementById('detailModal');
const detailBody = document.getElementById('detailBody');
const detailSearch = document.getElementById('detailSearch');
const detailSeg = document.getElementById('detailSeg');
let detail = null;          // { batchId, meta, recipients }
let detailStatus = '';

function openOverlay(el) {
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('hx-noscroll');
}
function closeOverlay(el) {
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  if (!document.querySelector('.hx-overlay.open')) document.body.classList.remove('hx-noscroll');
}

function setSummary(total, sent, failed) {
  const rate = pct(sent, total);
  document.getElementById('sumTotal').textContent = nf(total);
  document.getElementById('sumSent').textContent = nf(sent);
  document.getElementById('sumFailed').textContent = nf(failed);
  document.getElementById('sumRate').textContent = rate + '%';
  document.getElementById('sumRateBar').style.width = rate + '%';
  document.getElementById('segAll').textContent = nf(total);
  document.getElementById('segSent').textContent = nf(sent);
  document.getElementById('segFailed').textContent = nf(failed);
}

async function openDetail(batchId) {
  detail = null;
  detailStatus = '';
  detailSearch.value = '';
  detailSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.status === ''));
  document.getElementById('detailSubject').textContent = 'Loading…';
  document.getElementById('detailKicker').textContent = 'Send details';
  document.getElementById('detailMeta').innerHTML = '';
  setSummary(0, 0, 0);
  detailBody.innerHTML = Array.from({ length: 8 }, () =>
    `<tr class="hx-skel"><td><span class="sk" style="width:18px"></span></td><td><div class="hx-cell-main"><span class="sk sk-circle sm"></span><div><span class="sk" style="width:180px"></span><span class="sk sk-sm" style="width:120px"></span></div></div></td><td><span class="sk" style="width:70px"></span></td><td></td><td><span class="sk" style="width:60px"></span></td></tr>`
  ).join('');
  openOverlay(detailModal);

  try {
    const res = await fetch('/api/history/' + encodeURIComponent(batchId));
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Could not load this send.');
    detail = { batchId, meta: json.meta, recipients: json.recipients };
  } catch (e) {
    document.getElementById('detailSubject').textContent = 'Could not load this send';
    detailBody.innerHTML = `<tr><td colspan="6"><div class="hx-empty error"><b>Something went wrong</b><span>${esc(e.message)}</span></div></td></tr>`;
    return;
  }

  const m = detail.meta, rs = detail.recipients;
  const sent = rs.filter(r => r.status === 'Success').length;
  const failed = rs.length - sent;
  document.getElementById('detailSubject').textContent = m.subject || '(no subject)';
  document.getElementById('detailKicker').textContent = m.source === 'bulk' ? 'Bulk send · one email per person' : 'Manual send';
  setSummary(rs.length, sent, failed);

  const chips = [
    `<span class="hx-meta-from">${avatar(m.from_email, true)}${esc(m.from_email)}</span>`,
    rs.length ? `<span>🗓 ${esc(fmtDate(rs[0].sent_at))}</span>` : '',
    m.cc_email ? `<span><b>Cc</b> ${esc(m.cc_email)}</span>` : '',
    m.bcc_email ? `<span><b>Bcc</b> ${esc(m.bcc_email)}</span>` : '',
    (() => {
      const kinds = new Set(rs.map(r => r.attachments || ''));
      const any = rs.some(r => r.attachments);
      if (!any) return '';
      if (kinds.size > 1) return `<span>📎 Own file for each person</span>`;
      return `<span class="hx-meta-files">📎 ${fileChips(rs[0].attachments)}</span>`;
    })(),
  ].filter(Boolean);
  document.getElementById('detailMeta').innerHTML = chips.join('');

  renderDetail();
}

function renderDetail() {
  if (!detail) return;
  const q = detailSearch.value.trim().toLowerCase();
  const rows = detail.recipients.filter(r =>
    (!detailStatus || r.status.toLowerCase() === detailStatus) &&
    (!q || (r.to_email || '').toLowerCase().includes(q) || (r.recipient_name || '').toLowerCase().includes(q)
          || (r.attachments || '').toLowerCase().includes(q))
  );
  if (!rows.length) {
    detailBody.innerHTML = `<tr><td colspan="6"><div class="hx-empty"><b>No recipients match</b><span>Try another tab or search.</span></div></td></tr>`;
    return;
  }
  const withFiles = detail.recipients.some(r => r.attachments);
  document.getElementById('detailFileHead').hidden = !withFiles;
  detailBody.innerHTML = rows.map((r, i) => {
    const ok = r.status === 'Success';
    return `
    <tr class="${ok ? '' : 'is-failed'}">
      <td class="hx-idx">${i + 1}</td>
      <td>
        <div class="hx-cell-main">
          ${avatar(r.recipient_name || r.to_email, true)}
          <div class="hx-cell-text">
            <b>${esc(r.recipient_name || r.to_email)}</b>
            ${r.recipient_name ? `<span>${esc(r.to_email)}</span>` : ''}
          </div>
        </div>
      </td>
      ${withFiles ? `<td class="hx-file-col">${r.attachments ? fileChips(r.attachments) : '<span class="hx-nofile">No file</span>'}</td>` : ''}
      <td>${ok
        ? '<span class="hx-status ok"><i></i>Success</span>'
        : '<span class="hx-status bad"><i></i>Failed</span>'}</td>
      <td class="hx-err">${esc(r.error_message || '')}</td>
      <td class="hx-nowrap hx-sent-time">${esc(fmtTime(r.sent_at))}</td>
    </tr>`;
  }).join('');
}

detailSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  detailStatus = b.dataset.status;
  detailSeg.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
  renderDetail();
});
detailSearch.addEventListener('input', renderDetail);

document.getElementById('exportBtn').addEventListener('click', () => {
  if (!detail) return;
  const qs = detailStatus ? '?status=' + detailStatus : '';
  window.location.href = window.MD_API + '/api/history/' + encodeURIComponent(detail.batchId) + '/export' + qs;
});

/* message preview (sandboxed so the email's HTML can't run scripts) */
const messageModal = document.getElementById('messageModal');
document.getElementById('viewMessageBtn').addEventListener('click', () => {
  if (!detail) return;
  document.getElementById('messageFrame').srcdoc =
    '<base target="_blank"><style>body{font-family:Arial,sans-serif;font-size:14px;line-height:1.6;margin:20px;color:#171A2B;}</style>' +
    (detail.meta.content || '');
  openOverlay(messageModal);
});

document.getElementById('closeDetail').addEventListener('click', () => closeOverlay(detailModal));
document.getElementById('closeMessage').addEventListener('click', () => closeOverlay(messageModal));
[detailModal, messageModal].forEach(ov => ov.addEventListener('mousedown', (e) => {
  if (e.target === ov) closeOverlay(ov);          // click on the dark backdrop
}));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (messageModal.classList.contains('open')) closeOverlay(messageModal);
  else if (detailModal.classList.contains('open')) closeOverlay(detailModal);
});

loadHistory();
