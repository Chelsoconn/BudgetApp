import { useState, useMemo, useCallback, useRef, useEffect } from 'react';

// Anchor: March 26 2026 = start of a work hitch
// Pattern: 14 days work, 7 days home (21-day cycle)
const ANCHOR = new Date(2026, 2, 26); // Mar 26 2026
const WORK_DAYS = 14;
const HOME_DAYS = 7;
const CYCLE = WORK_DAYS + HOME_DAYS;

// Events: key = 'YYYY-M-D', value = { kids: 'off'|'early'|null, chelsea: bool }
const EVENTS = {};
function key(y, m, d) { return `${y}-${m}-${d}`; }
function ensure(y, m, d) { const k = key(y,m,d); if (!EVENTS[k]) EVENTS[k] = { kids: null, chelsea: false }; return EVENTS[k]; }
function addOff(y, m, d) { ensure(y,m,d).kids = 'off'; }
function addEarly(y, m, d) { ensure(y,m,d).kids = 'early'; }
function addChelsea(y, m, d) { ensure(y,m,d).chelsea = true; }

// Days off
addOff(2025, 8, 1);   // Labor Day
addOff(2025, 9, 10);  // Student/Staff Holiday
addOff(2025, 9, 13);  // Prof Dev/Student Holiday
for (let d = 24; d <= 28; d++) addOff(2025, 10, d); // Thanksgiving
for (let d = 22; d <= 31; d++) addOff(2025, 11, d); // Winter Break
addOff(2026, 0, 1);   // Winter Break
addOff(2026, 0, 2);   // Winter Break
for (let d = 5; d <= 7; d++) addOff(2026, 0, d); // Prof Dev
addOff(2026, 1, 13);  // Student/Staff Holiday
addOff(2026, 1, 16);  // Prof Dev/Student Holiday
for (let d = 16; d <= 20; d++) addOff(2026, 2, d); // Spring Break
addOff(2026, 2, 23);  // Prof Dev/Student Holiday
addOff(2026, 4, 25);  // Memorial Day

// Early release days (2025-2026)
addEarly(2025, 7, 13);  // Aug 13
addEarly(2025, 8, 22);  // Sep 22
addEarly(2025, 9, 22);  // Oct 22
addEarly(2025, 11, 19); // Dec 19
addEarly(2026, 1, 12);  // Feb 12
addEarly(2026, 2, 13);  // Mar 13
addOff(2026, 3, 3);     // Apr 3 - Student/Staff Holiday
addEarly(2026, 4, 22);  // May 22 (last day)

// Summer 2026 (May 23 – Aug 11)
for (let d = 23; d <= 31; d++) addOff(2026, 4, d); // rest of May
for (let d = 1; d <= 30; d++) addOff(2026, 5, d);  // June
for (let d = 1; d <= 31; d++) addOff(2026, 6, d);  // July
for (let d = 1; d <= 11; d++) addOff(2026, 7, d);  // Aug 1-11

// ── 2026-2027 Lake Travis ISD ──
// Days off
addOff(2026, 8, 7);   // Labor Day
addOff(2026, 8, 21);  // Yom Kippur / Student Holiday
addOff(2026, 9, 9);   // Student Holiday (conferences)
addOff(2026, 9, 12);  // Columbus Day
addOff(2026, 9, 30);  // Student Holiday / Staff PD
addOff(2026, 10, 2);  // Student Holiday (conferences)
for (let d = 23; d <= 27; d++) addOff(2026, 10, d); // Thanksgiving
for (let d = 18; d <= 31; d++) addOff(2026, 11, d); // Winter Break
addOff(2027, 0, 1);   // Winter Break
addOff(2027, 0, 4);   // Student Holiday / Staff Day
addOff(2027, 0, 5);   // Student Holiday / Staff PD
addOff(2027, 0, 18);  // MLK Day
addOff(2027, 1, 11);  // Student Holiday / Staff PD
addOff(2027, 1, 12);  // Student Holiday (conferences)
addOff(2027, 1, 15);  // Presidents' Day
for (let d = 15; d <= 19; d++) addOff(2027, 2, d); // Spring Break
addOff(2027, 2, 26);  // Good Friday
addOff(2027, 3, 23);  // No School
addOff(2027, 3, 26);  // No School
addOff(2027, 4, 31);  // Memorial Day

