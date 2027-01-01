import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { fmt, fmtDate } from '../utils/format';
import { computeMonthFinancials, computeCarryover } from '../utils/computeMonth';
import { getBudgetNow } from '../utils/budgetDate';

const toSlug = (m) => `${m.name.toLowerCase()}-${m.year}`;

export default function MonthlyBudget({ bills, months, setMonths, paycheckConfig, standalone }) {
  const { monthSlug } = useParams();
  const navigate = useNavigate();

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const budgetNow = getBudgetNow();
  const now = { getMonth: () => budgetNow.month, getFullYear: () => budgetNow.year };
  const currentKey = now.getFullYear() * 12 + now.getMonth();
  const monthKey = (m) => m.year * 12 + monthNames.indexOf(m.name);

  // When standalone (playground), use internal state instead of URL routing
  const [standaloneIdx, setStandaloneIdx] = useState(() => {
    const curName = monthNames[budgetNow.month];
    const idx = months.findIndex((m) => m.year === budgetNow.year && m.name === curName);
    return idx >= 0 ? idx : 0;
  });

  const selectedIdx = standalone ? standaloneIdx : (() => {
    if (monthSlug) {
      const idx = months.findIndex((m) => toSlug(m) === monthSlug);
      if (idx >= 0) return idx;
    }
    const curName = monthNames[now.getMonth()];
    const idx = months.findIndex((m) => m.year === now.getFullYear() && m.name === curName);
    return idx >= 0 ? idx : 0;
  })();

  const setSelectedIdx = standalone
    ? (i) => setStandaloneIdx(typeof i === 'function' ? i(standaloneIdx) : i)
    : (i) => navigate(`/monthly/${toSlug(months[i])}`, { replace: true });
  const [showArchived, setShowArchived] = useState(false);
  const [showAddPaycheck, setShowAddPaycheck] = useState(false);
  const [showAddAdj, setShowAddAdj] = useState(false);
  const [newPaycheck, setNewPaycheck] = useState(() => ({ date: '', amount: '', person: 'Earner 1', type: 'small' }));
  const [newAdj, setNewAdj] = useState({ label: '', amount: '' });
  const [showAddMonth, setShowAddMonth] = useState(false);
  const [newMonth, setNewMonth] = useState({ name: '', year: '2025' });
  const [editingLabel, setEditingLabel] = useState(null);

  // Evaluate simple math expressions like "10+5+5" or "100-20"
  const evalMath = (str) => {
    if (!str || str === '') return undefined;
    try {
      // Only allow numbers, +, -, *, /, ., spaces, and parens
      const clean = str.replace(/[^0-9+\-*/.() ]/g, '');
      if (!clean) return undefined;
      const result = Function('"use strict"; return (' + clean + ')')();
      return typeof result === 'number' && isFinite(result) ? Math.round(result * 100) / 100 : undefined;
    } catch { return undefined; }
  };

  const month = months[selectedIdx];
  const [bankInput, setBankInput] = useState(String(month?.bankBalance ?? ''));
  const [amexInput, setAmexInput] = useState(String(month?.amexBalance ?? ''));
  const [amexOwedInput, setAmexOwedInput] = useState(String(month?.amexOwed ?? ''));

  // Sync bank/amex inputs when switching months or when data changes (undo)
  useEffect(() => {
    setBankInput(String(month?.bankBalance ?? ''));
    setAmexInput(String(month?.amexBalance ?? ''));
    setAmexOwedInput(String(month?.amexOwed ?? ''));
  }, [selectedIdx, month?.bankBalance, month?.amexBalance, month?.amexOwed]);

  // Auto-fill bank/amex from Plaid and reconcile paychecks for the current month
  const [plaidLinked, setPlaidLinked] = useState({ bank: false, amex: false });
  const [reconciledChecks, setReconciledChecks] = useState([]); // tracks which checks were auto-removed
  useEffect(() => {
    // Skip Plaid integration in standalone/playground mode
    if (standalone) return;
    const curName = monthNames[now.getMonth()];
    const curYear = now.getFullYear();
    // Only auto-fill the current month
    if (month?.name !== curName || month?.year !== curYear) return;

    // Current month never carries over — bank balance already includes prior months
    if (month.carryoverOverride !== 0) {
      setMonths(prev => prev.map((m, i) => i === selectedIdx ? { ...m, carryoverOverride: 0 } : m));
    }

    Promise.all([
      fetch('/api/plaid/balances').then(r => r.json()),
      fetch('/api/plaid/detected-paychecks').then(r => r.json()),
      fetch('/api/plaid/detected-bills').then(r => r.json()),
    ]).then(([balanceData, detectedPaychecks, detectedBills]) => {
      const updates = {};
      const linked = { bank: false, amex: false };

      if (balanceData.bankBalance != null) {
        linked.bank = true;
        updates.bankBalance = balanceData.bankBalance;
      }
      if (balanceData.amexBalance != null) {
        linked.amex = true;
        updates.amexBalance = balanceData.amexBalance;
      }
      if (balanceData.amexOwed != null) {
        updates.amexOwed = balanceData.amexOwed;
      }

      setPlaidLinked(linked);

      // Auto-mark bills as paid or partially paid from Plaid transactions this month
      if (detectedBills.length > 0) {
        const currentPaid = new Set(month.paidBills || []);
        const currentOverrides = { ...(month.billOverrides || {}) };
        let changed = false;

        for (const db of detectedBills) {
          // Filter to only this month's payments
          const thisMonthPayments = db.payments.filter(p => {
            const d = new Date(p.date + 'T00:00:00');
            return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
          });
          if (thisMonthPayments.length === 0) continue;

          if (db.multiPayment) {
            // Multi-payment bill (e.g. Car Insurance): track partial payments
            const totalPaidThisMonth = thisMonthPayments.reduce((s, p) => s + p.amount, 0);
            const remaining = db.billAmount - totalPaidThisMonth;

            if (remaining <= 0) {
              if (!currentPaid.has(db.billId)) {
                currentPaid.add(db.billId);
                changed = true;
              }
              if (currentOverrides[String(db.billId)] !== undefined) {
                delete currentOverrides[String(db.billId)];
                changed = true;
              }
            } else {
              const newOverride = Math.round(remaining * 100) / 100;
              if (currentOverrides[String(db.billId)] !== newOverride) {
                currentOverrides[String(db.billId)] = newOverride;
                changed = true;
              }
            }
          } else {
            // Single payment bill — any payment means fully paid
            if (!currentPaid.has(db.billId)) {
              currentPaid.add(db.billId);
              changed = true;
            }
          }
        }

        if (changed) {
          updates.paidBills = [...currentPaid];
          updates.billOverrides = currentOverrides;
        }
      }

      // Reconcile paychecks: if bank is linked, remove expected checks that already arrived
      if (linked.bank && detectedPaychecks.length > 0) {
        // Filter to only this month's detected paychecks
        const thisMonthDeposits = detectedPaychecks.filter(dp => {
          const d = new Date(dp.date + 'T00:00:00');
          return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
        });

        if (thisMonthDeposits.length > 0) {
          const matched = [];
          const remainingDeposits = [...thisMonthDeposits];
          const remainingChecks = [...(month.paychecks || [])];
          const keptChecks = [];

          for (const check of remainingChecks) {
            // Try to find a matching deposit for this expected check
            const matchIdx = remainingDeposits.findIndex(dep => {
              if (dep.person !== check.person) return false;
              // Match by date proximity: within 3 days of expected date
              if (check.date && dep.date) {
                const expected = new Date(check.date + 'T00:00:00');
                const actual = new Date(dep.date + 'T00:00:00');
                const daysDiff = Math.abs((actual - expected) / 86400000);
                return daysDiff <= 3;
              }
              // If no date on expected check, match by amount proximity (within $50)
              return Math.abs(dep.amount - check.amount) < 50;
            });

            if (matchIdx >= 0) {
              matched.push({ check, deposit: remainingDeposits[matchIdx] });
              remainingDeposits.splice(matchIdx, 1);
            } else {
              keptChecks.push(check);
            }
          }

          if (matched.length > 0) {
            setReconciledChecks(matched);
            updates.paychecks = keptChecks;
          }
        }
      }

      if (Object.keys(updates).length > 0) {
        setMonths(prev => prev.map((m, i) => i === selectedIdx ? { ...m, ...updates } : m));
      }
    }).catch(() => {});
  }, [selectedIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateMonth = (updates) => {
    setMonths(prev => prev.map((m, i) => i === selectedIdx ? { ...m, ...updates } : m));
  };

  // Derive earner names dynamically from config or paycheck data
  const earnerNames = paycheckConfig?.earnerNames || [...new Set(month.paychecks.map(p => p.person).filter(Boolean))];
  const earner1 = earnerNames[0] || 'Earner 1';
  const earner2 = earnerNames[1];
  const earner1Checks = month.paychecks.filter((p) => p.person === earner1 || !p.person);
  const earner2Checks = earner2 ? month.paychecks.filter((p) => p.person === earner2) : [];
  const earner1Income = earner1Checks.reduce((s, p) => s + p.amount, 0);
  const earner2Income = earner2Checks.reduce((s, p) => s + p.amount, 0);

  // Use shared computation for everything financial
  const carryover = computeCarryover(months, bills, selectedIdx);
  const fin = computeMonthFinancials(month, bills, carryover);
  const {
    totalIncome, bankBalance, amexBalance, activeBillsTotal,
    totalExpenses, adjustments, paidBills, billOverrides,
    effectiveCarryover, effectiveIncome, effectiveExpenses,
    totalAvailable, difference, monthFinal,
  } = fin;

  const prevMonth = selectedIdx > 0 ? months[selectedIdx - 1] : null;

  const toggleBillPaid = (id) => {
    const next = new Set(paidBills);
    next.has(id) ? next.delete(id) : next.add(id);
    updateMonth({ paidBills: [...next] });
  };

  const setBillOverride = (id, val) => {
    updateMonth({ billOverrides: { ...billOverrides, [id]: val } });
  };

  const billAmount = (bill) => billOverrides[bill.id] ?? bill.amount;

  // Safe Zone calculation
  const safeZoneBillNames = ['Mortgage', 'CC', 'Brinkley Payment', 'Phones', 'Student Loans', 'Truck', 'Boat', 'Water', 'Trash'];
  const nextMonth = selectedIdx < months.length - 1 ? months[selectedIdx + 1] : null;
  const nextMonthPaidBills = new Set(nextMonth?.paidBills ?? []);
  const nextMonthBillOverrides = nextMonth?.billOverrides ?? {};

  const safeZoneBreakdown = (() => {
    const amexOwed = month.amexOwed ?? 0;
    if (!amexOwed) return null;

    // All paychecks still in the month are "remaining" (user deletes them as received)
    const remainingChecks = month.paychecks
      .reduce((s, p) => s + p.amount, 0);

    let firstBrandonNextMonth = 0;
    if (nextMonth) {
      const brandonNext = nextMonth.paychecks
        .filter(p => p.person === earner1 || !p.person)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (brandonNext.length > 0) firstBrandonNextMonth = brandonNext[0].amount;
    }

    const unpaidSafeZoneBills = bills
      .filter(b => safeZoneBillNames.includes(b.name) && !paidBills.has(b.id));
    const unpaidBillsTotal = unpaidSafeZoneBills
      .reduce((s, b) => s + (billOverrides[b.id] ?? b.amount), 0);

    const nextMonthBills = bills
      .filter(b => (b.name === 'CC' || b.name === 'Gas') && !nextMonthPaidBills.has(b.id));
    const nextMonthBillTotal = nextMonthBills
      .reduce((s, b) => s + (nextMonthBillOverrides[b.id] ?? b.amount), 0);

    const total = Math.round((bankBalance + remainingChecks + firstBrandonNextMonth - amexOwed - unpaidBillsTotal - nextMonthBillTotal) * 100) / 100;

    return {
      bankBalance,
      remainingChecks,
      firstBrandonNextMonth,
      amexOwed,
      unpaidSafeZoneBills: unpaidSafeZoneBills.map(b => ({ name: b.name, amount: billOverrides[b.id] ?? b.amount })),
      unpaidBillsTotal,
      nextMonthBills: nextMonthBills.map(b => ({ name: b.name, amount: nextMonthBillOverrides[b.id] ?? b.amount })),
      nextMonthBillTotal,
      total,
    };
  })();
  const computedSafeZone = safeZoneBreakdown?.total ?? null;

  // Persist computed safe zone to DB (use raw setter to avoid snapshot/race with user edits)
  useEffect(() => {
    if (computedSafeZone !== null && computedSafeZone !== month.safeZone) {
      setMonths(prev => prev.map((m, i) => i === selectedIdx ? { ...m, safeZone: computedSafeZone } : m));
    }
  }, [computedSafeZone]);

  const [billsExpanded, setBillsExpanded] = useState(false);

  const removePaycheck = (idx) => {
    updateMonth({ paychecks: month.paychecks.filter((_, i) => i !== idx) });
  };

  const addPaycheck = () => {
    if (!newPaycheck.amount) return;
    const p = { date: newPaycheck.date, amount: parseFloat(newPaycheck.amount), person: newPaycheck.person, type: newPaycheck.type };
    updateMonth({ paychecks: [...month.paychecks, p] });
    setNewPaycheck({ date: '', amount: '', person: earner1, type: 'small' });
    setShowAddPaycheck(false);
  };

  const removeAdj = (idx) => {
    updateMonth({ adjustments: (month.adjustments ?? []).filter((_, i) => i !== idx) });
  };

  const addAdj = () => {
    if (!newAdj.label || !newAdj.amount) return;
    updateMonth({ adjustments: [...(month.adjustments ?? []), { label: newAdj.label, amount: parseFloat(newAdj.amount) }] });
    setNewAdj({ label: '', amount: '' });
    setShowAddAdj(false);
  };

  const addMonth = () => {
    if (!newMonth.name) return;
    const newId = Math.max(0, ...months.map((m) => m.id)) + 1;
    // Find the most recent month by year/month to carry over balances
    const sorted = [...months].sort((a, b) => monthKey(b) - monthKey(a));
    const prev = sorted[0];
    const carriedBank = prev?.bankBalance;
    const carriedAmex = prev?.amexBalance;
    // Build updated months: clear balances from previous month, add new month with carried values
    const updatedMonths = prev
      ? months.map(m => m.id === prev.id ? { ...m, bankBalance: undefined, amexBalance: undefined } : m)
      : [...months];
    setMonths([...updatedMonths, {
      id: newId, name: newMonth.name, year: parseInt(newMonth.year),
      expenses: [{ label: 'Spending', amount: 2150 }], notes: '',
      paychecks: [], adjustments: [],
      bankBalance: carriedBank, amexBalance: carriedAmex,
    }]);
    setNewMonth({ name: '', year: '2025' });
    setShowAddMonth(false);
    // Navigate to the new month after state updates
    const slug = `${newMonth.name.toLowerCase()}-${newMonth.year}`;
    setTimeout(() => navigate(`/monthly/${slug}`, { replace: true }), 0);
  };

  // Quick-add a standard paycheck using shared config
  const quickAdd = (person, type) => {
    const amount = person === earner2 ? paycheckConfig.chelseaPay : type === 'big' ? paycheckConfig.brandonBig : paycheckConfig.brandonSmall;
    updateMonth({ paychecks: [...month.paychecks, { date: '', amount, person, type }] });
  };

  const typeLabel = (p) => {
    if (earner2 && p.person === earner2) return 'semi-monthly';
    return p.type === 'big' ? 'big' : 'small';
  };

  const typeColor = (p) => {
    if (earner2 && p.person === earner2) return '#818cf8';
    return p.type === 'big' ? 'var(--green)' : 'var(--text-muted)';
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="page-header" style={{ margin: 0 }}>
          <h2>Monthly Budget</h2>
          <p>Track income, expenses, and savings month by month</p>
        </div>
      </div>

      {/* Current / Archived toggle + month selector */}
      {(() => {
        const visibleMonths = showArchived
          ? months.filter((m) => monthKey(m) < currentKey)
          : months.filter((m) => monthKey(m) >= currentKey);
        const years = [...new Set(visibleMonths.map((m) => m.year))].sort();
        const selectedYear = month.year;
        const monthsInYear = visibleMonths.filter((m) => m.year === selectedYear);
        const archivedCount = months.filter((m) => monthKey(m) < currentKey).length;

        return (
          <>
            <div className="flex gap-2 mb-3">
              <button
                className={`archive-tab${!showArchived ? ' active' : ''}`}
                onClick={() => {
                  setShowArchived(false);
                  const curName = monthNames[now.getMonth()];
                  const idx = months.findIndex((m) => m.year === now.getFullYear() && m.name === curName);
                  if (idx >= 0) setSelectedIdx(idx);
                }}
              >
                Current
              </button>
              <button
                className={`archive-tab${showArchived ? ' active' : ''}`}
                onClick={() => {
                  setShowArchived(true);
                  const archived = months.filter((m) => monthKey(m) < currentKey);
                  if (archived.length > 0) setSelectedIdx(months.indexOf(archived[archived.length - 1]));
                }}
              >
                Archived ({archivedCount})
              </button>
            </div>
            <div className="flex items-center gap-3 mb-4" style={{ flexWrap: 'wrap' }}>
              <div className="flex gap-2">
                {years.map((yr) => (
                  <button
                    key={yr}
                    className={`month-tab${selectedYear === yr ? ' active' : ''}`}
                    onClick={() => {
                      const first = visibleMonths.find((m) => m.year === yr);
                      if (first) setSelectedIdx(months.indexOf(first));
                    }}
                  >
                    {yr}
                  </button>
                ))}
              </div>
              <select
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
                style={{ padding: '7px 12px', fontSize: 14, minWidth: 140 }}
              >
                {monthsInYear.map((m) => {
                  const idx = months.indexOf(m);
                  return (
                    <option key={m.id} value={idx}>{m.name}</option>
                  );
                })}
              </select>
            </div>
          </>
        );
      })()}

      {/* Current account balances */}
      <div className="card mb-4" style={{ borderColor: 'var(--accent)', borderWidth: 1 }}>
        <div className="section-heading" style={{ marginBottom: 14 }}>Current Account Balances</div>
        <div className="grid-2">
          <div>
            <div className="form-label mb-1" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Bank Account{plaidLinked.bank && <span style={{ fontSize: 10, background: 'rgba(34,197,94,0.15)', color: '#22c55e', borderRadius: 4, padding: '1px 6px', fontWeight: 700 }}>PLAID</span>}</div>
            <div className="flex items-center gap-2">
              <span className="text-muted">$</span>
              <input
                type="text"
                value={bankInput}
                onChange={(e) => setBankInput(e.target.value)}
                onBlur={() => {
                  const val = evalMath(bankInput);
                  setBankInput(val !== undefined ? String(val) : '');
                  updateMonth({ bankBalance: val });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                style={{ width: '100%' }}
                placeholder="0 (e.g. 1000+500+250)"
              />
            </div>
            <div className="text-xs text-green mt-1">+ added to available funds</div>
          </div>
          <div>
            <div className="form-label mb-1" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>AMEX Balance Owed{plaidLinked.amex && <span style={{ fontSize: 10, background: 'rgba(34,197,94,0.15)', color: '#22c55e', borderRadius: 4, padding: '1px 6px', fontWeight: 700 }}>PLAID</span>}</div>
            <div className="flex items-center gap-2">
              <span className="text-muted">$</span>
              <input
                type="text"
                value={amexInput}
                onChange={(e) => setAmexInput(e.target.value)}
                onBlur={() => {
                  const val = evalMath(amexInput);
                  setAmexInput(val !== undefined ? String(val) : '');
                  updateMonth({ amexBalance: val });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                style={{ width: '100%' }}
                placeholder="0 (e.g. 300+150+75)"
              />
            </div>
            <div className="text-xs text-red mt-1">− subtracted from available funds</div>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <div className="form-label mb-1" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>AMEX Owed (due 7th){plaidLinked.amex && <span style={{ fontSize: 10, background: 'rgba(34,197,94,0.15)', color: '#22c55e', borderRadius: 4, padding: '1px 6px', fontWeight: 700 }}>PLAID</span>}</div>
          <div className="flex items-center gap-2">
            <span className="text-muted">$</span>
            <input
              type="text"
              value={amexOwedInput}
              onChange={(e) => setAmexOwedInput(e.target.value)}
              onBlur={() => {
                const val = evalMath(amexOwedInput);
                setAmexOwedInput(val !== undefined ? String(val) : '');
                updateMonth({ amexOwed: val });
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
              style={{ width: '100%' }}
              placeholder="0"
            />
          </div>
          <div className="text-xs text-muted mt-1">amount due on the 7th of next month</div>
        </div>
        {computedSafeZone !== null && (
          <div style={{ marginTop: 12 }}>
            <div className="form-label mb-1" style={{ display: 'block' }}>Safe Zone</div>
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 6,
                border: `2px solid ${computedSafeZone >= 0 ? 'var(--green, #22c55e)' : 'var(--red, #ef4444)'}`,
                background: 'var(--surface2)',
                fontWeight: 'bold',
                fontSize: '1.1em',
                color: computedSafeZone >= 0 ? 'var(--green, #22c55e)' : 'var(--red, #ef4444)',
              }}
            >
              {fmt(computedSafeZone)}
            </div>
          </div>
        )}
        {(bankBalance > 0 || amexBalance > 0) && (
          <div className="divider" style={{ margin: '12px 0' }} />
        )}
        {(bankBalance > 0 || amexBalance > 0) && (
          <div className="flex justify-between text-sm">
            <span className="text-muted">Net account position</span>
            <span className={`font-bold ${bankBalance - amexBalance >= 0 ? 'text-green' : 'text-red'}`}>
              {fmt(bankBalance - amexBalance)}
            </span>
          </div>
        )}
      </div>

      {reconciledChecks.length > 0 && (
        <div className="card mb-4" style={{ borderColor: '#22c55e', borderWidth: 1, background: 'rgba(34,197,94,0.05)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#22c55e', marginBottom: 8 }}>
            Auto-Reconciled Paychecks (already in bank balance)
          </div>
          {reconciledChecks.map((r, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0', borderBottom: '1px solid rgba(34,197,94,0.1)' }}>
              <span>{r.deposit.person} — {r.deposit.description}</span>
              <span style={{ fontWeight: 600 }}>{fmt(r.deposit.amount)} on {r.deposit.date}</span>
            </div>
          ))}
          <div className="text-xs text-muted" style={{ marginTop: 6 }}>
            These checks were detected in your Navy Federal account and removed from expected paychecks to avoid double-counting.
          </div>
        </div>
      )}

      {month.notes && (
        <div className="note-box mb-4">
          <span style={{ fontWeight: 700 }}>!</span>
          <span>{month.notes}</span>
        </div>
      )}

      <div className="grid-2 mb-4">
        {/* Earner 1's paychecks */}
        <div className="card">
          <div className="flex justify-between items-center mb-3">
            <div className="section-heading" style={{ margin: 0 }}>
              <span style={{ color: 'var(--green)' }}>●</span> {earner1}
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost btn-sm" onClick={() => quickAdd(earner1, 'small')}>+S</button>
              <button className="btn-ghost btn-sm" onClick={() => quickAdd(earner1, 'big')}>+B</button>
            </div>
          </div>

          {earner1Checks.length === 0 && <p className="text-muted text-sm">No paychecks yet</p>}

          {earner1Checks.map((p, i) => {
            const globalIdx = month.paychecks.indexOf(p);
            return (
              <div key={i} className="paycheck-item">
                <div style={{ minWidth: 52, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="badge" style={{
                    background: p.type === 'big' ? 'rgba(16,185,129,0.15)' : 'rgba(136,146,164,0.15)',
                    color: p.type === 'big' ? 'var(--green)' : 'var(--text-muted)',
                  }}>
                    {p.type === 'big' ? 'BIG' : 'small'}
                  </span>
                  {p.hasTruck && <span className="badge" style={{ background: 'rgba(251,191,36,0.15)', color: '#f59e0b', fontSize: 9, padding: '1px 4px' }}>+TRUCK</span>}
                </div>
                <div className="flex-1">
                  <div className="font-semibold">{fmt(p.amount)}</div>
                  {p.date && <div className="text-xs text-muted">{fmtDate(p.date)}</div>}
                </div>
                <input
                  type="number"
                  className="editable-amount"
                  value={p.amount}
                  onChange={(e) => {
                    const updated = [...month.paychecks];
                    updated[globalIdx] = { ...updated[globalIdx], amount: parseFloat(e.target.value) || 0 };
                    updateMonth({ paychecks: updated });
                  }}
                  style={{ width: 88 }}
                />
                <button
                  className="btn-ghost btn-sm"
                  title={p.hasTruck ? 'Remove truck allowance' : 'Add truck allowance'}
                  onClick={() => {
                    const updated = [...month.paychecks];
                    const ta = paycheckConfig.truckAllowance ?? 1400;
                    const base = p.type === 'big' ? (paycheckConfig.brandonBig ?? 4103.11) : (paycheckConfig.brandonSmall ?? 2296.75);
                    if (p.hasTruck) {
                      // Remove truck: set to base amount
                      updated[globalIdx] = { ...updated[globalIdx], amount: base, hasTruck: false };
                    } else {
                      // Add truck: if amount already includes truck, just flag it; otherwise add it
                      const alreadyHasTruck = Math.abs(p.amount - (base + ta)) < 1;
                      updated[globalIdx] = { ...updated[globalIdx], amount: alreadyHasTruck ? p.amount : p.amount + ta, hasTruck: true };
                    }
                    updateMonth({ paychecks: updated });
                  }}
                  style={{ fontSize: 11, padding: '2px 6px', color: p.hasTruck ? '#f59e0b' : 'var(--text-muted)', background: p.hasTruck ? 'rgba(251,191,36,0.15)' : 'transparent' }}
                >
                  {p.hasTruck ? '−T' : '+T'}
                </button>
                <button className="btn-danger btn-sm" onClick={() => removePaycheck(globalIdx)}>✕</button>
              </div>
            );
          })}

          <div className="divider" />
          <div className="flex justify-between font-bold text-sm">
            <span>{earner1} total</span>
            <span className="text-green">{fmt(earner1Income)}</span>
          </div>
        </div>

        {/* Earner 2's paychecks */}
        {earner2 && (
        <div className="card">
          <div className="flex justify-between items-center mb-3">
            <div className="section-heading" style={{ margin: 0 }}>
              <span style={{ color: '#818cf8' }}>●</span> {earner2}
            </div>
            <button className="btn-ghost btn-sm" onClick={() => quickAdd(earner2, 'regular')}>+Check</button>
          </div>

          {earner2Checks.length === 0 && <p className="text-muted text-sm">No paychecks yet</p>}

          {earner2Checks.map((p, i) => {
            const globalIdx = month.paychecks.indexOf(p);
            return (
              <div key={i} className="paycheck-item">
                <div style={{ width: 52 }}>
                  <span className="badge" style={{ background: 'rgba(129,140,248,0.15)', color: '#818cf8' }}>
                    bi
                  </span>
                </div>
                <div className="flex-1">
                  <div className="font-semibold">{fmt(p.amount)}</div>
                  {p.date && <div className="text-xs text-muted">{fmtDate(p.date)}</div>}
                </div>
                <input
                  type="number"
                  className="editable-amount"
                  value={p.amount}
                  onChange={(e) => {
                    const updated = [...month.paychecks];
                    updated[globalIdx] = { ...updated[globalIdx], amount: parseFloat(e.target.value) || 0 };
                    updateMonth({ paychecks: updated });
                  }}
                  style={{ width: 88 }}
                />
                <button className="btn-danger btn-sm" onClick={() => removePaycheck(globalIdx)}>✕</button>
              </div>
            );
          })}

          <div className="divider" />
          <div className="flex justify-between font-bold text-sm">
            <span>{earner2} total</span>
            <span style={{ color: '#818cf8' }}>{fmt(earner2Income)}</span>
          </div>
        </div>
        )}
      </div>

      {/* Custom paycheck modal trigger */}
      <div className="flex justify-end mb-4">
        <button className="btn-ghost btn-sm" onClick={() => setShowAddPaycheck(!showAddPaycheck)}>
          + Custom paycheck
        </button>
      </div>

      {showAddPaycheck && (
        <div className="card mb-4">
          <div className="section-heading" style={{ marginBottom: 12 }}>Add Custom Paycheck</div>
          <div className="flex gap-3" style={{ flexWrap: 'wrap' }}>
            <div className="form-field" style={{ margin: 0 }}>
              <label className="form-label">Person</label>
              <select value={newPaycheck.person} onChange={(e) => setNewPaycheck({ ...newPaycheck, person: e.target.value })}>
                {earnerNames.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="form-field" style={{ margin: 0 }}>
              <label className="form-label">Type</label>
              <select value={newPaycheck.type} onChange={(e) => setNewPaycheck({ ...newPaycheck, type: e.target.value })}>
                {newPaycheck.person === earner1
                  ? <><option value="small">Small</option><option value="big">Big</option></>
                  : <option value="regular">Regular</option>}
              </select>
            </div>
            <div className="form-field" style={{ margin: 0 }}>
              <label className="form-label">Date</label>
              <input type="date" value={newPaycheck.date} onChange={(e) => setNewPaycheck({ ...newPaycheck, date: e.target.value })} />
            </div>
            <div className="form-field" style={{ margin: 0 }}>
              <label className="form-label">Amount</label>
              <input type="number" placeholder="0" value={newPaycheck.amount} onChange={(e) => setNewPaycheck({ ...newPaycheck, amount: e.target.value })} style={{ width: 110 }} autoFocus />
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <button className="btn-primary btn-sm" onClick={addPaycheck}>Add</button>
            <button className="btn-ghost btn-sm" onClick={() => setShowAddPaycheck(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="grid-2 mb-4">
        {/* Expenses */}
        <div className="card">
          <div className="section-heading" style={{ marginBottom: 12 }}>Expenses</div>

          {/* Bills — expandable */}
          <div className="summary-row" style={{ cursor: 'pointer' }} onClick={() => setBillsExpanded((v) => !v)}>
            <span className="text-muted flex items-center gap-2">
              <span style={{ fontSize: 10, display: 'inline-block', transition: 'transform 0.15s', transform: billsExpanded ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
              Fixed Bills
              {paidBills.size > 0 && (
                <span className="badge" style={{ background: 'rgba(16,185,129,0.15)', color: 'var(--green)', marginLeft: 4 }}>
                  {paidBills.size} paid
                </span>
              )}
            </span>
            <span className="font-semibold">{fmt(activeBillsTotal)}</span>
          </div>

          {billsExpanded && (
            <div style={{ marginBottom: 8 }}>
              {bills.map((bill) => {
                const paid = paidBills.has(bill.id);
                const overridden = billOverrides[bill.id] !== undefined;
                const amount = billAmount(bill);
                return (
                  <div
                    key={bill.id}
                    className="flex items-center gap-2"
                    style={{ padding: '6px 0 6px 20px', borderBottom: '1px solid var(--border)', opacity: paid ? 0.4 : 1 }}
                  >
                    {/* Paid checkbox */}
                    <button
                      onClick={() => toggleBillPaid(bill.id)}
                      title={paid ? 'Mark unpaid' : 'Mark paid'}
                      style={{
                        width: 18, height: 18, borderRadius: 4, border: `2px solid ${paid ? 'var(--green)' : 'var(--border)'}`,
                        background: paid ? 'var(--green)' : 'transparent', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0,
                        color: 'white', fontSize: 11, fontWeight: 700,
                      }}
                    >
                      {paid ? '✓' : ''}
                    </button>

                    {/* Bill name */}
                    <span className="text-sm flex-1" style={{ textDecoration: paid ? 'line-through' : 'none' }}>
                      {bill.name}
                      {overridden && !paid && (
                        <span className="text-xs text-muted" style={{ marginLeft: 6 }}>
                          (was {fmt(bill.amount)})
                        </span>
                      )}
                    </span>

                    {/* Editable amount */}
                    <input
                      type="number"
                      className="editable-amount"
                      value={amount}
                      disabled={paid}
                      onChange={(e) => setBillOverride(bill.id, parseFloat(e.target.value) || 0)}
                      onFocus={(e) => e.target.select()}
                      style={{ width: 80, opacity: paid ? 0.4 : 1 }}
                    />

                    {/* Reset to template */}
                    {overridden && !paid && (
                      <button
                        className="btn-ghost btn-sm"
                        title="Reset to template amount"
                        onClick={() => {
                          const next = { ...billOverrides };
                          delete next[bill.id];
                          updateMonth({ billOverrides: next });
                        }}
                        style={{ padding: '2px 6px', fontSize: 11 }}
                      >
                        ↺
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Editable expense lines */}
          {(month.expenses ?? []).map((exp, i) => (
            <div key={i} className="summary-row">
              {editingLabel === i ? (
                <input
                  autoFocus
                  type="text"
                  defaultValue={exp.label}
                  onBlur={(e) => {
                    const updated = [...(month.expenses ?? [])];
                    updated[i] = { ...updated[i], label: e.target.value.trim() || 'Expense' };
                    updateMonth({ expenses: updated });
                    setEditingLabel(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.target.blur();
                    if (e.key === 'Escape') setEditingLabel(null);
                  }}
                  style={{ fontSize: 13, color: 'var(--text-muted)', background: 'transparent', border: 'none', borderBottom: '1px solid var(--border)', outline: 'none', width: 140 }}
                />
              ) : (
                <span
                  className="text-muted"
                  title="Click to rename"
                  onClick={() => setEditingLabel(i)}
                  style={{ cursor: 'text', borderBottom: '1px dashed transparent' }}
                  onMouseEnter={e => e.target.style.borderBottomColor = 'var(--border)'}
                  onMouseLeave={e => e.target.style.borderBottomColor = 'transparent'}
                >{exp.label}</span>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  className="editable-amount"
                  value={exp.amount}
                  onChange={(e) => {
                    const updated = [...(month.expenses ?? [])];
                    updated[i] = { ...updated[i], amount: parseFloat(e.target.value) || 0 };
                    updateMonth({ expenses: updated });
                  }}
                />
                <button
                  className="btn-danger btn-sm"
                  onClick={() => {
                    const updated = (month.expenses ?? []).filter((_, j) => j !== i);
                    updateMonth({ expenses: updated });
                  }}
                >✕</button>
              </div>
            </div>
          ))}

          {/* Add expense button */}
          <div style={{ padding: '6px 0' }}>
            <button
              className="btn-ghost btn-sm"
              onClick={() => {
                const updated = [...(month.expenses ?? []), { label: 'New Expense', amount: 0 }];
                updateMonth({ expenses: updated });
              }}
            >+ Add Expense</button>
          </div>

          <div className="divider" />
          <div className="flex justify-between font-bold">
            <span>Total Expenses</span>
            <span className="text-red">{fmt(totalExpenses)}</span>
          </div>
        </div>

        {/* Summary */}
        <div className="flex flex-col gap-3">
          {effectiveCarryover !== 0 && (
            <div className="stat-card" style={{ borderColor: effectiveCarryover >= 0 ? 'var(--green)' : 'var(--red)', borderWidth: 1 }}>
              <div className="stat-label">Carried from {prevMonth?.name ?? 'prior months'}</div>
              <div className={`stat-value ${effectiveCarryover >= 0 ? 'text-green' : 'text-red'}`}>{fmt(effectiveCarryover)}</div>
              <div className="stat-sub">rolled into this month{month.carryoverOverride !== undefined ? ' (manual)' : ''}</div>
            </div>
          )}
          <div className="stat-card">
            <div className="stat-label">Total Available</div>
            <div className="stat-value text-green">{fmt(totalAvailable)}</div>
            <div className="stat-sub">
              {fmt(effectiveIncome)} income
              {effectiveCarryover !== 0 && <> {effectiveCarryover >= 0 ? '+' : '−'} {fmt(Math.abs(effectiveCarryover))} carried</>}
              {bankBalance > 0 && <> + {fmt(bankBalance)} bank</>}
              {amexBalance > 0 && <> − {fmt(amexBalance)} AMEX</>}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">After Expenses</div>
            <div className={`stat-value ${difference >= 0 ? 'text-green' : 'text-red'}`}>{fmt(difference)}</div>
            <div className="stat-sub">available − {fmt(effectiveExpenses)} expenses</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">{month.name} Final</div>
            <div className={`stat-value ${monthFinal >= 0 ? 'text-green' : 'text-red'}`}>{fmt(monthFinal)}</div>
            <div className="stat-sub">after expenses + adjustments</div>
          </div>
        </div>
      </div>

      {/* Adjustments */}
      <div className="card mb-4">
        <div className="flex justify-between items-center mb-3">
          <div className="section-heading" style={{ margin: 0 }}>One-Time Adjustments</div>
          <button className="btn-ghost btn-sm" onClick={() => setShowAddAdj(!showAddAdj)}>+ Add</button>
        </div>
        {(month.adjustments ?? []).length === 0 && <p className="text-muted text-sm">No adjustments this month</p>}
        {(month.adjustments ?? []).map((a, i) => (
          <div key={i} className="summary-row">
            <input
              type="text"
              value={a.label}
              onChange={(e) => {
                const updated = [...(month.adjustments ?? [])];
                updated[i] = { ...updated[i], label: e.target.value };
                updateMonth({ adjustments: updated });
              }}
              style={{ flex: 1, border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: 13, padding: '2px 0' }}
            />
            <div className="flex items-center gap-3">
              <input
                type="number"
                className="editable-amount"
                value={a.amount}
                onChange={(e) => {
                  const updated = [...(month.adjustments ?? [])];
                  updated[i] = { ...updated[i], amount: parseFloat(e.target.value) || 0 };
                  updateMonth({ adjustments: updated });
                }}
                style={{ width: 88, color: a.amount >= 0 ? 'var(--green)' : 'var(--red)' }}
              />
              <button className="btn-danger btn-sm" onClick={() => removeAdj(i)}>✕</button>
            </div>
          </div>
        ))}
        {showAddAdj && (
          <div className="card-sm mt-3">
            <div className="flex gap-2 mb-2">
              <input type="text" placeholder="Description" value={newAdj.label} onChange={(e) => setNewAdj({ ...newAdj, label: e.target.value })} style={{ flex: 1 }} autoFocus />
              <input type="number" placeholder="Amount (neg = expense)" value={newAdj.amount} onChange={(e) => setNewAdj({ ...newAdj, amount: e.target.value })} style={{ width: 200 }} />
            </div>
            <div className="flex gap-2">
              <button className="btn-primary btn-sm" onClick={addAdj}>Add</button>
              <button className="btn-ghost btn-sm" onClick={() => setShowAddAdj(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {/* Final total */}
      <div className="card mb-4" style={{ borderColor: monthFinal >= 0 ? 'var(--green)' : 'var(--red)' }}>
        <div className="section-label mb-3">{month.name} Final</div>

        {/* Carryover — editable override */}
        {(carryover !== 0 || month.carryoverOverride !== undefined) && (
          <div className="summary-row">
            <span className="text-muted flex items-center gap-2">
              ↩ Carried from {prevMonth?.name ?? 'prior'}
              {month.carryoverOverride !== undefined && (
                <button className="btn-danger btn-sm" title="Reset to calculated" onClick={() => {
                  const next = { ...month };
                  delete next.carryoverOverride;
                  setMonths(months.map((m, i) => i === selectedIdx ? next : m));
                }}>↺</button>
              )}
            </span>
            <input
              type="number"
              className="editable-amount"
              value={month.carryoverOverride ?? carryover}
              onChange={(e) => updateMonth({ carryoverOverride: parseFloat(e.target.value) || 0 })}
              style={{ width: 100 }}
            />
          </div>
        )}

        {/* Income — editable override */}
        <div className="summary-row">
          <span className="text-muted flex items-center gap-2">
            Income
            {month.incomeOverride !== undefined && (
              <button className="btn-danger btn-sm" title="Reset to calculated" onClick={() => {
                const next = { ...month };
                delete next.incomeOverride;
                setMonths(months.map((m, i) => i === selectedIdx ? next : m));
              }}>↺</button>
            )}
          </span>
          <input
            type="number"
            className="editable-amount"
            value={month.incomeOverride ?? totalIncome}
            onChange={(e) => updateMonth({ incomeOverride: parseFloat(e.target.value) || 0 })}
            style={{ width: 100 }}
          />
        </div>

        {/* Bank Account */}
        {(bankBalance !== 0 || month.bankBalance !== undefined) && (
          <div className="summary-row">
            <span className="text-muted">Bank Account</span>
            <input
              type="number"
              className="editable-amount"
              value={month.bankBalance ?? ''}
              onChange={(e) => updateMonth({ bankBalance: e.target.value === '' ? undefined : parseFloat(e.target.value) || 0 })}
              style={{ width: 100 }}
            />
          </div>
        )}

        {/* AMEX Balance */}
        {(amexBalance !== 0 || month.amexBalance !== undefined) && (
          <div className="summary-row">
            <span className="text-muted">AMEX Balance</span>
            <input
              type="number"
              className="editable-amount"
              value={month.amexBalance ?? ''}
              onChange={(e) => updateMonth({ amexBalance: e.target.value === '' ? undefined : parseFloat(e.target.value) || 0 })}
              style={{ width: 100 }}
            />
          </div>
        )}

        {/* AMEX Owed */}
        {(month.amexOwed !== undefined && month.amexOwed !== null) && (
          <div className="summary-row">
            <span className="text-muted">AMEX Owed (7th)</span>
            <input
              type="number"
              className="editable-amount"
              value={month.amexOwed ?? ''}
              onChange={(e) => updateMonth({ amexOwed: e.target.value === '' ? undefined : parseFloat(e.target.value) || 0 })}
              style={{ width: 100 }}
            />
          </div>
        )}

        {/* Bills + Expenses — editable override */}
        <div className="summary-row">
          <span className="text-muted flex items-center gap-2">
            Bills{paidBills.size > 0 ? ` (${bills.length - paidBills.size}/${bills.length})` : ''} + Expenses
            {month.expensesOverride !== undefined && (
              <button className="btn-danger btn-sm" title="Reset to calculated" onClick={() => {
                const next = { ...month };
                delete next.expensesOverride;
                setMonths(months.map((m, i) => i === selectedIdx ? next : m));
              }}>↺</button>
            )}
          </span>
          <input
            type="number"
            className="editable-amount"
            value={month.expensesOverride ?? totalExpenses}
            onChange={(e) => updateMonth({ expensesOverride: parseFloat(e.target.value) || 0 })}
            style={{ width: 100 }}
          />
        </div>

        {/* Adjustments — editable + deletable */}
        {(month.adjustments ?? []).map((a, i) => (
          <div key={i} className="summary-row">
            <span className="text-muted">{a.label}</span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                className="editable-amount"
                value={a.amount}
                onChange={(e) => {
                  const updated = [...(month.adjustments ?? [])];
                  updated[i] = { ...updated[i], amount: parseFloat(e.target.value) || 0 };
                  updateMonth({ adjustments: updated });
                }}
                style={{ width: 100 }}
              />
              <button className="btn-danger btn-sm" onClick={() => removeAdj(i)}>✕</button>
            </div>
          </div>
        ))}

        <div className="divider" />
        <div className="flex justify-between items-center">
          <span className="font-bold" style={{ fontSize: 16 }}>Final</span>
          <span className="font-bold" style={{ fontSize: 28, letterSpacing: '-1px', color: monthFinal >= 0 ? 'var(--green)' : 'var(--red)' }}>
            {fmt(monthFinal)}
          </span>
        </div>
        {selectedIdx < months.length - 1 && (
          <div className="text-xs text-muted mt-2" style={{ textAlign: 'right' }}>
            ↪ rolls into {months[selectedIdx + 1].name}
          </div>
        )}
      </div>

      {/* Notes */}
      <div className="card">
        <div className="section-heading" style={{ marginBottom: 10 }}>Notes</div>
        <textarea value={month.notes ?? ''} onChange={(e) => updateMonth({ notes: e.target.value })} placeholder="Add notes for this month..." style={{ width: '100%', minHeight: 80, resize: 'vertical' }} />
      </div>

      {/* Add Month Modal */}
      {showAddMonth && (
        <div className="modal-overlay" onClick={() => setShowAddMonth(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Add Month</h3>
            <div className="form-field">
              <label className="form-label">Month Name</label>
              <input type="text" placeholder="e.g. October" value={newMonth.name} onChange={(e) => setNewMonth({ ...newMonth, name: e.target.value })} autoFocus />
            </div>
            <div className="form-field">
              <label className="form-label">Year</label>
              <input type="number" value={newMonth.year} onChange={(e) => setNewMonth({ ...newMonth, year: e.target.value })} />
            </div>
            <div className="flex gap-2 justify-end mt-4">
              <button className="btn-ghost" onClick={() => setShowAddMonth(false)}>Cancel</button>
              <button className="btn-primary" onClick={addMonth}>Add Month</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
