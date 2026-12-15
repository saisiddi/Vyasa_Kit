// detect-view.js — which view of My Attendance is on screen, and a guard against suspicious new numbers.
// Pure (no chrome.* calls); loaded before content.js and by tests. The two <select>s re-render the table in
// place: a course filter makes a per-month table (row labels are month names, first header still says "Months"),
// a month filter keeps subject rows but with that month's counts. Only the "all" view may update stored data.

const SV_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const svIsMonthName = (t) => SV_MONTHS.includes(String(t).trim().toLowerCase());

function svSelectedText(sel) {
  const opts = Array.from(sel.options || []);
  const o = opts[sel.selectedIndex];
  return String((o && o.textContent) || sel.value || '').trim().toLowerCase();
}

/** Read the facts detectView needs from the page. Small and DOM-only so tests can fake it. */
function svReadViewState(doc) {
  const root = doc.querySelector('app-subject-wise-attendance') || doc;
  const selects = Array.from(root.querySelectorAll('select')).map((sel) => ({
    value: String(sel.value ?? '').trim().toLowerCase(),
    selected: svSelectedText(sel),
    options: Array.from(sel.options || []).map((o) => String(o.textContent).trim().toLowerCase()),
  }));
  const table = doc.querySelector('div[aria-label="A tabular representation of the data in the chart."]')?.querySelector('table');
  const labels = table
    ? Array.from(table.querySelectorAll('tbody tr')).map((r) => String(r.querySelector('td')?.textContent ?? '').trim()).filter(Boolean)
    : [];
  return { selects, labels };
}

/** The month select is found by its option contents ("all" plus month names), never by position. */
function svFindSelects(state) {
  const month = state.selects.find((s) => {
    const rest = s.options.filter((o) => o !== 'all');
    return s.options.includes('all') && rest.length > 0 && rest.every(svIsMonthName);
  });
  const course = state.selects.find((s) => s !== month && s.options.length > 0);
  return { month, course };
}

/** -> 'all' | 'month' | 'course-by-month' | 'unsupported' | 'empty' */
function svDetectView(state) {
  const { month, course } = svFindSelects(state);
  if (!month || !course || !month.selected) return 'unsupported';
  if (state.labels.length === 0) return 'empty';
  // Primary signal: month names as row labels can only be a per-month table for one course.
  if (state.labels.every(svIsMonthName)) return 'course-by-month';
  return month.selected === 'all' ? 'all' : 'month';
}

/** Stable string of both selects' values, to reject a parse if either changed while it ran. */
function svViewKey(state) {
  const { month, course } = svFindSelects(state);
  return JSON.stringify([month && [month.value, month.selected], course && [course.value, course.selected]]);
}

/** Compare a new full read with the stored one. 'ok' | 'decrease' | 'set-changed'. */
function svGuard(prevSubjects, newSubjects) {
  if (!Array.isArray(prevSubjects) || prevSubjects.length === 0) return 'ok';
  const key = (s) => s.code || s.name;
  const prev = new Map(prevSubjects.map((s) => [key(s), s]));
  const next = new Map(newSubjects.map((s) => [key(s), s]));
  if (prev.size !== next.size || [...next.keys()].some((k) => !prev.has(k))) return 'set-changed';
  for (const [k, n] of next) {
    const p = prev.get(k);
    if (n.total < p.total || n.present < p.present) return 'decrease';
  }
  return 'ok';
}
