// dashboard.js — the extension's own page. Reads what the extension saved (chrome.storage.local) and shows it. No network.
// The only things this page writes are the rules the student types into the forms below (svyasaRules).
const $ = (id) => document.getElementById(id);
let S = { attendance: null, ledger: svLedgerEmpty(), scores: {}, rules: {} };

const fmt = (n, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : '–');
const cell = (v) => (v === null || v === undefined ? '–' : svEsc(String(v)));
const empty = (text) => `<p class="empty">${svEsc(text)}</p>`;

function renderHealth() {
  const subs = svSanitize(S.attendance && S.attendance.subjects);
  if (!subs.length) return empty('No attendance saved yet. Open My Attendance on the portal (All Courses, ALL) and it appears here.');
  const present = subs.reduce((a, s) => a + s.present, 0), total = subs.reduce((a, s) => a + s.total, 0);
  const f = svFreshness(S.attendance.scrapedAt);
  return `<div class="card">
    <div class="big"><span class="n">${svPctDown(present, total)}</span><span class="l">${present} present of ${total} classes · ${svEsc(f.label)}</span></div>
    <div class="sv-root embedded">${svReportHTML(subs, { animate: false })}</div></div>`;
}

function renderChanges() {
  const list = svRecentChanges(S.ledger, 20);
  if (!list.length) return empty(S.ledger.snaps.length ? 'No change between your visits yet.' : 'Changes appear here after the extension has read your attendance on two different visits.');
  const sign = (n) => (n >= 0 ? '+' : '') + n;
  return `<ol class="log">${list.map((c) => `<li><div class="when">${svEsc(svWhen(c.t))} · ${svEsc(c.before === c.after ? c.after : `${c.before} → ${c.after}`)}</div>
    <div>${svEsc(c.why)}</div>${c.subs.length ? `<div class="subs">${c.subs.map((x) => svEsc(`${x.k} ${sign(x.dT)} held, ${sign(x.dP)} present`)).join(' · ')}</div>` : ''}</li>`).join('')}</ol>`;
}

