// scores.js — v1.2: read-only parsers for Score > CIA Overall and Score > University Exam, plus rule-driven calculators.
// Parsers take plain table data ({heads:[..], rows:[{cells:[..]}]}) so they are testable; svReadTables turns the DOM into that.
// Columns are found by HEADER NAME, never by position, and a row whose cell count differs from its header count is refused.
// Rules the portal does not publish (SGPA denominator, which grades fail, CGPA formula) are never assumed: the calculators
// stay disabled until the student enters them.

const SV_SCORES_KEY = 'svyasaScores';
const SV_SCORE_ROUTES = { cia: /scores\/overall/i, uni: /scores\/universityexam/i };

function svReadTables(doc) {
  return Array.from(doc.querySelectorAll('table')).map((t) => ({
    heads: Array.from(t.querySelectorAll('thead th')).map((h) => String(h.textContent).replace(/\s+/g, ' ').trim()),
    rows: Array.from(t.querySelectorAll('tbody tr')).map((tr) => ({ cells: Array.from(tr.children).map((c) => String(c.textContent).replace(/\s+/g, ' ').trim()) })),
  }));
}

const svNum = (x) => { const s = String(x).replace(/[\s,]/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; }; // "-" (unpublished) is null
const svHead = (heads, re) => heads.findIndex((h) => re.test(h));

/** IA total out of 20 from IA-1 and IA-2 (each out of 30): (IA1 + IA2) / 60 * 20. Both needed. */
function svIaTotal(ia1, ia2) {
  if (![ia1, ia2].every((x) => Number.isFinite(x) && x >= 0 && x <= 30)) return null;
  return (ia1 + ia2) / 3;
}

/** CIA Overall: one entry per subject row. Attendance here is a SECONDARY source (it can differ from My Attendance). */
function svParseCia(tables) {
  const rows = [];
  for (const t of tables) {
    const h = t.heads.map((x) => x.toLowerCase());
    const iName = svHead(h, /^subjects?$/);
    if (iName < 0) continue;
    const ix = { att: svHead(h, /^attendance/), ia1: svHead(h, /^ia-?\s*1$/), ia2: svHead(h, /^ia-?\s*2$/), cia: svHead(h, /^cia\b/), total: svHead(h, /^total/) };
    for (const r of t.rows) {
      if (r.cells.length !== h.length) continue;
      const get = (i) => (i >= 0 ? svNum(r.cells[i]) : null);
      const ia1 = get(ix.ia1), ia2 = get(ix.ia2);
      rows.push({ name: r.cells[iName], att: get(ix.att), ia1, ia2, ia20: svIaTotal(ia1, ia2), cia: get(ix.cia), total: get(ix.total) });
    }
  }
  return rows;
}

/** A one-row summary table. Values are mapped only when the cell count lines up with the headers; otherwise nothing is guessed. */
function svParsePerf(t) {
  if (!t || !t.rows.length) return null;
  const h = t.heads.map((x) => x.toLowerCase()), cells = t.rows[0].cells;
  let offset = -1;
  if (cells.length === h.length) offset = 0;            // label cell present
  else if (cells.length === h.length - 1) offset = 1;   // label is the header only
  if (offset < 0) return { complete: false, values: {}, cells: cells.length, heads: h.length }; // e.g. a missing SGPA cell: cannot tell which one
  const val = (re) => { const i = svHead(h, re); return i < 0 ? null : svNum(cells[i - offset]); };
  return { complete: true, values: { offered: val(/offered/), earned: val(/credits earned/), gpe: val(/grade points/), cpe: val(/credit points/), sgpa: val(/sgpa/), cgpa: val(/cgpa/), backlog: val(/backlog/) }, cells: cells.length, heads: h.length };
}

/** University Exam: courses by header name; the two summary tables as parsed above. SGPA/CGPA absent -> "not published". */
function svParseUniExam(tables) {
  const courses = [];
  let current = null, progressive = null;
  for (const t of tables) {
    const h = t.heads.map((x) => x.toLowerCase());
    if (h.includes('course code') && svHead(h, /^grade point/) >= 0) {
      const ix = { code: svHead(h, /^course code/), title: svHead(h, /^course title/), gp: svHead(h, /^grade point/), grade: svHead(h, /^result\/grade/), cr: svHead(h, /^credits$/), cp: svHead(h, /^credit points/) };
      for (const r of t.rows) {
        if (r.cells.length !== h.length) continue;
        courses.push({ code: r.cells[ix.code], title: ix.title >= 0 ? r.cells[ix.title] : '', gp: svNum(r.cells[ix.gp]), grade: ix.grade >= 0 ? r.cells[ix.grade] : '', credits: svNum(r.cells[ix.cr]), cp: ix.cp >= 0 ? svNum(r.cells[ix.cp]) : null });
      }
    } else if (/^current semester performance/.test(h[0] || '')) current = svParsePerf(t);
    else if (/^progressive performance/.test(h[0] || '')) progressive = svParsePerf(t);
  }
  const published = (p, key) => !!(p && p.complete && Number.isFinite(p.values[key]));
  return { courses, current, progressive, sgpaPublished: published(current, 'sgpa'), cgpaPublished: published(progressive, 'cgpa') };
}