// Early release days (2026-2027)
addEarly(2027, 4, 27); // May 27 - Last day, early release district-wide

// Summer 2027 (May 28 – Aug 10)
for (let d = 28; d <= 31; d++) addOff(2027, 4, d); // rest of May
for (let d = 1; d <= 30; d++) addOff(2027, 5, d);  // June
for (let d = 1; d <= 31; d++) addOff(2027, 6, d);  // July
for (let d = 1; d <= 10; d++) addOff(2027, 7, d);  // Aug 1-10

// ── 2027-2028 Lake Travis ISD ──
// First day: Aug 11, 2027 — Last day: May 25, 2028
// Days off
addOff(2027, 8, 6);   // Labor Day
addOff(2027, 8, 20);  // Student Holiday / Staff Day
addOff(2027, 9, 8);   // Student Holiday / Staff Day (fall long weekend)
addOff(2027, 9, 11);  // Holiday (fall long weekend)
addOff(2027, 9, 29);  // Student Holiday / Staff Day
addOff(2027, 10, 22); // Thanksgiving break
addOff(2027, 10, 23); // Thanksgiving break
addOff(2027, 10, 24); // Thanksgiving break
addOff(2027, 10, 25); // Thanksgiving break
addOff(2027, 10, 26); // Thanksgiving break
for (let d = 17; d <= 31; d++) addOff(2027, 11, d); // Winter Break
for (let d = 1; d <= 4; d++) addOff(2028, 0, d); // Winter Break (Jan 1-4)
addOff(2028, 0, 17);  // MLK Day
addOff(2028, 1, 17);  // Student Holiday / Staff Day
addOff(2028, 1, 18);  // Student Holiday / Staff Day
addOff(2028, 1, 21);  // Presidents' Day
addOff(2028, 2, 10);  // Student Holiday / Staff Day
for (let d = 13; d <= 17; d++) addOff(2028, 2, d); // Spring Break
addOff(2028, 3, 14);  // Holiday (April break)
addOff(2028, 3, 17);  // Holiday (April break)

// Early release days (2027-2028)
addEarly(2028, 4, 25); // May 25 - Districtwide ER / Last day of school

// Summer 2028 (May 26 – Jul 31)
for (let d = 26; d <= 31; d++) addOff(2028, 4, d); // rest of May
for (let d = 1; d <= 30; d++) addOff(2028, 5, d);  // June
for (let d = 1; d <= 31; d++) addOff(2028, 6, d);  // July

// ── Chelsea's days off ──
// 2025
addChelsea(2025, 0, 1);   // New Year's Day
addChelsea(2025, 0, 20);  // MLK Day
addChelsea(2025, 4, 26);  // Memorial Day
addChelsea(2025, 6, 4);   // Independence Day
addChelsea(2025, 8, 1);   // Labor Day
addChelsea(2025, 10, 27); // Thanksgiving
addChelsea(2025, 11, 25); // Christmas
// 2026
addChelsea(2026, 0, 1);   // New Year's Day
addChelsea(2026, 0, 10);  // Company Holiday
addChelsea(2026, 4, 25);  // Memorial Day
addChelsea(2026, 6, 3);   // Independence Day (observed)
addChelsea(2026, 8, 7);   // Labor Day
addChelsea(2026, 10, 26); // Thanksgiving
addChelsea(2026, 11, 25); // Christmas
// 2027
addChelsea(2027, 0, 1);   // New Year's Day
addChelsea(2027, 0, 10);  // Company Holiday
addChelsea(2027, 4, 31);  // Memorial Day
addChelsea(2027, 6, 5);   // Independence Day (observed)
addChelsea(2027, 8, 6);   // Labor Day
addChelsea(2027, 10, 25); // Thanksgiving
addChelsea(2027, 11, 25); // Christmas (Sat, observed)
// 2028
addChelsea(2028, 0, 10);  // Company Holiday
addChelsea(2028, 4, 29);  // Memorial Day
addChelsea(2028, 6, 4);   // Independence Day
addChelsea(2028, 8, 4);   // Labor Day
addChelsea(2028, 10, 23); // Thanksgiving
addChelsea(2028, 11, 25); // Christmas

function getEvents(date) {
  return EVENTS[key(date.getFullYear(), date.getMonth(), date.getDate())] || null;
}

