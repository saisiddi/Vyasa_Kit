// badge.js — pure toolbar badge/tooltip/icon state. Loaded after shared.js (background worker and tests).
const SV_BADGE_STALE_MS = 3 * 24 * 60 * 60 * 1000;
const SV_BADGE_COLORS = { unknown: '#75757d', below: '#E24B4A', edge: '#E5A12A', safe: '#1D9E75' };

// A filtered portal view (`view`) never changes the badge: it always reflects the last full read.
function svBadgeState(data, view, now = Date.now()) {
  const mk = (state, text, title) => ({ text, color: SV_BADGE_COLORS[state], state, title, iconKey: state });
  const subs = svSanitize(data && data.subjects);
  const at = data && data.scrapedAt;
  if (!subs.length || !Number.isFinite(at) || now - at > SV_BADGE_STALE_MS) {
    return mk('unknown', '?', ['No recent attendance', 'Open My Attendance to update'].join('\n'));
  }
  const rows = subs.map((s) => ({ s, st: svStats(s.present, s.total), nx: svNext(s.present, s.total, s.weight), abbr: svAbbr(s) }));
  const updated = `Updated ${svDay(at, now)}`;
  const below = rows.filter((r) => r.st.needToAttend > 0).sort((a, b) => b.st.needToAttend - a.st.needToAttend);
  if (below.length) {
    const worst = below[0], closest = below[below.length - 1];
    const need = (r) => `${r.abbr} needs ${r.st.needToAttend} more`;
    const lines = [`${below.length} subject${below.length === 1 ? '' : 's'} below ${MIN_PERCENT}%`, need(worst)];
    if (closest !== worst) lines.push(`Closest to safe: ${need(closest)}`);
    return mk('below', String(below.length), [...lines, updated].join('\n'));
  }
  const edge = rows.filter((r) => r.nx.dropsBelow);
  if (edge.length) {
    return mk('edge', '!', [`One miss away: ${edge.map((r) => r.abbr).join(', ')}`, `${edge[0].abbr} can skip ${edge[0].st.canBunk}`, updated].join('\n'));
  }
  const tight = rows.reduce((a, b) => (b.st.canBunk < a.st.canBunk ? b : a));
  return mk('safe', `+${tight.st.canBunk}`, ['All subjects safe', `${tight.abbr} can skip ${tight.st.canBunk}`, updated].join('\n'));
}

function svDay(ts, now) {
  const d = new Date(ts), n = new Date(now), y = new Date(now);
  y.setDate(n.getDate() - 1);
  if (d.toDateString() === n.toDateString()) return 'today';
  if (d.toDateString() === y.toDateString()) return 'yesterday';
  return svWhen(ts, now);
}
