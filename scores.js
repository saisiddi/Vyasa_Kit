// scores.js — v1.2: read-only parsers for Score > CIA Overall and Score > University Exam, plus rule-driven calculators.
// Parsers take plain table data ({heads:[..], rows:[{cells:[..]}]}) so they are testable; svReadTables turns the DOM into that.
// Columns are found by HEADER NAME, never by position, and a row whose cell count differs from its header count is refused.
// Rules the portal does not publish (SGPA denominator, which grades fail, CGPA formula) are never assumed: the calculators
// stay disabled until the student enters them.

const SV_SCORES_KEY = 'svyasaScores';
const SV_SCORE_ROUTES = { cia: /scores\/overall/i, uni: /scores\/universityexam/i };

function svReadTables(doc) {
  return Array.from(doc.querySelectorAll('table')).map((t) => {
    const heads = Array.from(t.querySelectorAll('thead th')).map((h) => String(h.textContent).replace(/\s+/g, ' ').trim());
    const pend = []; // rowspan carry-over: column -> {left, text}
    const rows = Array.from(t.querySelectorAll('tbody tr')).map((tr) => {
      const cells = Array.from(tr.children), grid = [];
      const take = () => { while (pend[grid.length] && pend[grid.length].left > 0) { const p = pend[grid.length]; p.left -= 1; grid.push(p.text); } };
      for (const c of cells) {
        take();
        const text = String(c.textContent).replace(/\s+/g, ' ').trim();
        const span = Math.max(1, Number(c.getAttribute && c.getAttribute('colspan')) || 1), down = Math.max(1, Number(c.getAttribute && c.getAttribute('rowspan')) || 1);
        for (let i = 0; i < span; i++) { if (down > 1) pend[grid.length] = { left: down - 1, text }; grid.push(text); }
      }
      take();
      return { cells: cells.map((c) => String(c.textContent).replace(/\s+/g, ' ').trim()), grid, ok: grid.length === heads.length };
    });
    return { heads, rows };
  });
}

/** A row's cells by header position (colspan and rowspan applied), or null when they do not line up with the headers: never guess by count. */
const svRowGrid = (t, r) => (r.grid ? (r.ok ? r.grid : null) : r.cells.length === t.heads.length ? r.cells : null);

