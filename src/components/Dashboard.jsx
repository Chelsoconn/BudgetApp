import { useMemo, useState, useEffect } from 'react';
import { fmt } from '../utils/format';
import { computeAllMonths, computeMonthFinancials, computeCarryover } from '../utils/computeMonth';
import { getBudgetNow } from '../utils/budgetDate';

export default function Dashboard({ bills, debts, months, dashNote, setDashNote, paycheckConfig }) {
  const [editingNote, setEditingNote] = useState(false);
  const [noteInput, setNoteInput] = useState(dashNote || '');

  // Sync noteInput when dashNote loads from DB
  useEffect(() => {
    if (dashNote && !editingNote) setNoteInput(dashNote);
  }, [dashNote]);
  const earnerNames = paycheckConfig?.earnerNames || ['Brandon', 'Chelsea'];
  const e1 = earnerNames[0];
  const e2 = earnerNames[1];
  const totalBills = bills.reduce((s, b) => s + b.amount, 0);

  const allMonths = useMemo(() => computeAllMonths(months, bills), [months, bills]);

  // Current month = based on budget date (switches at 6pm CST on last day)
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const budgetNow = getBudgetNow();
  const realNow = new Date();
  const now = { getMonth: () => budgetNow.month, getFullYear: () => budgetNow.year, getDate: () => realNow.getDate() };
  const curMonthName = monthNames[budgetNow.month];
  const curYear = budgetNow.year;
  const curIdx = months.findIndex((m) => m.year === curYear && m.name === curMonthName);
  if (!months.length) return <div style={{ padding: '2rem', color: 'var(--text-muted)' }}>No month data yet. Add months to get started.</div>;
  const currentMonth = months[curIdx >= 0 ? curIdx : 0];
  const currentCarryover = computeCarryover(months, bills, curIdx >= 0 ? curIdx : 0);
  const currentFin = computeMonthFinancials(currentMonth, bills, currentCarryover);

  // Dynamic year references
  const thisYear = curYear;
  const nextYear = curYear + 1;
  const yearAfter = curYear + 2;

  // End of each year
  const decThisIdx = allMonths.findIndex((m) => m.year === thisYear && m.name === 'December');
  const endOfThisYear = decThisIdx >= 0 ? allMonths[decThisIdx].monthFinal : 0;

  const decNextIdx = allMonths.findIndex((m) => m.year === nextYear && m.name === 'December');
  const endOfNextYear = decNextIdx >= 0 ? allMonths[decNextIdx].monthFinal : 0;

  const decAfterIdx = allMonths.findIndex((m) => m.year === yearAfter && m.name === 'December');
  const endOfYearAfter = decAfterIdx >= 0 ? allMonths[decAfterIdx].monthFinal : 0;

  // Per-year net overage (what each year adds, not cumulative)
  const decPriorIdx = allMonths.findIndex((m) => m.year === thisYear - 1 && m.name === 'December');
  const startOfThisYear = decPriorIdx >= 0 ? allMonths[decPriorIdx].monthFinal : 0;
  const thisYearNet = endOfThisYear - startOfThisYear;
  const nextYearNet = endOfNextYear - endOfThisYear;
  const yearAfterNet = endOfYearAfter - endOfNextYear;

  const currentKey = curYear * 12 + now.getMonth();

  // Savings projection data — only current month and forward
  const savingsData = allMonths
    .filter((m) => {
      const mi = monthNames.indexOf(m.name);
      return m.year * 12 + (mi >= 0 ? mi : 0) >= currentKey;
    })
    .map((m) => ({
      label: `${m.name} ${m.year}`,
      savings: m.monthFinal,
    }));

  return (
    <div>
      <div className="page-header">
        <h2>Dashboard</h2>
        <p>Your financial overview at a glance</p>
      </div>

      {/* Note / Quote */}
      {editingNote ? (
        <div className="dash-note-edit mb-4">
          <textarea
            autoFocus
            value={noteInput}
            onChange={e => setNoteInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const val = noteInput.trim();
                setDashNote(val);
                setEditingNote(false);
              }
              if (e.key === 'Escape') {
                setNoteInput(dashNote || '');
                setEditingNote(false);
              }
            }}
            placeholder="Write a note, quote, or reminder..."
            rows={2}
          />
          <div className="flex gap-2" style={{ marginTop: 8 }}>
            <button className="btn-primary btn-sm" onClick={() => {
              const val = noteInput.trim();
              setDashNote(val);
              setEditingNote(false);
            }}>Save</button>
            <button className="btn-ghost btn-sm" onClick={() => { setNoteInput(dashNote || ''); setEditingNote(false); }}>Cancel</button>
            {dashNote && <button className="btn-ghost btn-sm" style={{ marginLeft: 'auto', color: 'var(--danger)' }} onClick={() => {
              setDashNote(''); setNoteInput(''); setEditingNote(false);
            }}>Delete</button>}
          </div>
        </div>
      ) : dashNote ? (
        <div className="dash-note mb-4" onClick={() => { setNoteInput(dashNote); setEditingNote(true); }}>
          <span className="dash-note-text">{dashNote}</span>
          <span className="dash-note-edit-hint">tap to edit</span>
        </div>
      ) : (
        <div className="dash-note-empty mb-4" onClick={() => setEditingNote(true)}>
          <span>+ Add a note or quote</span>
        </div>
      )}

      {/* Top stats */}
      {(() => {
        // Blended tax rate: Brandon 18.68% on $225k, Chelsea 22.39% on $145k
        const blended = (225000 * 0.1868 + 145000 * 0.2239) / 370000;
        const yearData = [
          [thisYear, endOfThisYear, thisYearNet, Math.max(1, 12 - budgetNow.month)],
          [nextYear, endOfNextYear, nextYearNet, 12],
          [yearAfter, endOfYearAfter, yearAfterNet, 12],
        ];
        return (
      <div className="grid-3 mb-4">
        {yearData.map(([yr, val, yearNet, monthsInYear]) => {
          const avgMonthly = yearNet / monthsInYear;
          const pretaxYearly = (avgMonthly * monthsInYear) / (1 - blended);
          return (
          <div key={yr} className="stat-card" style={{ borderColor: val >= 0 ? 'var(--green)' : 'var(--red)', borderWidth: 1 }}>
            <div className="stat-label">End of {yr}</div>
            <div className={`stat-value ${val >= 0 ? 'text-green' : 'text-red'}`}>{fmt(val)}</div>
            <div className="stat-sub">December {yr} final</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              Pretax {yr}: {fmt(pretaxYearly)} ({fmt(avgMonthly / (1 - blended))}/mo)
            </div>
          </div>
          );
        })}
      </div>
        );
      })()}
      <div className="grid-3 mb-4">
        {[[thisYear, endOfThisYear], [nextYear, endOfNextYear], [yearAfter, endOfYearAfter]].map(([yr, endVal]) => {
          // Total months from now until end of that year (daily precision, min 1)
          const today = new Date();
          const endDate = new Date(yr, 11, 31);
          const daysLeft = Math.max(1, Math.ceil((endDate - today) / (1000 * 60 * 60 * 24)) + 1);
          const monthsLeft = Math.max(1, daysLeft / 30.44);
          const avg = endVal / monthsLeft;
          return (
            <div key={yr} className="stat-card">
              <div className="stat-label">Avg Overage / Month ({yr})</div>
              <div className={`stat-value ${avg >= 0 ? 'text-green' : 'text-red'}`}>
                {fmt(avg)}
              </div>
              <div className="stat-sub">{fmt(endVal)} ÷ {monthsLeft.toFixed(1)} months</div>
            </div>
          );
        })}
      </div>

      {/* Net savings projection */}
      <div className="card mb-4">
        <div className="section-heading">Net Savings Projection</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 500, overflowY: 'auto', paddingRight: 12 }}>
          {savingsData.map((m, i) => {
            const max = Math.max(...savingsData.map((x) => Math.abs(x.savings)), 1);
            const isNeg = m.savings < 0;
            const barPct = Math.min(100, Math.abs(m.savings) / max * 100);
            return (
              <div key={i}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-muted">{m.label}</span>
                  <span className={isNeg ? 'text-red font-semibold' : 'text-green font-semibold'}>
                    {fmt(m.savings)}
                  </span>
                </div>
                <div className="progress-bar">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${barPct}%`,
                      background: isNeg ? 'var(--red)' : 'var(--green)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Monthly Bills + Avg Spending */}
      {(() => {
        const monthNamesArr = ['January','February','March','April','May','June','July','August','September','October','November','December'];
        const excludeLabels = ['house', 'home', 'cc', 'teeth'];
        const rangeMonths = months.filter(m => m.year >= thisYear - 1);
        const totalSpending = rangeMonths.reduce((s, m) => {
          const expenses = (m.expenses ?? []).reduce((s2, e) => s2 + (e.amount ?? 0), 0);
          const adjustments = (m.adjustments ?? []).reduce((s2, a) => {
            const label = (a.label || '').toLowerCase();
            if (excludeLabels.some(ex => label.includes(ex))) return s2;
            return s2 + (a.amount < 0 ? Math.abs(a.amount) : 0);
          }, 0);
          return s + expenses + adjustments;
        }, 0);
        const avgSpending = rangeMonths.length > 0 ? totalSpending / rangeMonths.length : 0;
        return (
          <div className="grid-2 mb-4">
            <div className="stat-card">
              <div className="stat-label">Monthly Bills</div>
              <div className="stat-value">{fmt(totalBills)}</div>
              <div className="stat-sub">{bills.length} recurring expenses</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Avg Monthly Spending</div>
              <div className="stat-value">{fmt(avgSpending)}</div>
              <div className="stat-sub">expenses + adjustments ({rangeMonths.length} months avg)</div>
            </div>
          </div>
        );
      })()}



      {/* Yearly Lifestyle Cost Analysis */}
      {(() => {
        // Sum all expenses from next year's months (bills + spending + extras + adjustments)
        // Excludes only Kelly/Tami/House/CC from the needed amount
        const snapshotYear = nextYear;
        const monthsSnapshot = allMonths.filter(m => m.year === snapshotYear);
        const rawMonthsSnapshot = months.filter(m => m.year === snapshotYear);
        const yearlyExpenses = monthsSnapshot.reduce((s, m) => s + m.totalExpenses, 0);
        // Include negative adjustments as expenses (they reduce surplus),
        // but exclude Kelly/Tami payback
        const yearlyAdjustments = rawMonthsSnapshot.reduce((s, m) => {
          return s + (m.adjustments ?? []).reduce((sum, a) => {
            const label = (a.label || '').toLowerCase();
            if (label.includes('kelly') || label.includes('tami') || label.includes('house') || label === 'cc') return sum;
            // Negative adjustments = money owed (expenses)
            // Positive adjustments = money coming back (not an expense)
            return sum + (a.amount < 0 ? Math.abs(a.amount) : 0);
          }, 0);
        }, 0);
        const yearlyAfterTax = yearlyExpenses + yearlyAdjustments;

        // Gross income: Brandon $225k + Chelsea $145k = $370k
        const grossTotal = 370000;

        // Actual take-home: sum all snapshot year paychecks (already after-tax, includes truck allowance)
        const actualTakeHome = rawMonthsSnapshot.reduce((s, m) =>
          s + m.paychecks.reduce((ps, p) => ps + p.amount, 0), 0);
        const actualMonthly = actualTakeHome / 12;

        // Blended tax rate from individual rates (Brandon 18.68%, Chelsea 22.39%)
        // weighted by gross income share
        const bRate = 0.1868;
        const cRate = 0.2239;
        const blendedTaxRate = (225000 * bRate + 145000 * cRate) / grossTotal;

        // Effective rate including pre-tax deductions (gross vs actual paychecks)
        const effectiveRate = (grossTotal - actualTakeHome) / grossTotal;

        // Gross needed uses blended TAX rate (not the higher effective rate that includes deductions)
        const neededGross = yearlyAfterTax / (1 - blendedTaxRate);

        // Surplus
        const surplusAfterTax = actualTakeHome - yearlyAfterTax;
        const surplusGross = surplusAfterTax / (1 - blendedTaxRate);

        return (
          <div className="card">
            <div className="section-heading">Yearly Lifestyle Cost ({snapshotYear} Snapshot)</div>
            <div className="grid-3 mb-4" style={{ gap: 12 }}>
              <div className="stat-card">
                <div className="stat-label">After-Tax Needed</div>
                <div className="stat-value" style={{ fontSize: 20 }}>{fmt(yearlyAfterTax)}</div>
                <div className="stat-sub">{fmt(yearlyAfterTax / 12)}/mo lifestyle</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Gross Needed</div>
                <div className="stat-value" style={{ fontSize: 20 }}>{fmt(neededGross)}</div>
                <div className="stat-sub">to cover lifestyle pre-tax</div>
              </div>
              <div className="stat-card" style={{ borderColor: grossTotal >= neededGross ? 'var(--green)' : 'var(--red)', borderWidth: 1 }}>
                <div className="stat-label">Gross Income (Actual)</div>
                <div className={`stat-value ${grossTotal >= neededGross ? 'text-green' : 'text-red'}`} style={{ fontSize: 20 }}>{fmt(grossTotal)}</div>
                <div className="stat-sub">{e1}{e2 ? ` + ${e2}` : ''} gross income</div>
              </div>
            </div>

            <div className="divider" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              <div className="flex justify-between">
                <span className="text-muted">Combined gross salary</span>
                <span className="font-semibold">{fmt(grossTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Effective tax rate (incl. pre-tax deductions)</span>
                <span className="font-semibold">{(effectiveRate * 100).toFixed(1)}%</span>
              </div>
              <div className="divider" style={{ margin: '4px 0' }} />
              <div className="flex justify-between">
                <span className="font-bold">Actual take-home ({snapshotYear} paychecks)</span>
                <span className="font-bold text-green">{fmt(actualTakeHome)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Monthly avg (after-tax)</span>
                <span className="font-semibold">{fmt(actualMonthly)}/mo</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Monthly avg (pre-tax)</span>
                <span className="font-semibold">{fmt(grossTotal / 12)}/mo</span>
              </div>
              {/* Per-month paycheck breakdown */}
              <div style={{ marginTop: 4, marginBottom: 4 }}>
                <details>
                  <summary className="text-muted text-xs" style={{ cursor: 'pointer' }}>View monthly paycheck breakdown</summary>
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {(() => {
                      const bRate = 0.1868;
                      const cRate = 0.2239;
                      const monthNamesList = ['January','February','March','April','May','June','July','August','September','October','November','December'];
                      const curMi = now.getMonth();
                      // 12 months starting from current month, spanning years
                      const next12 = Array.from({ length: 12 }, (_, i) => {
                        const mi = (curMi + i) % 12;
                        const yr = curYear + Math.floor((curMi + i) / 12);
                        return months.find(m => m.name === monthNamesList[mi] && m.year === yr);
                      }).filter(Boolean);
                      return next12.map((m, i) => {
                        const bTotal = m.paychecks.filter(p => p.person === e1).reduce((s, p) => s + p.amount, 0);
                        const cTotal = e2 ? m.paychecks.filter(p => p.person === e2).reduce((s, p) => s + p.amount, 0) : 0;
                        const afterTax = bTotal + cTotal;
                        const bGross = bTotal / (1 - bRate);
                        const cGross = cTotal / (1 - cRate);
                        const gross = bGross + cGross;
                        return (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, lineHeight: '18px' }}>
                            <span className="text-muted">{m.name} {m.year}</span>
                            <span style={{ textAlign: 'right' }}>
                              <span style={{ color: 'var(--green)' }}>B: {fmt(bTotal)}</span>
                              {' · '}
                              <span style={{ color: '#818cf8' }}>C: {fmt(cTotal)}</span>
                              {' · '}
                              <span className="font-semibold">{fmt(afterTax)}</span>
                              {' · '}
                              <span className="text-muted">gross: {fmt(gross)}</span>
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </details>
              </div>
              <div className="divider" style={{ margin: '4px 0' }} />
              <div className="flex justify-between">
                <span className="font-bold">Surplus (after-tax)</span>
                <span className={`font-bold ${surplusAfterTax >= 0 ? 'text-green' : 'text-red'}`}>
                  {fmt(surplusAfterTax)}/yr ({fmt(surplusAfterTax / 12)}/mo)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-bold">Surplus (pre-tax)</span>
                <span className={`font-bold ${surplusGross >= 0 ? 'text-green' : 'text-red'}`}>
                  {fmt(surplusGross)}/yr ({fmt(surplusGross / 12)}/mo)
                </span>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
