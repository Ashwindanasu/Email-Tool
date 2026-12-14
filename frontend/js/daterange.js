/* Date range picker for the History page.
 * One calendar (two months side by side): click the From date, then the To date.
 * Days in between are highlighted; hovering previews the range.
 * Calls onChange('YYYY-MM-DD' | '', 'YYYY-MM-DD' | '') when Applied / cleared / preset chosen.
 */
function initDateRangePicker({ onChange }) {
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const DAYS = ['Su','Mo','Tu','We','Th','Fr','Sa'];

  const root = document.getElementById('dateRange');
  const trigger = document.getElementById('drpTrigger');
  const label = document.getElementById('drpLabel');
  const clearBtn = document.getElementById('drpClear');
  const pop = document.getElementById('drpPop');
  const monthsEl = document.getElementById('drpMonths');
  const fromText = document.getElementById('drpFromText');
  const toText = document.getElementById('drpToText');
  const fromBox = document.getElementById('drpFromBox');
  const toBox = document.getElementById('drpToBox');
  const hint = document.getElementById('drpHint');

  // --- date helpers (local dates, no timezone surprises) ---
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const same = (a, b) => a && b && a.getTime() === b.getTime();
  const iso = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
  const nice = d => d ? `${d.getDate()} ${SHORT[d.getMonth()]} ${d.getFullYear()}` : '';
  const today = () => startOfDay(new Date());

  // applied = what the table is filtered by; draft = what's being picked in the popup
  let applied = { from: null, to: null };
  let draft = { from: null, to: null };
  let hover = null;
  // first month shown on the left (the right one is the next month)
  let view = new Date(today().getFullYear(), today().getMonth() - 1, 1);

  function updateTrigger() {
    const { from, to } = applied;
    if (!from) {
      label.textContent = 'All dates';
      trigger.classList.remove('has-value');
      clearBtn.hidden = true;
    } else {
      label.textContent = same(from, to) ? nice(from) : `${nice(from)}  –  ${nice(to)}`;
      trigger.classList.add('has-value');
      clearBtn.hidden = false;
    }
  }

  function updateFields() {
    fromText.textContent = draft.from ? nice(draft.from) : 'Select date';
    toText.textContent = draft.to ? nice(draft.to) : 'Select date';
    const pickingTo = draft.from && !draft.to;
    fromBox.classList.toggle('active', !pickingTo);
    toBox.classList.toggle('active', !!pickingTo);
    hint.textContent = pickingTo ? 'Now click the end (To) date.' : 'Click the start (From) date, then the end (To) date.';
  }

  function renderMonth(year, month) {
    const first = new Date(year, month, 1);
    const daysIn = new Date(year, month + 1, 0).getDate();
    const t = today();

    // range to highlight: picked range, or from → hovered day while choosing "To"
    let lo = draft.from, hi = draft.to;
    if (draft.from && !draft.to && hover) {
      lo = hover < draft.from ? hover : draft.from;
      hi = hover < draft.from ? draft.from : hover;
    }

    let cells = '';
    for (let i = 0; i < first.getDay(); i++) cells += '<span class="drp-day empty"></span>';
    for (let d = 1; d <= daysIn; d++) {
      const date = new Date(year, month, d);
      const cls = ['drp-day'];
      if (same(date, t)) cls.push('today');
      if (date > t) cls.push('future');
      if (lo && hi && date > lo && date < hi) cls.push('in-range');
      if (same(date, lo)) cls.push('range-start');
      if (same(date, hi)) cls.push('range-end');
      if (lo && !hi && same(date, lo)) cls.push('range-start', 'range-end');
      cells += `<button type="button" class="${cls.join(' ')}" data-date="${iso(date)}"${date > t ? ' disabled' : ''}>${d}</button>`;
    }
    return `
      <div class="drp-month">
        <div class="drp-month-title">${MONTHS[month]} ${year}</div>
        <div class="drp-grid">
          ${DAYS.map(x => `<span class="drp-dow">${x}</span>`).join('')}
          ${cells}
        </div>
      </div>`;
  }

  function render() {
    const y = view.getFullYear(), m = view.getMonth();
    const next = new Date(y, m + 1, 1);
    const atLatest = next.getFullYear() === today().getFullYear() && next.getMonth() === today().getMonth();
    monthsEl.innerHTML = `
      <button type="button" class="drp-nav prev" data-nav="-1" aria-label="Previous month">‹</button>
      <button type="button" class="drp-nav next" data-nav="1" aria-label="Next month" ${atLatest ? 'disabled' : ''}>›</button>
      ${renderMonth(y, m)}
      ${renderMonth(next.getFullYear(), next.getMonth())}`;
    updateFields();
  }

  function open() {
    draft = { ...applied };
    hover = null;
    // show the selected month (or this month) on the right-hand side
    const anchor = applied.to || today();
    view = new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1);
    pop.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    render();
  }
  function close() {
    pop.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }
  function apply(from, to) {
    applied = { from, to: to || from };
    if (!from) applied = { from: null, to: null };
    updateTrigger();
    close();
    onChange(iso(applied.from), iso(applied.to));
  }

  // --- events ---
  trigger.addEventListener('click', (e) => {
    if (e.target === clearBtn) return;
    pop.hidden ? open() : close();
  });
  clearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    apply(null, null);
  });

  monthsEl.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      view = new Date(view.getFullYear(), view.getMonth() + Number(nav.dataset.nav), 1);
      render();
      return;
    }
    const btn = e.target.closest('.drp-day[data-date]');
    if (!btn || btn.disabled) return;
    const [y, m, d] = btn.dataset.date.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (!draft.from || draft.to) {
      draft = { from: date, to: null };            // 1st click → From
    } else if (date < draft.from) {
      draft = { from: date, to: draft.from };      // clicked earlier day → swap
    } else {
      draft = { from: draft.from, to: date };      // 2nd click → To
    }
    render();
  });
  monthsEl.addEventListener('mouseover', (e) => {
    if (!draft.from || draft.to) return;
    const btn = e.target.closest('.drp-day[data-date]');
    if (!btn || btn.disabled) return;
    const [y, m, d] = btn.dataset.date.split('-').map(Number);
    const h = new Date(y, m - 1, d);
    if (!same(h, hover)) { hover = h; render(); }
  });

  document.getElementById('drpPresets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    const t = today();
    const presets = {
      today: [t, t],
      yesterday: [addDays(t, -1), addDays(t, -1)],
      last7: [addDays(t, -6), t],
      last30: [addDays(t, -29), t],
      thisMonth: [new Date(t.getFullYear(), t.getMonth(), 1), t],
      lastMonth: [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)],
      all: [null, null],
    };
    const [from, to] = presets[b.dataset.preset];
    apply(from, to);
  });

  document.getElementById('drpApply').addEventListener('click', () => {
    if (!draft.from) { apply(null, null); return; }
    apply(draft.from, draft.to || draft.from);     // only From picked → that single day
  });
  document.getElementById('drpCancel').addEventListener('click', close);

  document.addEventListener('mousedown', (e) => {
    if (!pop.hidden && !root.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) { e.stopPropagation(); close(); }
  }, true);

  updateTrigger();
}
