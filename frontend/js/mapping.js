const form = document.getElementById('mappingForm');
const submitBtn = document.getElementById('submitBtn');
const toast = document.getElementById('toast');
const savedRows = document.getElementById('savedRows');
const savedCount = document.getElementById('savedCount');
const SUBMIT_LABEL = 'Save account';

function showToast(message, type) {
  toast.textContent = message;
  toast.className = 'toast show ' + (type || '');
  setTimeout(() => { toast.className = 'toast'; }, 3000);
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Coloured initials avatar (same colours as the History page)
const AVATAR_COLORS = ['#3449C7', '#1E8E6B', '#C2571A', '#8A3FC7', '#0E7C9B', '#B4365A', '#5A6B12', '#2F6FDB'];
function avatar(text) {
  const s = String(text || '?');
  const bits = s.split('@')[0].split(/[ ._-]+/).filter(Boolean);
  const initials = ((bits[0] || '?')[0] + (bits[1] ? bits[1][0] : '')).toUpperCase();
  let h = 0; for (const ch of s.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `<span class="mx-avatar" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}">${esc(initials)}</span>`;
}

document.getElementById('toggleEye').addEventListener('click', (e) => {
  const pw = document.getElementById('password');
  pw.type = pw.type === 'password' ? 'text' : 'password';
  e.currentTarget.classList.toggle('on', pw.type === 'text');
});

let savedData = [];

async function loadSaved() {
  try {
    const res = await fetch('/api/mapping/list');
    const json = await res.json();
    savedData = (json.ok && json.data) || [];
    savedCount.textContent = savedData.length;
    if (!savedData.length) {
      savedRows.innerHTML = `
        <div class="mx-empty">
          <div class="mx-empty-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg></div>
          <b>No accounts yet</b><span>Add your first mail account using the form.</span>
        </div>`;
      return;
    }
    savedRows.innerHTML = savedData.map((r, i) => `
      <button type="button" class="mx-item" data-idx="${i}" title="Click to edit this account">
        ${avatar(r.email)}
        <span class="mx-item-text">
          <b>${esc(r.email)}</b>
          <span>${esc(r.username)}</span>
        </span>
        <span class="mx-host">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/></svg>
          ${esc(r.host_name)}
        </span>
      </button>`).join('');
  } catch (e) {
    savedRows.innerHTML = '<div class="mx-empty error"><b>Could not load accounts</b><span>Is the backend running?</span></div>';
  }
}

// Click a saved account → fill the form so it can be updated (password must be re-entered).
savedRows.addEventListener('click', (e) => {
  const item = e.target.closest('.mx-item');
  if (!item) return;
  const r = savedData[Number(item.dataset.idx)];
  document.getElementById('username').value = r.username || '';
  document.getElementById('email').value = r.email || '';
  document.getElementById('host_name').value = r.host_name || '';
  const pw = document.getElementById('password');
  pw.value = '';
  savedRows.querySelectorAll('.mx-item').forEach(x => x.classList.toggle('selected', x === item));
  pw.focus();
  showToast('Enter the password, then Save to update this account.', '');
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const payload = {
    username: document.getElementById('username').value.trim(),
    email: document.getElementById('email').value.trim(),
    password: document.getElementById('password').value,
    host_name: document.getElementById('host_name').value.trim(),
  };

  if (!payload.username || !payload.email || !payload.password || !payload.host_name) {
    showToast('Please fill in every field.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Saving…';

  try {
    const res = await fetch('/api/mapping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (json.ok) {
      showToast('Account saved.', 'success');
      form.reset();
      loadSaved();
    } else {
      showToast(json.error || 'Could not save the account.', 'error');
    }
  } catch (err) {
    showToast('Network error — is the backend running?', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = SUBMIT_LABEL;
  }
});

loadSaved();
