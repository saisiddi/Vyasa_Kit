// modes.js: what the side panel shows for each page the student is on. Pure: data in, HTML out. No DOM, no storage.
// Every mode follows one shape: a headline in plain words, one visual (bars, a calendar grid or tiles), then the details.
// Colour means one thing everywhere: red = below 75%, amber = exactly 75%, green = above (integer arithmetic, no rounding up).

const svTone = (taken, present) => (!(taken > 0) ? 'none' : present * 100 < MIN_PERCENT * taken ? 'low' : present * 100 === MIN_PERCENT * taken ? 'edge' : 'ok');
const SV_TONE_TEXT = { low: 'below 75%', edge: 'exactly 75%', ok: 'above 75%', none: 'no classes yet' };
const svPts1 = (n) => (n === 0 ? '0.0%' : `${n > 0 ? '+' : '\u2212'}${Math.abs(n).toFixed(1)}%`);
const svCap = (x) => String(x).replace(/^./, (c) => c.toUpperCase());

/** A bar with a mark at 75%. The width goes through data-w (applied by svApplyWidths), never an inline style. */
function svBarItem(label, present, taken) {
  const tone = svTone(taken, present);
  const w = taken > 0 ? Math.min(100, Math.floor((present * 100) / taken)) : 0;
  return `<li class="sv-barrow sv-tone-${tone}"><span class="sv-barrow-label">${svEsc(label)}</span>
    <span class="sv-bar-track" aria-hidden="true"><span class="sv-bar-fill" data-w="${w}"></span><span class="sv-bar-target"></span></span>
    <span class="sv-barrow-num">${present} of ${taken} attended · ${svPctDown(present, taken)} <span class="sv-barrow-word">${SV_TONE_TEXT[tone]}</span></span></li>`;
}
const svBars = (items, label) => `<ul class="sv-bars" aria-label="${svEsc(label)}">${items.join('')}</ul>`;

/** headline + sub + visual + details, wrapped as one labelled section. */
function svShell({ headline, sub = '', visual = '', details = '' }) {
  return `<section class="sv-mode" aria-label="${svEsc(headline)}"><h2 class="sv-headline">${svEsc(headline)}</h2>${sub ? `<p class="sv-subline">${svEsc(sub)}</p>` : ''}${visual}${details}</section>`;
}

/**
 * The header's one context line: the page the panel follows right now, e.g. "Attendance · FDS · Calendar",
 * "Attendance · All courses", "CIA Overall · Semester 3". ctx.course is "All courses" or a short course code; ctx.mode is
 * "Overall", "Calendar" or a month name.
 */
function svReadingLine(route, ctx = {}) {
  const parts = route === 'cia' ? ['CIA Overall', ctx.semester]
    : route === 'uni' ? ['University Exam', ctx.year, ctx.semester, ctx.session]
    : route === 'attendance' ? ['Attendance', ctx.course, ctx.course === 'All courses' && ctx.mode === 'Overall' ? null : ctx.mode]
    : [ctx.page || 'Nothing to read on this page'];
  return parts.filter(Boolean).join(' · ');
}

/** One short line for the slim tab and for pages the panel does not read. */
function svSlimText(subs) {
  const v = svVerdict(subs);
  if (v.kind === 'none') return { short: 'No attendance read yet', long: 'No attendance read yet. Open My Attendance.' };
  const short = v.kind === 'attend' ? `${v.subject} needs ${v.n}` : v.kind === 'skip' ? `skip ${v.n} in ${v.subject}` : `${v.subject} at 75%`;
  return { short, long: svVerdictHTML(v, true).head };
}

// ── My Attendance ──────────────────────────────────────────────────
/** All Courses + one month: that month's subjects. */
function svMonthMode(vd) {
  const rows = (vd && vd.rows) || [];
  const month = svCap(vd?.monthName || 'this month');
  const T = rows.reduce((a, r) => a + r.taken, 0), P = rows.reduce((a, r) => a + r.present, 0);
  if (!rows.length || !(T > 0)) return svShell({ headline: `${month}: no classes marked yet.` });
  return svShell({
    headline: `${month}: you attended ${P} of ${T} classes (${svPctDown(P, T)}).`,
    sub: 'This is that month only. It does not change your overall verdict.',
    visual: svBars(rows.map((r) => svBarItem(r.label, r.present, r.taken)), `${month}, per subject`),
  });
}