function renderCalendar() {
  const courses = Object.keys(S.ledger.days).sort();
  if (!courses.length) return empty('Open a course on My Attendance and choose Calendar View. What the page shows is saved here, and so is the Present or Absent list of any day you open.');
  return courses.map((c) => {
    const keys = Object.keys(S.ledger.days[c]).sort().reverse();
    const known = keys.filter((k) => S.ledger.days[c][k].s).length;
    const rows = keys.map((k) => { const r = S.ledger.days[c][k]; return `<tr><th scope="row">${svEsc(k)}</th><td>${r.n}</td><td>${svEsc(r.s ? r.s.split('').map((x) => (x === 'P' ? 'Present' : 'Absent')).join(', ') : 'not opened')}</td></tr>`; }).join('');
    return `<details class="course"><summary>${svEsc(c)} · ${keys.length} class days seen, ${known} opened</summary>
      <div class="wrap"><table class="t"><caption>Seen on the portal's Calendar View</caption><thead><tr><th scope="col">Date</th><th scope="col">Classes</th><th scope="col">Status</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
  }).join('');
}

function renderMarks() {
  const cia = S.scores.cia;
  if (!cia || !cia.rows.length) return empty('Open Score › CIA Overall on the portal and the marks appear here.');
  const rows = cia.rows.map((r) => `<tr><th scope="row">${svEsc(r.name)}</th><td>${cell(r.ia1)}</td><td>${cell(r.ia2)}</td><td>${r.ia20 === null ? '–' : fmt(r.ia20)}</td><td>${cell(r.cia)}</td><td>${cell(r.total)}</td><td>${cell(r.att)}</td></tr>`).join('');
  return `<div class="card wrap"><table class="t"><caption>${svEsc(cia.semester || 'Semester')} · read ${svEsc(svWhen(cia.at))}</caption>
    <thead><tr><th scope="col">Subject</th><th scope="col">IA-1 /30</th><th scope="col">IA-2 /30</th><th scope="col">IA total /20 (computed)</th><th scope="col">CIA</th><th scope="col">Total</th><th scope="col">Attendance % (this page)</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note">IA total /20 = (IA-1 + IA-2) / 60 × 20, shown once both are published. A dash means the portal has not published it. The attendance column is the CIA Overall page's figure and can differ from My Attendance, which stays the source for your verdict.</p></div>`;
}

function renderResults() {
  const u = S.scores.uni;
  if (!u || !u.courses.length) return empty('Open Score › University Exam on the portal, pick the academic year and semester, and the results appear here.');
  const rows = u.courses.map((c) => `<tr><th scope="row">${svEsc(c.code)} ${svEsc(c.title)}</th><td>${cell(c.gp)}</td><td>${svEsc(c.grade)}</td><td>${cell(c.credits)}</td><td>${cell(c.cp)}</td></tr>`).join('');
  const r = S.rules;
  const rulesOk = svRulesReady(r);
  return `<div class="card wrap"><table class="t"><caption>${svEsc([u.year, u.semester, u.session].filter(Boolean).join(' · '))} · read ${svEsc(svWhen(u.at))}</caption>
    <thead><tr><th scope="col">Course</th><th scope="col">Grade point</th><th scope="col">Grade</th><th scope="col">Credits</th><th scope="col">Credit points</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note">Portal's semester summary: ${u.sgpaPublished ? `SGPA ${fmt(u.current.values.sgpa)}` : 'SGPA not published'}${u.current && !u.current.complete ? ' (the summary row on the page is incomplete, so nothing in it is used)' : ''}. CGPA: ${u.cgpaPublished ? fmt(u.progressive.values.cgpa) : 'not shown on the portal'}.</p></div>
    <form class="rules card" id="rules" aria-labelledby="h-rules">
      <h3 id="h-rules">Your college's SGPA and CGPA rules</h3>
      <p class="note">The portal does not publish these, so nothing is calculated until you enter them. Ask your exam cell if unsure.</p>
      <fieldset><legend>SGPA divides the credit points by</legend>
        <label><input type="radio" name="den" value="offered"${r.denominator === 'offered' ? ' checked' : ''}> credits offered (all courses above)</label>
        <label><input type="radio" name="den" value="earned"${r.denominator === 'earned' ? ' checked' : ''}> credits earned (courses not failed)</label>
        <label>Grades that count as failed, separated by commas <input type="text" id="fail" value="${svEsc((r.failGrades || []).join(', '))}" autocomplete="off" placeholder="for example F"></label></fieldset>
      <div class="out" id="sgpa-out" role="status" aria-live="polite"></div>
      <fieldset><legend>CGPA</legend>
        <label><input type="checkbox" id="cgpa-ok"${r.cgpaConfirmed ? ' checked' : ''}> My college computes CGPA as the credit-weighted average of semester SGPAs</label>
        <div id="sems"></div>
        <button type="button" class="b q" id="add-sem">Add a semester</button></fieldset>
      <div class="out" id="cgpa-out" role="status" aria-live="polite"></div>
    </form>`;
}

function renderSems() {
  const sems = S.rules.semesters || [];
  $('sems').innerHTML = sems.map((s, i) => `<div class="semrow"><label>Semester ${i + 1} SGPA <input type="number" step="0.01" min="0" max="10" data-i="${i}" data-f="sgpa" value="${Number.isFinite(s.sgpa) ? s.sgpa : ''}"></label>
    <label>Credits <input type="number" step="0.5" min="0" data-i="${i}" data-f="credits" value="${Number.isFinite(s.credits) ? s.credits : ''}"></label>
    <button type="button" class="b q" data-del="${i}" aria-label="Remove semester ${i + 1}">Remove</button></div>`).join('');
}

function updateOutputs() {
  const u = S.scores.uni;
  const a = $('sgpa-out'), b = $('cgpa-out');
  if (!a || !b || !u) return;
  const g = svSgpa(u.courses, S.rules);
  a.innerHTML = !g.enabled ? `<span class="warn">SGPA calculator is off.</span> ${svEsc(g.why)}` : g.value === null ? svEsc(g.why) : `SGPA by your rule: <strong>${fmt(g.value)}</strong> <span class="note">computed from the table above, not official</span>`;
  const c = svCgpa(S.rules.semesters, S.rules);
  b.innerHTML = !c.enabled ? `<span class="warn">CGPA calculator is off.</span> ${svEsc(c.why)}` : c.value === null ? svEsc(c.why) : `CGPA by your rule: <strong>${fmt(c.value)}</strong> <span class="note">computed from what you entered, not official</span>`;
}

function saveRules(patch) {
  S.rules = { ...S.rules, ...patch };
  chrome.storage.local.set({ [SV_RULES_KEY]: S.rules });
  updateOutputs();
}

function bindRules() {
  const f = $('rules');
  if (!f) return;
  renderSems();
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'den') saveRules({ denominator: t.value });
    else if (t.id === 'fail') saveRules({ failGrades: t.value.split(',').map((x) => x.trim()).filter(Boolean) });
    else if (t.id === 'cgpa-ok') saveRules({ cgpaConfirmed: t.checked });
    else if (t.dataset.f) { const sems = (S.rules.semesters || []).slice(); const n = parseFloat(t.value); sems[+t.dataset.i] = { ...sems[+t.dataset.i], [t.dataset.f]: Number.isFinite(n) ? n : NaN }; saveRules({ semesters: sems }); }
  });
  $('add-sem').addEventListener('click', () => { saveRules({ semesters: [...(S.rules.semesters || []), { sgpa: NaN, credits: NaN }] }); renderSems(); [...$('sems').querySelectorAll('input')].slice(-2)[0]?.focus(); });
  f.addEventListener('click', (e) => { const i = e.target.dataset && e.target.dataset.del; if (i === undefined) return; const sems = (S.rules.semesters || []).slice(); sems.splice(+i, 1); saveRules({ semesters: sems }); renderSems(); $('add-sem').focus(); });
  updateOutputs();
}