// Cells come as "22", "22.0", "22.0 /30", "22/30", "13.33". Only "-" or empty means "not published"; anything else that is not a number stays text.
const svDec = (x) => String(x).replace(/\s+/g, '').replace(/(\d),(\d)/g, '$1.$2'); // "13,33" is 13.33 (marks never reach 1,000)
const svNum = (x) => { const m = /^(-?\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?$/.exec(svDec(x)); return m ? Number(m[1]) : null; };
const svIsDash = (x) => /^[-\u2013\u2014]*$/.test(String(x).replace(/\s+/g, ''));
const svShown = (x) => { const m = /^(-?\d+(?:\.\d+)?)(?:\/\d+(?:\.\d+)?)?$/.exec(svDec(x)); return m ? m[1] : null; }; // the number exactly as printed
const svHead = (heads, re) => heads.findIndex((h) => re.test(h));

/** IA total out of 20 from IA-1 and IA-2 (each out of 30): (IA1 + IA2) / 60 * 20. Both needed. */
function svIaTotal(ia1, ia2) {
  if (![ia1, ia2].every((x) => Number.isFinite(x) && x >= 0 && x <= 30)) return null;
  return (ia1 + ia2) / 3;
}

/**
 * CIA Overall: one entry per subject row. Every table is mapped by its own header text; a column that is not there is never assumed.
 *   shape 'full'    has IA-1 / IA-2 columns (attendance + IA-1 + IA-2 + IA total ...)
 *   shape 'labs'    has CIA / Total but no IA-1 / IA-2 (no internal assessment)
 *   shape 'subject' has neither (attendance only, or nothing but the subject)
 * Attendance here is a SECONDARY source (it can differ from My Attendance).
 */
function svParseCia(tables) {
  const rows = [];
  for (const t of tables) {
    const h = t.heads.map((x) => x.toLowerCase());
    const iName = svHead(h, /^subjects?$/);
    if (iName < 0) continue;
    const ix = { att: svHead(h, /^attendance/), ia1: svHead(h, /^ia-?\s*1$/), ia2: svHead(h, /^ia-?\s*2$/), ia: svHead(h, /^internal assessment/), cia: svHead(h, /^cia\b/), total: svHead(h, /^total/) };
    const maxOf = (i, dflt) => { const m = i >= 0 ? /out of\s*(\d+)/.exec(h[i]) : null; return m ? Number(m[1]) : dflt; };
    const shape = ix.ia1 >= 0 || ix.ia2 >= 0 ? 'full' : ix.cia >= 0 || ix.total >= 0 ? 'labs' : 'subject';
    for (const r of t.rows) {
      if (r.cells.length !== h.length) continue;
      const cell = (i) => (i >= 0 ? r.cells[i] : null);
      const get = (i) => (i >= 0 ? svNum(r.cells[i]) : null);
      const shown = (i) => (i >= 0 ? svShown(r.cells[i]) : null);
      const ia1 = get(ix.ia1), ia2 = get(ix.ia2), iaPage = get(ix.ia), iaCalc = svIaTotal(ia1, ia2);
      // text that is neither a number nor a dash is kept as printed, never turned into "not published"
      const odd = {}; for (const k of ['att', 'ia1', 'ia2', 'ia', 'cia', 'total']) { const c = cell(ix[k]); if (c !== null && svNum(c) === null && !svIsDash(c)) odd[k] = c; }
      rows.push({
        name: r.cells[iName], shape, hasAtt: ix.att >= 0, att: get(ix.att), ia1, ia2, iaPage, iaCalc,
        ia20: Number.isFinite(iaPage) ? iaPage : iaCalc, iaMax: maxOf(ix.ia, 20),
        iaDiffers: Number.isFinite(iaPage) && Number.isFinite(iaCalc) && Math.abs(iaPage - iaCalc) >= 0.01,
        shown: { att: shown(ix.att), ia1: shown(ix.ia1), ia2: shown(ix.ia2), ia: shown(ix.ia), cia: shown(ix.cia), total: shown(ix.total) },
        cia: get(ix.cia), ciaMax: maxOf(ix.cia, null), total: get(ix.total), totalMax: maxOf(ix.total, null), odd,
      });
    }
  }
  return rows;
}

/** A one-row summary table. Values are read only when the row's cells map onto the headers by position; otherwise nothing is guessed. */
function svParsePerf(t) {
  if (!t || !t.rows.length) return null;
  const h = t.heads.map((x) => x.toLowerCase()), cells = svRowGrid(t, t.rows[0]);
  if (!cells) return { complete: false, values: {}, cells: t.rows[0].cells.length, heads: h.length }; // e.g. a missing SGPA cell: cannot tell which one
  const val = (re) => { const i = svHead(h, re); return i < 0 ? null : svNum(cells[i]); };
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
        const g = svRowGrid(t, r);
        if (!g) { courses.push({ unreadable: true, code: '', title: '', gp: null, grade: '', credits: null, cp: null }); continue; } // cells cannot be tied to headers with certainty
        courses.push({ code: g[ix.code], title: ix.title >= 0 ? g[ix.title] : '', gp: svNum(g[ix.gp]), grade: ix.grade >= 0 ? g[ix.grade] : '', credits: svNum(g[ix.cr]), cp: ix.cp >= 0 ? svNum(g[ix.cp]) : null });
      }
    } else if (/^current semester performance/.test(h[0] || '')) current = svParsePerf(t);
    else if (/^progressive performance/.test(h[0] || '')) progressive = svParsePerf(t);
  }
  const published = (p, key) => !!(p && p.complete && Number.isFinite(p.values[key]) && p.values[key] >= 0 && p.values[key] <= 10); // a grade average outside 0-10 is not a grade average
  return { courses, current, progressive, sgpaPublished: published(current, 'sgpa'), cgpaPublished: published(progressive, 'cgpa') };
}