function getCycleDiff(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const anchor = new Date(ANCHOR.getFullYear(), ANCHOR.getMonth(), ANCHOR.getDate());
  let diff = Math.floor((d - anchor) / 86400000);
  return ((diff % CYCLE) + CYCLE) % CYCLE;
}

function getStatus(date) {
  const diff = getCycleDiff(date);
  if (diff < WORK_DAYS) return 'work';
  return 'home';
}

function getMonthDays(year, month) {
  const first = new Date(year, month, 1);
  const startDay = first.getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  return { startDay, daysInMonth };
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const SHORT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// Compute all weekdays where kids are off/early, Brandon is working, Chelsea is working
function computeSitterDays() {
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(2028, 6, 31);
  const results = [];
  let d = new Date(todayMid);
  while (d <= end) {
    const dow = d.getDay();
    if (dow >= 1 && dow <= 5) {
      const ev = getEvents(d);
      // Skip the Thursday Brandon leaves (diff===0) or comes back (diff===14) — kids don't need care
      const diff = getCycleDiff(d);
      if (diff === 0 || diff === 14) { d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); continue; }
      if (ev && ev.kids && getStatus(d) === 'work' && !ev.chelsea) {
        results.push({
          key: `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
          date: new Date(d),
          type: ev.kids, // 'off' or 'early'
        });
      }
    }
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return results;
}

function Schedule({ sitterCoverage, setSitterCoverage }) {
  // Live-updating current date — refreshes at midnight
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const msUntilMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
    const timer = setTimeout(() => setNow(new Date()), msUntilMidnight + 1000);
    return () => clearTimeout(timer);
  }, [now]);
  const today = now;
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  // Clean up sitter entries for days that have fully passed (2+ days ago)
  useEffect(() => {
    const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const staleKeys = Object.keys(sitterCoverage).filter(k => {
      const parts = k.split('-').map(Number); // YYYY-M-D
      if (parts.length !== 3) return false;
      const d = new Date(parts[0], parts[1], parts[2]);
      return d < cutoff;
    });
    if (staleKeys.length > 0) {
      setSitterCoverage(prev => {
        const next = { ...prev };
        staleKeys.forEach(k => delete next[k]);
        return next;
      });
    }
  }, []);

  const { startDay, daysInMonth } = useMemo(() => getMonthDays(viewYear, viewMonth), [viewYear, viewMonth]);

  const todayStr = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;

  // Current status
  const currentStatus = getStatus(today);

  // Next transition
  const nextTransition = useMemo(() => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    for (let i = 1; i <= 21; i++) {
      const check = new Date(d);
      check.setDate(check.getDate() + i);
      if (getStatus(check) !== currentStatus) {
        return { date: check, status: getStatus(check), daysAway: i };
      }
    }
    return null;
  }, [todayStr]);

  // Count remaining work/home days in current stretch
  const daysLeft = useMemo(() => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let count = 0;
    for (let i = 1; i <= 21; i++) {
      const check = new Date(d);
      check.setDate(check.getDate() + i);
      if (getStatus(check) === currentStatus) count++;
      else break;
    }
    return count + 1; // include today
  }, [todayStr]);

  function prev() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(viewYear - 1); }
    else setViewMonth(viewMonth - 1);
  }
  function next() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(viewYear + 1); }
    else setViewMonth(viewMonth + 1);
  }
  function goToday() {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
  }

  const cells = [];
  // Empty cells before first day
  for (let i = 0; i < startDay; i++) cells.push(<div key={`e${i}`} className="sched-cell empty" />);
  // Day cells
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(viewYear, viewMonth, d);
    const status = getStatus(date);
    const isToday = d === today.getDate() && viewMonth === today.getMonth() && viewYear === today.getFullYear();
    const ev = getEvents(date);
    const symbols = [];
    if (ev?.kids === 'off') symbols.push('🏠');
    if (ev?.kids === 'early') symbols.push('⏰');
    if (ev?.chelsea) symbols.push('⭐');
    cells.push(
      <div key={d} className={`sched-cell ${status}${isToday ? ' today' : ''}`}>
        <span className="sched-day">{d}</span>
        <span className="sched-label">{status === 'work' ? 'Work' : 'Home'}</span>
        {symbols.length > 0 && <span className="sched-symbols">{symbols.join(' ')}</span>}
      </div>
    );
  }

  const sitterDays = useMemo(() => computeSitterDays(), []);
  // Normalize: old boolean values -> { covered, note }
  const getEntry = (dayKey) => {
    const v = sitterCoverage[dayKey];
    if (!v) return { covered: false, note: '' };
    if (typeof v === 'boolean') return { covered: v, note: '' };
    return v;
  };

  const coveredCount = sitterDays.filter(d => getEntry(d.key).covered).length;
  const uncoveredCount = sitterDays.length - coveredCount;

  const [confirmModal, setConfirmModal] = useState(null); // { dayKey, dateLabel, isCovered }

  const requestToggle = useCallback((dayKey, dateLabel) => {
    const entry = sitterCoverage[dayKey];
    const old = !entry ? { covered: false, note: '' } : typeof entry === 'boolean' ? { covered: entry, note: '' } : entry;
    setConfirmModal({ dayKey, dateLabel, isCovered: old.covered });
  }, [sitterCoverage]);

  const confirmToggle = useCallback(() => {
    if (!confirmModal) return;
    setSitterCoverage(prev => {
      const e = prev[confirmModal.dayKey];
      const o = !e ? { covered: false, note: '' } : typeof e === 'boolean' ? { covered: e, note: '' } : e;
      return { ...prev, [confirmModal.dayKey]: { ...o, covered: !o.covered } };
    });
    setConfirmModal(null);
  }, [confirmModal, setSitterCoverage]);

  const updateNote = useCallback((dayKey, note) => {
    setSitterCoverage(prev => {
      const entry = prev[dayKey];
      const old = !entry ? { covered: false, note: '' } : typeof entry === 'boolean' ? { covered: entry, note: '' } : entry;
      return { ...prev, [dayKey]: { ...old, note } };
    });
  }, [setSitterCoverage]);

  // Group sitter days by year > month
  const sitterByYear = useMemo(() => {
    const yearMap = {};
    for (const d of sitterDays) {
      const y = d.date.getFullYear();
      if (!yearMap[y]) yearMap[y] = [];
      yearMap[y].push(d);
    }
    return Object.entries(yearMap).sort((a, b) => a[0] - b[0]).map(([year, days]) => {
      const months = [];
      let cur = null;
      for (const d of days) {
        const label = `${MONTHS[d.date.getMonth()]}`;
        if (!cur || cur.label !== label) { cur = { label, days: [] }; months.push(cur); }
        cur.days.push(d);
      }
      return { year: Number(year), months, days };
    });
  }, [sitterDays]);

  const [selectedSitterYear, setSelectedSitterYear] = useState(() => new Date().getFullYear());

  return (
    <div>
      <div className="page-header">
        <h2>Family Schedule</h2>
        <p className="subtitle">Brandon's 2-on/1-off rotation + kids' &amp; Chelsea's days off</p>
      </div>

      {/* Status cards */}
      <div className="grid-3" style={{ marginBottom: 24 }}>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>Right Now</div>
          <div style={{
            fontSize: 22, fontWeight: 700,
            color: currentStatus === 'work' ? 'var(--danger)' : 'var(--success)',
          }}>
            {currentStatus === 'work' ? 'At Work' : 'Home'}
          </div>
        </div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>Days Left This Hitch</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{daysLeft}</div>
        </div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>
            {nextTransition?.status === 'home' ? 'Comes Home' : 'Goes Back'}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>
            {nextTransition ? `${MONTHS[nextTransition.date.getMonth()]} ${nextTransition.date.getDate()}` : '—'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {nextTransition ? `${nextTransition.daysAway} day${nextTransition.daysAway !== 1 ? 's' : ''} away` : ''}
          </div>
        </div>
      </div>

      {/* Calendar */}
      <div className="card">
        <div className="sched-header">
          <button className="btn btn-ghost" onClick={prev}>&larr;</button>
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center', gap: 8, alignItems: 'center' }}>
            <select
              value={viewMonth}
              onChange={e => setViewMonth(Number(e.target.value))}
              className="sched-select"
            >
              {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
            </select>
            <select
              value={viewYear}
              onChange={e => setViewYear(Number(e.target.value))}
              className="sched-select"
            >
              {Array.from({ length: 5 }, (_, i) => today.getFullYear() - 1 + i).map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <button className="btn btn-ghost" onClick={goToday} style={{ fontSize: 12 }}>Today</button>
          <button className="btn btn-ghost" onClick={next}>&rarr;</button>
        </div>
        <div className="sched-grid">
          {DAYS.map(d => <div key={d} className="sched-day-header">{d}</div>)}
          {cells}
        </div>

        <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 16, fontSize: 13, flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', display: 'inline-block' }} />
            Brandon at Work
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.3)', display: 'inline-block' }} />
            Brandon Home
          </span>
          <span>🏠 Kids Off</span>
          <span>⏰ Early Out</span>
          <span>⭐ Chelsea Off</span>
        </div>
      </div>

      {/* Sitter Coverage Tracker */}
      <div style={{ marginTop: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Sitter Coverage Needed</h3>
            <p className="subtitle" style={{ margin: '4px 0 0' }}>
              Days we're both working and the kids are off.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
            <span style={{ color: 'var(--danger)', fontWeight: 600 }}>{uncoveredCount} need coverage</span>
            <span style={{ color: 'var(--success)', fontWeight: 600 }}>{coveredCount} handled</span>
          </div>
        </div>

        {/* Year selector */}
        <div className="flex gap-2 mb-3">
          {sitterByYear.map(g => {
            const unc = g.days.filter(d => !getEntry(d.key).covered).length;
            return (
              <button
                key={g.year}
                className={`archive-tab${selectedSitterYear === g.year ? ' active' : ''}`}
                onClick={() => setSelectedSitterYear(g.year)}
              >
                {g.year}
                {unc > 0 && <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.8 }}>({unc})</span>}
              </button>
            );
          })}
        </div>

        {/* Months for selected year */}
        {sitterByYear.filter(g => g.year === selectedSitterYear).map(g => (
          <div key={g.year} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {g.months.map(mo => {
              const moUncovered = mo.days.filter(d => !getEntry(d.key).covered).length;
              return (
                <div key={mo.label} className="card" style={{ padding: '12px 16px' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{mo.label}</span>
                    <span style={{ fontWeight: 400, fontSize: 12 }}>
                      {moUncovered > 0 ? `${moUncovered} uncovered` : '✓ all set'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {mo.days.map(d => {
                      const entry = getEntry(d.key);
                      return (
                        <div key={d.key} className={`sitter-item${entry.covered ? ' covered' : ''}`}>
                          <div
                            className="sitter-row"
                            onClick={() => requestToggle(d.key, `${DAYS[d.date.getDay()]} ${SHORT_MONTHS[d.date.getMonth()]} ${d.date.getDate()}`)}
                          >
                            <span className={`sitter-check${entry.covered ? ' checked' : ''}`}>
                              {entry.covered ? '✓' : ''}
                            </span>
                            <span className="sitter-date">
                              {DAYS[d.date.getDay()]} {SHORT_MONTHS[d.date.getMonth()]} {d.date.getDate()}
                            </span>
                            <span className={`sitter-type ${d.type}`}>
                              {d.type === 'early' ? 'Half Day' : 'Full Day'}
                            </span>
                            <span className={`sitter-status ${entry.covered ? 'ok' : 'need'}`}>
                              {entry.covered ? 'Covered' : 'Needs Sitter'}
                            </span>
                          </div>
                          {entry.covered && (
                            <input
                              className="sitter-note"
                              type="text"
                              placeholder="Who's watching? Details..."
                              value={entry.note}
                              onClick={e => e.stopPropagation()}
                              onChange={e => updateNote(d.key, e.target.value)}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Confirm modal */}
      {confirmModal && (
        <div className="modal-overlay" onClick={() => setConfirmModal(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-icon">{confirmModal.isCovered ? '🤔' : '✅'}</div>
            <div className="modal-title">
              {confirmModal.isCovered ? 'Remove coverage?' : 'Mark as covered?'}
            </div>
            <div className="modal-body">
              <strong>{confirmModal.dateLabel}</strong>
              <br />
              {confirmModal.isCovered
                ? 'This will mark the day as needing a sitter again.'
                : 'This will mark the day as handled.'}
            </div>
            <div className="modal-actions">
              <button className="modal-btn no" onClick={() => setConfirmModal(null)}>No</button>
              <button className="modal-btn yes" onClick={confirmToggle}>Yes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Schedule;
