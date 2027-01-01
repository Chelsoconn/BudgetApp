import { fmt } from '../utils/format';

// Earner 1's cycle: Small, Big, Small (repeating weekly)
const CYCLE = ['small', 'big', 'small'];

export default function SalaryCalc({ paycheckConfig, setPaycheckConfig, months, setMonths }) {
  const earnerNames = paycheckConfig.earnerNames || ['Earner 1', 'Earner 2'];
  const e1 = earnerNames[0];
  const e2 = earnerNames[1];
  const bSmall = paycheckConfig.brandonSmall;
  const bBig = paycheckConfig.brandonBig;
  const chelsea = paycheckConfig.chelseaPay;
  const truck = paycheckConfig.truckAllowance ?? 1400;

  // Update a paycheck config value and propagate to all matching paychecks in months
  const updateAmount = (key, val) => {
    const n = parseFloat(val) || 0;
    const prev = paycheckConfig[key];
    setPaycheckConfig({ ...paycheckConfig, [key]: n });

    // Update matching paychecks in all months
    setMonths(months.map((m) => {
      let paychecks = m.paychecks.map((p) => {
        if (key === 'brandonSmall' && p.person === e1 && p.type === 'small' && p.amount === prev) {
          return { ...p, amount: n };
        }
        if (key === 'brandonBig' && p.person === e1 && p.type === 'big' && p.amount === prev) {
          return { ...p, amount: n };
        }
        if (key === 'chelseaPay' && p.person === e2 && p.amount === prev) {
          return { ...p, amount: n };
        }
        if (key === 'truckAllowance' && p.hasTruck) {
          return { ...p, amount: p.amount - (prev ?? 1400) + n };
        }
        return p;
      });
      // flag the first earner1 paycheck for truck allowance
      if (key === 'truckAllowance' && !paychecks.some(p => p.hasTruck)) {
        const firstE1Idx = paychecks.findIndex(p => p.person === e1);
        if (firstE1Idx >= 0) {
          paychecks = paychecks.map((pp, i) =>
            i === firstE1Idx ? { ...pp, amount: pp.amount - (prev ?? 1400) + n, hasTruck: true } : pp
          );
        }
      }
      return { ...m, paychecks };
    }));
  };

  // Typical month scenarios
  const scenarios = [
    { label: '4 Fri: S, B, S, S', e1Checks: [bSmall, bBig, bSmall, bSmall], e2Count: 2 },
    { label: '4 Fri: S, S, B, S', e1Checks: [bSmall, bSmall, bBig, bSmall], e2Count: 2 },
    { label: '4 Fri: B, S, S, B', e1Checks: [bBig, bSmall, bSmall, bBig], e2Count: 2 },
    { label: '5 Fri: S, B, S, S, B', e1Checks: [bSmall, bBig, bSmall, bSmall, bBig], e2Count: 2 },
    { label: '5 Fri: S, S, B, S, S', e1Checks: [bSmall, bSmall, bBig, bSmall, bSmall], e2Count: 2 },
    { label: '5 Fri: B, S, S, B, S', e1Checks: [bBig, bSmall, bSmall, bBig, bSmall], e2Count: 2 },
  ];

  // Actual annual from next year of paycheck data
  const now = new Date();
  const snapshotYr = now.getFullYear() + 1;
  const fullYear = months.filter(m => m.year === snapshotYr);
  const annualE1 = fullYear.reduce((s, m) => s + m.paychecks.filter(p => p.person === e1).reduce((s2, p) => s2 + p.amount, 0), 0);
  const annualE2 = fullYear.reduce((s, m) => s + m.paychecks.filter(p => p.person === e2).reduce((s2, p) => s2 + p.amount, 0), 0);
  const annualCombined = annualE1 + annualE2;
  const monthlyAvgE1 = annualE1 / 12;
  const monthlyAvgE2 = annualE2 / 12;
  const monthlyAvgCombined = annualCombined / 12;

  return (
    <div>
      <div className="page-header">
        <h2>Paycheck Overview</h2>
        <p>After-tax take-home amounts — changes here update all months automatically</p>
      </div>

      {/* Paycheck inputs */}
      <div className="grid-4 mb-4">
        <div className="card">
          <div className="section-heading">
            <span style={{ color: 'var(--green)' }}>●</span> {e1} — Small Check
          </div>
          <div className="stat-label mb-2">After-tax amount</div>
          <div className="flex items-center gap-2">
            <span className="text-muted">$</span>
            <input
              type="number"
              value={bSmall}
              onChange={(e) => updateAmount('brandonSmall', e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
          <div className="text-xs text-muted mt-2">Occurs twice per 3-week cycle</div>
        </div>

        <div className="card">
          <div className="section-heading">
            <span style={{ color: 'var(--green)' }}>●</span> {e1} — Big Check
          </div>
          <div className="stat-label mb-2">After-tax amount</div>
          <div className="flex items-center gap-2">
            <span className="text-muted">$</span>
            <input
              type="number"
              value={bBig}
              onChange={(e) => updateAmount('brandonBig', e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
          <div className="text-xs text-muted mt-2">Every 3rd week</div>
        </div>

        {e2 && (
        <div className="card">
          <div className="section-heading">
            <span style={{ color: '#818cf8' }}>●</span> {e2} — Biweekly
          </div>
          <div className="stat-label mb-2">After-tax amount</div>
          <div className="flex items-center gap-2">
            <span className="text-muted">$</span>
            <input
              type="number"
              value={chelsea}
              onChange={(e) => updateAmount('chelseaPay', e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
          <div className="text-xs text-muted mt-2">15th + last day of month</div>
        </div>
        )}

        <div className="card">
          <div className="section-heading">
            <span style={{ color: 'var(--green)' }}>●</span> {e1} — Truck Allowance
          </div>
          <div className="stat-label mb-2">After-tax amount (monthly)</div>
          <div className="flex items-center gap-2">
            <span className="text-muted">$</span>
            <input
              type="number"
              value={truck}
              onChange={(e) => updateAmount('truckAllowance', e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
          <div className="text-xs text-muted mt-2">1st of each month</div>
        </div>
      </div>

      <div className="note-box mb-4">
        <span>📌</span>
        <span>Changing an amount above updates every matching paycheck across all months in your Monthly Budget.</span>
      </div>

      {/* Paycheck pattern visualization */}
      <div className="card mb-4">
        <div className="section-heading">{e1}'s 3-Week Pay Cycle</div>
        <div className="flex gap-3 mb-4" style={{ flexWrap: 'wrap' }}>
          {CYCLE.map((type, i) => (
            <div
              key={i}
              className="card-sm flex-1"
              style={{
                minWidth: 120,
                borderColor: type === 'big' ? 'var(--green)' : 'var(--border)',
                textAlign: 'center',
              }}
            >
              <div className="text-xs text-muted mb-1">Week {i + 1}</div>
              <div
                className="badge mb-2"
                style={{
                  background: type === 'big' ? 'rgba(16,185,129,0.15)' : 'rgba(136,146,164,0.15)',
                  color: type === 'big' ? 'var(--green)' : 'var(--text-muted)',
                }}
              >
                {type === 'big' ? 'BIG' : 'small'}
              </div>
              <div className="font-bold text-lg">{fmt(type === 'big' ? bBig : bSmall)}</div>
            </div>
          ))}
          {e2 && (
          <div
            className="card-sm"
            style={{ minWidth: 120, borderColor: '#818cf8', textAlign: 'center', opacity: 0.7 }}
          >
            <div className="text-xs text-muted mb-1">{e2} (15th + last)</div>
            <div className="badge mb-2" style={{ background: 'rgba(129,140,248,0.15)', color: '#818cf8' }}>
              semi
            </div>
            <div className="font-bold text-lg">{fmt(chelsea)}</div>
          </div>
          )}
        </div>

        <div className="divider" />

        <div className="text-sm text-muted">
          3-week {e1} total: <strong style={{ color: 'var(--text)' }}>{fmt(bSmall + bSmall + bBig)}</strong>
          {e2 && <>
            &nbsp;·&nbsp;
            4-week {e2} total: <strong style={{ color: 'var(--text)' }}>{fmt(chelsea * 2)}</strong>
          </>}
        </div>
      </div>

      {/* Annual averages */}
      <div className="grid-4 mb-4">
        <div className="stat-card">
          <div className="stat-label">{e1} Monthly Avg</div>
          <div className="stat-value text-green">{fmt(monthlyAvgE1)}</div>
          <div className="stat-sub">~{fmt(annualE1)}/yr</div>
        </div>
        {e2 && (
        <div className="stat-card">
          <div className="stat-label">{e2} Monthly Avg</div>
          <div className="stat-value" style={{ color: '#818cf8' }}>{fmt(monthlyAvgE2)}</div>
          <div className="stat-sub">~{fmt(annualE2)}/yr</div>
        </div>
        )}
        <div className="stat-card">
          <div className="stat-label">Combined Monthly Avg</div>
          <div className="stat-value text-accent">{fmt(monthlyAvgCombined)}</div>
          <div className="stat-sub">approximate</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Combined Annual</div>
          <div className="stat-value text-accent">{fmt(annualCombined)}</div>
          <div className="stat-sub">after taxes</div>
        </div>
      </div>

      {/* Month scenarios */}
      <div className="card mb-4">
        <div className="section-heading">Monthly Income Scenarios</div>
        <div className="text-sm text-muted mb-3">
          Actual monthly income varies based on where in {e1}'s 3-week cycle the month lands{e2 ? ` and how many ${e2} checks fall that month` : ''}.
        </div>
        <table>
          <thead>
            <tr>
              <th>Scenario</th>
              <th className="text-right">{e1}</th>
              {e2 && <th className="text-right">{e2}</th>}
              <th className="text-right">After-Tax</th>
              <th className="text-right">Pre-Tax</th>
            </tr>
          </thead>
          <tbody>
            {scenarios.map((s, i) => {
              const e1Total = s.e1Checks.reduce((sum, x) => sum + x, 0) + truck;
              const e2Total = s.e2Count * chelsea;
              const afterTax = e1Total + e2Total;
              const preTax = afterTax / (1 - 0.2008);
              return (
                <tr key={i}>
                  <td className="text-sm">{s.label}</td>
                  <td className="text-right font-semibold text-green">{fmt(e1Total)}</td>
                  {e2 && <td className="text-right font-semibold" style={{ color: '#818cf8' }}>{fmt(e2Total)}</td>}
                  <td className="text-right font-bold">{fmt(afterTax)}</td>
                  <td className="text-right text-muted font-semibold">{fmt(preTax)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Long-term projections */}
      <div className="card">
        <div className="section-heading">Long-Term Projections</div>
        <div className="grid-2">
          <div className="card-sm">
            <div className="section-label">Phase 1 (Ages 39-44)</div>
            <div className="font-bold mb-1">~$285,000 by age 44</div>
            <div className="text-sm text-muted">Saving ~$4k/month</div>
            <div className="text-xs text-muted mt-1">Compounding alone to 65 → ~$1.1M</div>
          </div>
          <div className="card-sm">
            <div className="section-label">Phase 2 (Ages 44-65)</div>
            <div className="font-bold mb-1">Adds ~$2.9M</div>
            <div className="text-sm text-muted">~$5,750/month for 21 years</div>
            <div className="text-xs text-muted mt-1">Total at 65: ~$4.0M</div>
          </div>
        </div>
        <div className="note-box mt-3">
          <span>📌</span>
          <span>
            December '26 savings target: {fmt(6475)} · December '27 savings target: {fmt(58558)}
          </span>
        </div>
      </div>
    </div>
  );
}
