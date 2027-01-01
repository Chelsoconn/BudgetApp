import { useState } from 'react';

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const BILL_CATEGORIES = ['Housing', 'Utilities', 'Insurance', 'Subscriptions', 'Transportation', 'Health', 'Debt', 'Other'];
const DEBT_TYPES = ['Vehicle', 'Student Loan', 'Credit Card', 'Medical', 'Personal Loan', 'House'];
const PAY_FREQUENCIES = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 Weeks' },
  { value: 'semi-monthly', label: 'Twice a Month (1st & 15th)' },
  { value: 'monthly', label: 'Monthly' },
];

const inputStyle = {
  padding: '10px 14px', fontSize: 14, borderRadius: 8,
  border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text)',
  width: '100%', boxSizing: 'border-box',
};

const cardStyle = {
  background: 'var(--card-bg)', borderRadius: 12, padding: 24,
  border: '1px solid var(--card-border)', marginBottom: 16,
};

export default function OnboardingWizard({ user, onComplete, onLogout }) {
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Household
  const [earnerCount, setEarnerCount] = useState(1);
  const [earners, setEarners] = useState([{ name: '', frequency: 'biweekly', amount: '' }]);

  // Step 2: Bills
  const [bills, setBills] = useState([{ name: '', amount: '', category: 'Other' }]);

  // Step 3: Debts
  const [debts, setDebts] = useState([]);

  // Step 4: Monthly spending
  const [monthlySpending, setMonthlySpending] = useState('');

  const updateEarnerCount = (count) => {
    setEarnerCount(count);
    const newEarners = [...earners];
    while (newEarners.length < count) newEarners.push({ name: '', frequency: 'biweekly', amount: '' });
    setEarners(newEarners.slice(0, count));
  };

  const updateEarner = (idx, field, value) => {
    const updated = [...earners];
    updated[idx] = { ...updated[idx], [field]: value };
    setEarners(updated);
  };

  const addBill = () => setBills([...bills, { name: '', amount: '', category: 'Other' }]);
  const removeBill = (idx) => setBills(bills.filter((_, i) => i !== idx));
  const updateBill = (idx, field, value) => {
    const updated = [...bills];
    updated[idx] = { ...updated[idx], [field]: value };
    setBills(updated);
  };

  const addDebt = () => setDebts([...debts, { name: '', amount: '', type: 'Credit Card', limit: '' }]);
  const removeDebt = (idx) => setDebts(debts.filter((_, i) => i !== idx));
  const updateDebt = (idx, field, value) => {
    const updated = [...debts];
    updated[idx] = { ...updated[idx], [field]: value };
    setDebts(updated);
  };

  const generateAndSave = async () => {
    setSaving(true);
    setError('');
    try {
      // Build bills data
      const validBills = bills.filter(b => b.name.trim() && Number(b.amount) > 0);
      const billsData = validBills.map((b, i) => ({
        id: i + 1,
        name: b.name.trim(),
        amount: Number(b.amount),
        category: b.category,
      }));

      // Build debts data
      const debtTypeMap = {
        'House': 'house', 'Vehicle': 'vehicles', 'Student Loan': 'studentLoans',
        'Credit Card': 'creditCards', 'Personal Loan': 'personalLoans', 'Medical': 'medicalDebt',
      };
      const debtsData = { house: [], vehicles: [], studentLoans: [], creditCards: [], personalLoans: [], medicalDebt: [] };
      debts.filter(d => d.name.trim() && Number(d.amount) > 0).forEach((d, i) => {
        const key = debtTypeMap[d.type] || 'creditCards';
        debtsData[key].push({
          id: i + 1,
          name: d.name.trim(),
          amount: Number(d.amount),
          ...(d.limit ? { limit: Number(d.limit) } : {}),
        });
      });

      // Build paycheck config using actual earner names
      const earnerName = (i) => earners[i]?.name.trim() || `Earner ${i + 1}`;
      const paycheckConfig = {
        brandonSmall: earners[0] ? Number(earners[0].amount) || 0 : 0,
        brandonBig: earners[0] ? Number(earners[0].amount) || 0 : 0,
        chelseaPay: earners[1] ? Number(earners[1].amount) || 0 : 0,
        earnerNames: earners.map((_, i) => earnerName(i)),
      };

      // Generate paychecks for each month based on frequencies
      const now = new Date();
      const curYear = now.getFullYear();
      const spending = Number(monthlySpending) || 2000;

      const generateMonthPaychecks = (year, monthIdx) => {
        const paychecks = [];
        for (let ei = 0; ei < earners.length; ei++) {
          const earner = earners[ei];
          const amt = Number(earner.amount) || 0;
          if (amt <= 0) continue;
          const person = earnerName(ei);
          const freq = earner.frequency;

          if (freq === 'weekly') {
            // ~4 paychecks per month
            for (let w = 0; w < 4; w++) {
              paychecks.push({ person, type: ei === 0 ? 'small' : 'regular', amount: amt, date: '' });
            }
          } else if (freq === 'biweekly') {
            // 2 paychecks per month
            paychecks.push({ person, type: ei === 0 ? 'small' : 'regular', amount: amt, date: '' });
            paychecks.push({ person, type: ei === 0 ? 'small' : 'regular', amount: amt, date: '' });
          } else if (freq === 'semi-monthly') {
            paychecks.push({ person, type: ei === 0 ? 'small' : 'regular', amount: amt, date: `${year}-${String(monthIdx+1).padStart(2,'0')}-15` });
            const lastDay = new Date(year, monthIdx + 1, 0).getDate();
            paychecks.push({ person, type: ei === 0 ? 'small' : 'regular', amount: amt, date: `${year}-${String(monthIdx+1).padStart(2,'0')}-${lastDay}` });
          } else { // monthly
            paychecks.push({ person, type: ei === 0 ? 'small' : 'regular', amount: amt, date: '' });
          }
        }
        return paychecks;
      };

      // Generate 24 months (current year + next year)
      const months = [];
      let monthId = 1;
      for (const year of [curYear, curYear + 1]) {
        for (let mi = 0; mi < 12; mi++) {
          // Skip months already passed in current year
          if (year === curYear && mi < now.getMonth()) continue;
          months.push({
            id: monthId++,
            name: MONTH_NAMES[mi],
            year,
            paychecks: generateMonthPaychecks(year, mi),
            expenses: [{ label: 'Spending', amount: spending }],
            adjustments: [],
            notes: '',
          });
        }
      }

      // Save all data
      await fetch('/api/data/budget_bills', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(billsData),
      });
      await fetch('/api/data/budget_debts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(debtsData),
      });
      await fetch('/api/data/budget_paycheck_config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paycheckConfig),
      });
      await fetch('/api/data/budget_months', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(months),
      });

      // Mark onboarding complete
      await fetch('/api/onboarding/complete', { method: 'POST' });
      onComplete();
    } catch (err) {
      setError('Failed to save. Please try again.');
      console.error('Onboarding save error:', err);
    } finally {
      setSaving(false);
    }
  };

  const steps = [
    // Step 0: Welcome + Income
    () => (
      <div>
        <h2>Welcome, {user.displayName}!</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>
          Let's set up your budget. First, tell us about your household income.
        </p>

        <div style={cardStyle}>
          <label style={{ fontWeight: 600, marginBottom: 8, display: 'block' }}>
            How many people earn income?
          </label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
            {[1, 2, 3].map(n => (
              <button
                key={n}
                onClick={() => updateEarnerCount(n)}
                style={{
                  padding: '8px 20px', borderRadius: 8, fontSize: 14, fontWeight: 600,
                  border: earnerCount === n ? '2px solid var(--accent)' : '1px solid var(--input-border)',
                  background: earnerCount === n ? 'var(--accent)' : 'var(--input-bg)',
                  color: earnerCount === n ? '#fff' : 'var(--text)',
                  cursor: 'pointer',
                }}
              >
                {n}
              </button>
            ))}
          </div>

          {earners.map((earner, i) => (
            <div key={i} style={{ marginBottom: 20, padding: 16, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--card-border)' }}>
              <div style={{ fontWeight: 600, marginBottom: 12 }}>Earner {i + 1}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="text"
                  placeholder="Name (e.g. John)"
                  value={earner.name}
                  onChange={e => updateEarner(i, 'name', e.target.value)}
                  style={inputStyle}
                />
                <select
                  value={earner.frequency}
                  onChange={e => updateEarner(i, 'frequency', e.target.value)}
                  style={inputStyle}
                >
                  {PAY_FREQUENCIES.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="Amount per paycheck (after tax)"
                  value={earner.amount}
                  onChange={e => updateEarner(i, 'amount', e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    ),

    // Step 1: Bills
    () => (
      <div>
        <h2>Monthly Bills</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>
          Add your recurring monthly bills. You can always add or change these later.
        </p>

        <div style={cardStyle}>
          {bills.map((bill, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'center' }}>
              <input
                type="text"
                placeholder="Bill name"
                value={bill.name}
                onChange={e => updateBill(i, 'name', e.target.value)}
                style={{ ...inputStyle, flex: 2 }}
              />
              <input
                type="number"
                placeholder="Amount"
                value={bill.amount}
                onChange={e => updateBill(i, 'amount', e.target.value)}
                style={{ ...inputStyle, flex: 1 }}
              />
              <select
                value={bill.category}
                onChange={e => updateBill(i, 'category', e.target.value)}
                style={{ ...inputStyle, flex: 1 }}
              >
                {BILL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              {bills.length > 1 && (
                <button
                  onClick={() => removeBill(i)}
                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 18, padding: '4px 8px' }}
                >
                  x
                </button>
              )}
            </div>
          ))}
          <button
            onClick={addBill}
            style={{
              background: 'none', border: '1px dashed var(--input-border)', borderRadius: 8,
              padding: '8px 16px', color: 'var(--text-muted)', cursor: 'pointer', width: '100%', fontSize: 13,
            }}
          >
            + Add Bill
          </button>
        </div>
      </div>
    ),

    // Step 2: Debts
    () => (
      <div>
        <h2>Debts</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>
          Add any debts you're tracking — credit cards, loans, etc. This step is optional.
        </p>

        <div style={cardStyle}>
          {debts.length === 0 && (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '12px 0' }}>
              No debts added yet. Click below to add one, or skip this step.
            </p>
          )}
          {debts.map((debt, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Name (e.g. Visa)"
                value={debt.name}
                onChange={e => updateDebt(i, 'name', e.target.value)}
                style={{ ...inputStyle, flex: 2, minWidth: 120 }}
              />
              <input
                type="number"
                placeholder="Balance"
                value={debt.amount}
                onChange={e => updateDebt(i, 'amount', e.target.value)}
                style={{ ...inputStyle, flex: 1, minWidth: 100 }}
              />
              <select
                value={debt.type}
                onChange={e => updateDebt(i, 'type', e.target.value)}
                style={{ ...inputStyle, flex: 1, minWidth: 120 }}
              >
                {DEBT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {(debt.type === 'Credit Card') && (
                <input
                  type="number"
                  placeholder="Credit limit"
                  value={debt.limit}
                  onChange={e => updateDebt(i, 'limit', e.target.value)}
                  style={{ ...inputStyle, flex: 1, minWidth: 100 }}
                />
              )}
              <button
                onClick={() => removeDebt(i)}
                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 18, padding: '4px 8px' }}
              >
                x
              </button>
            </div>
          ))}
          <button
            onClick={addDebt}
            style={{
              background: 'none', border: '1px dashed var(--input-border)', borderRadius: 8,
              padding: '8px 16px', color: 'var(--text-muted)', cursor: 'pointer', width: '100%', fontSize: 13,
            }}
          >
            + Add Debt
          </button>
        </div>
      </div>
    ),

    // Step 3: Monthly spending + Review
    () => {
      const validBills = bills.filter(b => b.name.trim() && Number(b.amount) > 0);
      const totalBills = validBills.reduce((s, b) => s + Number(b.amount), 0);
      const totalIncome = earners.reduce((s, e) => {
        const amt = Number(e.amount) || 0;
        const freq = e.frequency;
        if (freq === 'weekly') return s + amt * 4;
        if (freq === 'biweekly') return s + amt * 2;
        if (freq === 'semi-monthly') return s + amt * 2;
        return s + amt;
      }, 0);

      return (
        <div>
          <h2>Review & Finish</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>
            Set your monthly spending budget and review your setup.
          </p>

          <div style={cardStyle}>
            <label style={{ fontWeight: 600, marginBottom: 8, display: 'block' }}>
              Monthly spending budget (groceries, gas, fun, etc.)
            </label>
            <input
              type="number"
              placeholder="e.g. 2000"
              value={monthlySpending}
              onChange={e => setMonthlySpending(e.target.value)}
              style={{ ...inputStyle, maxWidth: 200 }}
            />
          </div>

          <div style={cardStyle}>
            <h3 style={{ marginBottom: 12 }}>Summary</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 14 }}>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Monthly Income (est.)</div>
                <div style={{ fontWeight: 700, fontSize: 18, color: '#22c55e' }}>
                  ${totalIncome.toLocaleString()}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Monthly Bills</div>
                <div style={{ fontWeight: 700, fontSize: 18, color: '#ef4444' }}>
                  ${totalBills.toLocaleString()}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Spending Budget</div>
                <div style={{ fontWeight: 700, fontSize: 18 }}>
                  ${(Number(monthlySpending) || 0).toLocaleString()}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Remaining</div>
                <div style={{ fontWeight: 700, fontSize: 18, color: (totalIncome - totalBills - (Number(monthlySpending) || 0)) >= 0 ? '#22c55e' : '#ef4444' }}>
                  ${(totalIncome - totalBills - (Number(monthlySpending) || 0)).toLocaleString()}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)' }}>
              {earners.filter(e => e.name.trim()).length} earner(s) | {validBills.length} bill(s) | {debts.filter(d => d.name.trim()).length} debt(s)
            </div>
          </div>

          {error && <div style={{ color: '#ef4444', marginBottom: 12 }}>{error}</div>}

          <button
            onClick={generateAndSave}
            disabled={saving}
            className="btn-primary"
            style={{ width: '100%', padding: '14px', fontSize: 16, fontWeight: 700 }}
          >
            {saving ? 'Setting up your budget...' : 'Generate My Budget'}
          </button>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, textAlign: 'center', marginTop: 8 }}>
            This will create monthly budgets from now through next year. You can customize everything after.
          </p>
        </div>
      );
    },
  ];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 16px' }}>
      <div style={{ maxWidth: 640, width: '100%' }}>
        {/* Progress */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 32 }}>
          {['Income', 'Bills', 'Debts', 'Review'].map((label, i) => (
            <div key={i} style={{ flex: 1, textAlign: 'center' }}>
              <div style={{
                height: 4, borderRadius: 2, marginBottom: 6,
                background: i <= step ? 'var(--accent)' : 'var(--card-border)',
                transition: 'background 0.2s',
              }} />
              <span style={{ fontSize: 11, color: i <= step ? 'var(--text)' : 'var(--text-muted)', fontWeight: i === step ? 700 : 400 }}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* Step content */}
        {steps[step]()}

        {/* Navigation */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
          {step > 0 ? (
            <button
              onClick={() => setStep(step - 1)}
              style={{
                padding: '10px 24px', borderRadius: 8, fontSize: 14,
                border: '1px solid var(--input-border)', background: 'var(--input-bg)',
                color: 'var(--text)', cursor: 'pointer',
              }}
            >
              Back
            </button>
          ) : (
            <button
              onClick={async () => { await fetch('/api/logout', { method: 'POST' }); onLogout(); }}
              style={{
                padding: '10px 24px', borderRadius: 8, fontSize: 14,
                border: '1px solid var(--input-border)', background: 'none',
                color: 'var(--text-muted)', cursor: 'pointer',
              }}
            >
              Log Out
            </button>
          )}
          {step < steps.length - 1 && (
            <button
              onClick={() => setStep(step + 1)}
              className="btn-primary"
              style={{ padding: '10px 24px', fontSize: 14 }}
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