/** One course + Overall: the verdict for that subject from your last full read, and its months in academic order. */
function svCourseMode(vd, match, fullReadAt) {
  const name = vd?.courseName || 'This subject';
  let headline, sub = '';
  if (match && match.kind === 'unique') {
    const l = svSubjectLine(match.sub);
    headline = `${name}: ${l.verdict}.`;
    sub = `${l.pts} (from your last full read at ${svWhen(fullReadAt)}).`;
  } else {
    headline = `${name}: no verdict yet.`;
    sub = 'Set the dropdowns to All Courses / ALL once, so the extension can read every subject.';
  }
  const rows = (vd && vd.rows) || [];
  let lead = '';
  if (match && match.kind === 'unique') {
    const st = svStats(match.sub.present, match.sub.total), nx = svNext(match.sub.present, match.sub.total, match.sub.weight || 1), tone = svTone(match.sub.total, match.sub.present);
    const big = st.margin < 0 ? `\u2212${-st.margin} <small>${svPlural(-st.margin, 'class', 'classes')} to attend</small>` : st.margin > 0 ? `+${st.margin} <small>${svPlural(st.margin, 'class', 'classes')} you can skip</small>` : '0 <small>classes to spare</small>';
    lead = `<p class="sv-big sv-tone-${tone}">${big}</p>${nx.none ? '' : `<p class="sv-next sv-next-lead"><span class="sv-nx-label">Next class:</span> <span class="sv-nx sv-nx-up">attend <strong>${svPts1(nx.attend)}</strong></span> · <span class="sv-nx sv-nx-down">miss <strong>${svPts1(nx.miss)}</strong></span></p>`}`;
  }
  return svShell({ headline, sub, visual: lead + (rows.length ? svBars(rows.map((r) => svBarItem(svCap(String(r.label).toLowerCase()), r.present, r.taken)), `${name}, per month`) : '') });
}