function render() {
  $('health-body').innerHTML = renderHealth();
  $('changes-body').innerHTML = renderChanges();
  $('calendar-body').innerHTML = renderCalendar();
  $('marks-body').innerHTML = renderMarks();
  $('results-body').innerHTML = renderResults();
  $('meta').textContent = S.attendance ? `Attendance read ${svWhen(S.attendance.scrapedAt)} · ${svVersion()}` : svVersion();
  svApplyWidths(document.body);
  bindRules();
}

const KEYS = ['svyasaAttendance', SV_LEDGER_KEY, SV_SCORES_KEY, SV_RULES_KEY];
function load(done) {
  chrome.storage.local.get(KEYS, (r) => {
    S = { attendance: r.svyasaAttendance || null, ledger: svLedgerSane(r[SV_LEDGER_KEY]), scores: r[SV_SCORES_KEY] || {}, rules: r[SV_RULES_KEY] || {} };
    S.rules.semesters = (S.rules.semesters || []).map((s) => ({ sgpa: s.sgpa === null ? NaN : s.sgpa, credits: s.credits === null ? NaN : s.credits }));
    done();
  });
}
svBind(document.body); // once: the by-subject rows' what-if buttons
load(render);
// Live updates from the portal tabs. The rules form is left alone (its own handler owns it), so typing is never interrupted.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !KEYS.some((k) => k !== SV_RULES_KEY && changes[k])) return;
  const typing = document.activeElement && document.activeElement.closest && document.activeElement.closest('#rules');
  load(() => { if (typing) { $('health-body').innerHTML = renderHealth(); $('changes-body').innerHTML = renderChanges(); $('calendar-body').innerHTML = renderCalendar(); svApplyWidths(document.body); } else render(); });
});