/** Course + Calendar View: the month as a grid of days. A dot per class: green Present, red Absent, hollow = not read yet. */
function svCalendarMode(ledger, course, cal, ui = {}) {
  if (!cal) return '';
  const prefix = `${cal.year}-${svPad(cal.month)}-`;
  const held = (ledger.days && ledger.days[course]) || {};
  const live = Object.fromEntries(cal.days.map((d) => [prefix + svPad(d.d), { n: d.n, ...(d.s ? { s: d.s } : {}) }]));
  const rec = { ...live };
  for (const k of Object.keys(held)) if (k.startsWith(prefix) && !(live[k] && live[k].s)) rec[k] = held[k].n === (live[k] ? live[k].n : held[k].n) ? held[k] : live[k] || held[k];
  const month = svCap(SV_MONTHS[cal.month - 1]);
  const dim = new Date(cal.year, cal.month, 0).getDate();
  const pad = (new Date(cal.year, cal.month - 1, 1).getDay() + 6) % 7; // weeks start on Monday
  const classes = Object.values(rec).reduce((a, x) => a + x.n, 0), withClasses = Object.keys(rec).length;
  const read = Object.values(rec).filter((x) => x.s && x.s.length === x.n).length;
  const cells = [];
  for (let i = 0; i < pad; i++) cells.push('<li class="sv-cal-pad" aria-hidden="true"></li>');
  const short = (d) => `${d} ${month.slice(0, 3)}`;
  for (let d = 1; d <= dim; d++) {
    const x = rec[prefix + svPad(d)];
    const today = ui.today && ui.today.y === cal.year && ui.today.m === cal.month && ui.today.d === d ? ' sv-cal-today' : '';
    if (!x) { cells.push(`<li class="sv-cal-day sv-cal-none${today}"><span class="sv-cal-n">${d}</span></li>`); continue; }
    const dots = Array.from({ length: x.n }, (_, i) => `<i class="sv-dot ${x.s && x.s[i] ? (x.s[i] === 'P' ? 'sv-dot-p' : 'sv-dot-a') : 'sv-dot-u'}"></i>`).join('');
    const said = x.s && x.s.length === x.n ? x.s.split('').map((c) => (c === 'P' ? 'present' : 'absent')).join(', ') : 'not read yet';
    cells.push(`<li><button type="button" class="sv-cal-day${today}${ui.sel === d ? ' sv-sel' : ''}" data-day="${d}" aria-pressed="${ui.sel === d}" aria-label="${svEsc(`${short(d)}: ${x.n} ${svPlural(x.n, 'class', 'classes')}, ${said}`)}"><span class="sv-cal-n">${d}</span><span class="sv-dots" aria-hidden="true">${dots}</span></button></li>`);
  }
  const selX = ui.sel ? rec[prefix + svPad(ui.sel)] : null;
  const dayList = selX ? `<p class="sv-day-list" role="status"><strong>${svEsc(short(ui.sel))}</strong>: ${selX.n} ${svPlural(selX.n, 'class', 'classes')}. ${selX.s && selX.s.length === selX.n ? `${selX.s.split('').map((c) => (c === 'P' ? 'Present' : 'Absent')).join(', ')}. Seen on portal.` : 'Not read yet.'}</p>` : '';
  const wk = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<li class="sv-cal-wk" aria-hidden="true">${w}</li>`).join('');
  const sync = ui.running
    ? `<div class="sv-sync" role="status"><span>Reading days… ${ui.done} of ${ui.total}</span> <button class="sv-btn sv-btn-quiet" id="sv-cal-stop" type="button">Stop</button></div>`
    : ui.note ? `<p class="sv-hint" role="status">${svEsc(ui.note)}</p>` : '';
  const headline = withClasses
    ? `${month} ${cal.year}: ${classes} ${svPlural(classes, 'class', 'classes')} on ${withClasses} ${svPlural(withClasses, 'day', 'days')}.`
    : `${month} ${cal.year}: no classes marked.`;
  const absent = Object.values(rec).reduce((a, x) => a + (x.s ? x.s.split('').filter((c) => c === 'A').length : 0), 0);
  return svShell({
    headline,
    sub: withClasses ? `${read} of ${withClasses} days read from the calendar${read ? `, ${absent} ${svPlural(absent, 'absence', 'absences')} so far` : ''}.` : '',
    visual: `${sync}<ol class="sv-cal" aria-label="${svEsc(`${month} ${cal.year}`)}">${wk}${cells.join('')}</ol>
      <p class="sv-legend" aria-hidden="true"><span><i class="sv-dot sv-dot-p"></i> Present</span> <span><i class="sv-dot sv-dot-a"></i> Absent</span> <span><i class="sv-dot sv-dot-u"></i> Not read yet</span></p>${dayList}`,
    details: svCourseChangesHTML(ledger, course),
  });
}

/** "Recent changes" for one course: the same facts as the all-subject list, narrowed to this course. */
function svCourseChangesHTML(ledger, course) {
  const list = svRecentChanges(ledger, 20).map((c) => ({ c, mine: c.subs.filter((x) => x.k === course) })).filter((x) => x.mine.length).slice(0, 5);
  if (!list.length) return '';
  const sign = (n) => (n >= 0 ? '+' : '') + n;
  const items = list.map(({ c, mine }) => `<li><div class="sv-chg-when">${svEsc(svWhen(c.t))}</div><div>${svEsc(`${course} ${sign(mine[0].dT)} held, ${sign(mine[0].dP)} present`)}</div></li>`).join('');
  return `<details class="sv-changes"><summary>Recent changes for this course <span class="sv-tag">inferred from your visits</span></summary><ol>${items}</ol></details>`;
}

// ── Score pages (read from the page now; nothing here is a verdict) ──
const svScoreCell = (v, of) => (Number.isFinite(v) ? `${v}${of ? ` of ${of}` : ''}` : 'not published');
const svBarOf = (v, of) => `<span class="sv-bar-track" aria-hidden="true"><span class="sv-bar-fill" data-w="${Number.isFinite(v) ? Math.min(100, Math.round((v / of) * 100)) : 0}"></span></span>`;

// Show a number exactly as the page prints it (22.0, 13.33), "not published" for a dash, and the page's own text if it is neither.
const svShownOr = (r, key, num, of) => {
  if (r.odd && r.odd[key]) return svEsc(r.odd[key]);
  const txt = r.shown && r.shown[key] != null ? r.shown[key] : (Number.isFinite(num) ? String(num) : null);
  return txt === null ? 'not published' : `${svEsc(txt)}${of ? ` of ${of}` : ''}`;
};

function svCiaMode(entry) {
  const rows = (entry && entry.rows) || [];
  const withIa = rows.filter((r) => r.shape === 'full' || r.shape === undefined); // older saved entries have no shape
  const published = withIa.filter((r) => [r.ia1, r.ia2, r.iaPage, r.ia20].some(Number.isFinite)).length;
  const headline = !rows.length ? 'No internal marks on this page yet.'
    : !withIa.length ? 'No subject on this page has internal assessment.'
    : published ? `IA published for ${published} of ${withIa.length} ${svPlural(withIa.length, 'subject', 'subjects')}.` : `IA not published yet for ${withIa.length} ${svPlural(withIa.length, 'subject', 'subjects')}.`;
  const attLine = (r) => {
    if (r.hasAtt === false) return '';
    const att = Number.isFinite(r.att) ? r.att : null;
    const tone = att === null ? 'none' : att < MIN_PERCENT ? 'low' : att === MIN_PERCENT ? 'edge' : 'ok';
    return { tone, html: `<div class="sv-score-att">Attendance: <strong>${r.odd && r.odd.att ? svEsc(r.odd.att) : att === null ? 'not published' : att + '%'}</strong> <span class="sv-barrow-word">${att === null ? '' : SV_TONE_TEXT[tone]}</span></div>` };
  };
  const item = (r) => {
    const a = attLine(r) || { tone: 'none', html: '' };
    let body;
    if (r.shape === 'labs') {
      const cia = r.shown && r.shown.cia != null || (r.odd && r.odd.cia) || r.ciaMax ? `<div class="sv-score-total">CIA: <strong>${svShownOr(r, 'cia', r.cia, r.ciaMax)}</strong> · Total: <strong>${svShownOr(r, 'total', r.total, r.totalMax)}</strong></div>` : '';
      body = `<div class="sv-score-none">No internal assessment for this subject</div>${cia}`;
    } else if (r.shape === 'subject') {
      body = r.hasAtt === false ? '<div class="sv-score-none">No attendance or marks on this page</div>' : '<div class="sv-score-none">No marks on this page</div>';
    } else {
      const of = r.iaMax || 20;
      const ia = r.odd && r.odd.ia ? `<strong>${svEsc(r.odd.ia)}</strong>` : Number.isFinite(r.iaPage) ? `<strong>${svShownOr(r, 'ia', r.iaPage, of)}</strong>` : Number.isFinite(r.iaCalc ?? r.ia20) ? `<strong>${Math.round((r.iaCalc ?? r.ia20) * 100) / 100} of ${of}</strong>` : '<strong>not published</strong>';
      const note = !Number.isFinite(r.ia20) ? '' : Number.isFinite(r.iaPage) ? (r.iaDiffers ? ' <span class="sv-hint">portal value (IA-1 + IA-2 would give ' + Math.round(r.iaCalc * 100) / 100 + ')</span>' : ' <span class="sv-hint">matches IA-1 and IA-2</span>') : ' <span class="sv-hint">worked out from IA-1 and IA-2</span>';
      body = `<div class="sv-score-line"><span>IA-1</span>${svBarOf(r.ia1, 30)}<span>${svShownOr(r, 'ia1', r.ia1, 30)}</span></div>
      <div class="sv-score-line"><span>IA-2</span>${svBarOf(r.ia2, 30)}<span>${svShownOr(r, 'ia2', r.ia2, 30)}</span></div>
      <div class="sv-score-total">IA total: ${ia}${note}</div>`;
    }
    return `<li class="sv-score sv-tone-${a.tone}" data-shape="${svEsc(r.shape || 'full')}"><div class="sv-score-name">${svEsc(r.name)}</div>${a.html || ''}${body}</li>`;
  };
  return svShell({ headline, sub: 'Shown exactly as on the page. A dash on the page means not published.', visual: rows.length ? `<ul class="sv-scores">${rows.map(item).join('')}</ul>` : '' });
}

function svUniMode(entry) {
  const all = (entry && entry.courses) || [], courses = all.filter((c) => !c.unreadable), bad = all.length - courses.length;
  const credits = courses.reduce((a, c) => a + (Number.isFinite(c.credits) ? c.credits : 0), 0);
  const cur = entry && entry.current, v = cur && cur.values;
  const sgpa = entry && entry.sgpaPublished && v ? v.sgpa : null, cgpa = entry && entry.cgpaPublished && entry.progressive ? entry.progressive.values.cgpa : null;
  const headline = !all.length ? 'No results on this page yet.' : !courses.length ? 'Couldn\'t read these rows. Check the portal.'
    : `${courses.length} ${svPlural(courses.length, 'course', 'courses')}, ${credits} credits. SGPA: ${Number.isFinite(sgpa) ? sgpa : 'not published'}.`;
  const tile = (c) => c.unreadable ? '<li class="sv-tile sv-tile-bad"><span class="sv-tile-title">Couldn\'t read this row. Check the portal</span></li>' : `<li class="sv-tile"><span class="sv-tile-code">${svEsc(c.code)}</span><span class="sv-tile-grade" aria-label="${svEsc('Grade ' + c.grade)}">${svEsc(c.grade || '–')}</span>
    <span class="sv-tile-meta">${svScoreCell(c.gp)} grade points · ${svScoreCell(c.credits)} credits</span><span class="sv-tile-title">${svEsc(c.title || '')}</span></li>`;
  return svShell({
    headline,
    sub: Number.isFinite(cgpa) ? `CGPA on the page: ${cgpa}.` : 'CGPA is not on this page.',
    visual: all.length ? `<ul class="sv-tiles" aria-label="Courses and grades">${all.map(tile).join('')}</ul>` : '',
  });
}

// ── My Attendance, All Courses + ALL: the per-subject picture ──────
/** Sentence-case a portal course name: "OPERATING SYSTEMS-(BTCS303)" -> "Operating systems". */
const svNiceName = (n) => svCap(String(n || '').replace(/\s*-?\s*\([^)]*\)\s*$/, '').toLowerCase().trim());

/** One subject: code chip, name, bar on a full 0-100 scale with the 75% line fixed, "-N need" / "+N skip", then one "Next class" line. Tap or Enter expands. */
function svAllRow(sub, i) {
  const st = svStats(sub.present, sub.total); // st.margin: +n = can skip, -n = must attend (integer arithmetic)
  const tone = svTone(sub.total, sub.present);
  const w = Math.min(100, Math.floor((sub.present * 100) / sub.total));
  const pct = svPctDown(sub.present, sub.total);
  const right = st.margin < 0 ? `<span class="sv-amargin sv-need">\u2212${-st.margin} need</span>`
    : st.margin > 0 ? `<span class="sv-amargin sv-skip">+${st.margin} skip</span>` : '<span class="sv-amargin sv-spare">0 spare</span>';
  const act = st.margin < 0 ? `Attend the next ${-st.margin} ${svPlural(-st.margin, 'class', 'classes')}` : st.margin > 0 ? `You can skip ${st.margin} ${svPlural(st.margin, 'class', 'classes')}` : 'No classes to spare';
  const nx = svNext(sub.present, sub.total, sub.weight || 1);
  const warn = nx.none || !nx.dropsBelow ? '' : `<span class="sv-nx-warn">${svIcon('triangle', 14)}Missing the next ${nx.w > 1 ? 'period' : 'class'} drops it below ${MIN_PERCENT}%</span>`;
  const next = nx.none ? '<p class="sv-next-none">No classes yet</p>'
    : `<p class="sv-next"><span class="sv-nx-label">Next class:</span> <span class="sv-nx sv-nx-up">attend <strong>${svPts1(nx.attend)}</strong></span> · <span class="sv-nx sv-nx-down">miss <strong>${svPts1(nx.miss)}</strong></span>${warn}</p>`;
  const fullNext = nx.none ? '' : `<p class="sv-next-full"><span class="sv-nx sv-nx-up"><b>Attend next</b> → ${nx.attendTo.toFixed(1)}% <strong>(${svPts1(nx.attend)})</strong></span><span class="sv-nx sv-nx-down"><b>Miss next</b> → ${nx.missTo.toFixed(1)}% <strong>(${svPts1(nx.miss)})</strong></span></p>`;
  const id = `sv-plan-${i}`;
  return `<li class="sv-row sv-arow sv-tone-${tone}${nx.dropsBelow ? ' sv-warnrow' : ''}" data-p="${sub.present}" data-t="${sub.total}" data-n="1" data-i="${i}" data-k="${svEsc(sub.code || sub.name)}">
    <button class="sv-row-btn" type="button" aria-expanded="false" aria-controls="${id}" aria-label="${svEsc(`${sub.name}: ${pct}. ${act}. Tap to see more.`)}">
      <span class="sv-arow-top"><span class="sv-badge">${svEsc(svAbbr(sub))}</span><span class="sv-arow-name">${svEsc(svNiceName(sub.name))}</span>${right}<span class="sv-chev">${svIcon('down', 16)}</span></span>
      <span class="sv-abar" aria-hidden="true"><span class="sv-abar-fill" data-w="${w}"></span><span class="sv-bar-target"></span><span class="sv-abar-pct">${pct}</span></span>
    </button>
    ${next}
    <div class="sv-plan" id="${id}" hidden>
      <p class="sv-plan-name">${svEsc(sub.name)}: taken ${sub.total} · present ${sub.present} · absent ${sub.total - sub.present}</p>
      ${fullNext}
      <p class="sv-help">Attend next = a new class you attend. A teacher correcting a past absence adds more (+1/taken).</p>
      <div class="sv-stepper" role="group" aria-label="Number of classes">
        <button class="sv-step" type="button" data-d="-1" aria-label="Fewer classes">${svIcon('minus', 16)}</button>
        <span class="sv-n" aria-live="polite"><b>1</b> class</span>
        <button class="sv-step" type="button" data-d="1" aria-label="More classes">${svIcon('plus', 16)}</button>
      </div>
      <div class="sv-results" aria-live="polite">${svWhatIfHTML(sub.present, sub.total, 1)}</div>
    </div>
  </li>`;
}

function svAllMode(subs, opts = {}) {
  const list = svSanitize(subs);
  if (!list.length) return '';
  const rows = list.map((s) => ({ s, st: svStats(s.present, s.total), tone: svTone(s.total, s.present) }));
  rows.sort((a, b) => a.st.margin - b.st.margin || svAbbr(a.s).localeCompare(svAbbr(b.s))); // worst first: most classes needed, then least to spare
  const n = { low: 0, edge: 0, ok: 0 };
  rows.forEach((r) => { n[r.tone] += 1; });
  const M = rows.length, w = rows[0], code = svAbbr(w.s);
  const cls = (k) => svPlural(k, 'class', 'classes');
  const worst = w.st.margin < 0 ? `Attend the next ${-w.st.margin} ${code} ${cls(-w.st.margin)} to get back to ${MIN_PERCENT}%.`
    : w.st.margin > 0 ? `${code} has the least room: you can skip ${w.st.margin} ${cls(w.st.margin)}.` : `${code} is exactly on ${MIN_PERCENT}%: no classes to spare.`;
  const P = list.reduce((a, s) => a + s.present, 0), T = list.reduce((a, s) => a + s.total, 0);
  const tile = (tone, num, label) => `<li class="sv-count sv-tone-${tone}"><span class="sv-count-n">${num}</span><span class="sv-count-l">${label}</span></li>`;
  return `<section class="sv-mode sv-allmode${opts.animate ? ' sv-grow' : ''}" aria-label="Attendance by subject">
    <h2 class="sv-headline">${n.low} of ${M} ${svPlural(M, 'subject', 'subjects')} below ${MIN_PERCENT}%</h2>
    <p class="sv-overall">Overall ${svPctDown(P, T)} \u00b7 ${P} of ${T} classes</p>
    <p class="sv-subline">${svEsc(worst)}</p>
    <ul class="sv-counts" aria-label="Subjects by status">${tile('low', n.low, `Below ${MIN_PERCENT}%`)}${tile('edge', n.edge, 'On the line')}${tile('ok', n.ok, 'Safe')}</ul>
    ${(opts.corrections || []).length ? `<div class="sv-notice sv-correct" role="status">${opts.corrections.map(svEsc).join('<br>')}</div>` : ''}
    <div class="sv-section-hdr"><h2 class="sv-section-title">By subject, worst first</h2><span class="sv-hint">Tap a subject for more</span></div>
    <ul class="sv-rows sv-arows">${rows.map((r, i) => svAllRow(r.s, i)).join('')}</ul>
    <p class="sv-rule-note">${svRuleNote()}</p>
  </section>`;
}

/** Loading: skeleton rows with the same heights as the real ones (no layout jump), never a spinner. */
const svSkeletonHTML = () => '<div class="sv-skel" aria-hidden="true"><div class="sv-skel-line"></div><div class="sv-skel-line sv-short"></div><div class="sv-skel-row"></div><div class="sv-skel-row"></div><div class="sv-skel-row"></div></div>';
