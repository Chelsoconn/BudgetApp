import { useState } from 'react';
import { fmt, pct } from '../utils/format';

const debtSections = [
  { key: 'house', label: 'House', icon: '🏠', hasLimit: false, excludeFromTotal: true },
  { key: 'vehicles', label: 'Vehicles', icon: '🚗', hasLimit: false },
  { key: 'studentLoans', label: 'Student Loans', icon: '🎓', hasLimit: false },
  { key: 'creditCards', label: 'Credit Cards', icon: '💳', hasLimit: true },
  { key: 'personalLoans', label: 'Personal Loans', icon: '💰', hasLimit: false },
  { key: 'medicalDebt', label: 'Medical Debt', icon: '🏥', hasLimit: false },
];

const debtColors = {
  house: '#3b82f6',
  vehicles: '#f97316',
  studentLoans: '#8b5cf6',
  creditCards: '#ef4444',
  personalLoans: '#10b981',
  medicalDebt: '#06b6d4',
};

export default function Debt({ debts, setDebts }) {
  const [showModal, setShowModal] = useState(false);
  const [modalSection, setModalSection] = useState('vehicles');
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState({ name: '', amount: '', limit: '', monthlyPayment: '', interestRate: '', payoffDate: '' });
  // Safe reference that always has all sections
  const safeDebts = { ...debts, personalLoans: debts.personalLoans ?? [], house: debts.house ?? [] };
  // Total debt excludes sections marked excludeFromTotal (house)
  const excludeKeys = new Set(debtSections.filter(s => s.excludeFromTotal).map(s => s.key));
  const totalDebt = debtSections.filter(s => !s.excludeFromTotal).reduce((s, sec) => s + (safeDebts[sec.key] ?? []).reduce((s2, d) => s2 + d.amount, 0), 0);
  const ccLimit = safeDebts.creditCards.reduce((s, d) => s + (d.limit ?? 0), 0);
  const ccUsed = safeDebts.creditCards.reduce((s, d) => s + d.amount, 0);
  const ccUtil = pct(ccUsed, ccLimit);

  const openAdd = (sectionKey) => {
    setModalSection(sectionKey);
    setEditItem(null);
    setForm({ name: '', amount: '', limit: '', monthlyPayment: '', interestRate: '', payoffDate: '' });
    setShowModal(true);
  };

  const openEdit = (sectionKey, item) => {
    setModalSection(sectionKey);
    setEditItem(item);
    setForm({ name: item.name, amount: item.amount, limit: item.limit ?? '', monthlyPayment: item.monthlyPayment ?? '', interestRate: item.interestRate ?? '', payoffDate: item.payoffDate ?? '' });
    setShowModal(true);
  };

  const save = () => {
    if (!form.name || form.amount === '') return;
    const amount = parseFloat(form.amount);
    const limit = form.limit !== '' ? parseFloat(form.limit) : undefined;
    const monthlyPayment = form.monthlyPayment !== '' ? parseFloat(form.monthlyPayment) : undefined;
    const interestRate = form.interestRate !== '' ? parseFloat(form.interestRate) : undefined;
    const payoffDate = form.payoffDate || undefined;
    const newItem = {
      name: form.name, amount,
      ...(limit !== undefined ? { limit } : {}),
      ...(monthlyPayment !== undefined ? { monthlyPayment } : {}),
      ...(interestRate !== undefined ? { interestRate } : {}),
      ...(payoffDate ? { payoffDate } : {}),
    };
    const section = safeDebts[modalSection];

    if (editItem) {
      setDebts({
        ...safeDebts,
        [modalSection]: section.map((d) =>
          d.id === editItem.id ? { ...d, ...newItem } : d
        ),
      });
    } else {
      const newId = Math.max(0, ...section.map((d) => d.id ?? 0)) + 1;
      setDebts({
        ...safeDebts,
        [modalSection]: [...section, { id: newId, ...newItem }],
      });
    }
    setShowModal(false);
  };

  const remove = (sectionKey, id) => {
    setDebts({
      ...safeDebts,
      [sectionKey]: safeDebts[sectionKey].filter((d) => d.id !== id),
    });
  };

  const updateAmount = (sectionKey, id, val) => {
    const n = parseFloat(val);
    if (!isNaN(n)) {
      setDebts({
        ...safeDebts,
        [sectionKey]: safeDebts[sectionKey].map((d) => d.id === id ? { ...d, amount: n } : d),
      });
    }
  };

  return (
    <div>
      <div className="page-header">
        <h2>Debt Tracker</h2>
        <p>Monitor all debts and credit utilization</p>
      </div>

      {/* Summary stats */}
      {(() => {
        const houseOwed = (safeDebts.house ?? []).reduce((s, d) => s + d.amount, 0);
        const houseVal = safeDebts.houseEstimatedValue || 0;
        const equity = houseVal - houseOwed;
        const netWorth = equity - totalDebt;
        return (
          <>
            <div className="grid-4 mb-4">
              <div className="stat-card" style={{ borderColor: netWorth >= 0 ? 'var(--green)' : 'var(--red)', borderWidth: 1 }}>
                <div className="stat-label">Net Worth</div>
                <div className={`stat-value ${netWorth >= 0 ? 'text-green' : 'text-red'}`}>{fmt(netWorth)}</div>
                <div className="stat-sub">equity − debt</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Total Debt (excl. house)</div>
                <div className="stat-value text-red">{fmt(totalDebt)}</div>
              </div>
              {debtSections.slice(0, 2).map(section => {
                const items = safeDebts[section.key] ?? [];
                const st = items.reduce((s, d) => s + d.amount, 0);
                return (
                  <div key={section.key} className="stat-card">
                    <div className="stat-label">{section.label}</div>
                    <div className="stat-value">{fmt(st)}</div>
                  </div>
                );
              })}
            </div>
            <div className="grid-4 mb-4">
              {debtSections.slice(2).map(section => {
                const items = safeDebts[section.key] ?? [];
                const st = items.reduce((s, d) => s + d.amount, 0);
                return (
                  <div key={section.key} className="stat-card">
                    <div className="stat-label">{section.label}</div>
                    <div className="stat-value">{fmt(st)}</div>
                    {section.key === 'creditCards' && <div className="stat-sub">{ccUtil}% utilized</div>}
                  </div>
                );
              })}
            </div>
          </>
        );
      })()}

      {/* Debt sections */}
      {[...debtSections].sort((a, b) => {
        const aLen = (safeDebts[a.key] ?? []).length;
        const bLen = (safeDebts[b.key] ?? []).length;
        return (bLen > 0 ? 1 : 0) - (aLen > 0 ? 1 : 0);
      }).map((section) => {
        const items = safeDebts[section.key] ?? [];
        const sectionTotal = items.reduce((s, d) => s + d.amount, 0);
        const color = debtColors[section.key];

        return (
          <div key={section.key} className="card mb-4">
            <div className="flex justify-between items-center mb-3">
              <div className="section-heading" style={{ marginBottom: 0 }}>
                {section.icon} {section.label}
                <span className="text-muted text-sm" style={{ marginLeft: 8, fontWeight: 400 }}>
                  {fmt(sectionTotal)}
                </span>
              </div>
              <button className="btn-ghost btn-sm" onClick={() => openAdd(section.key)}>+ Add</button>
            </div>

            {section.key === 'house' && (
              <div className="flex gap-3 mb-3" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <div className="text-xs text-muted mb-1">Estimated Value</div>
                  <div className="flex items-center gap-1">
                    <span className="text-muted">$</span>
                    <input
                      type="number"
                      className="editable-amount"
                      value={safeDebts.houseEstimatedValue || ''}
                      placeholder="0"
                      onChange={(e) => setDebts({ ...safeDebts, houseEstimatedValue: parseFloat(e.target.value) || 0 })}
                      style={{ width: 120 }}
                    />
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <div className="text-xs text-muted mb-1">Owed</div>
                  <div className="font-bold">{fmt(sectionTotal)}</div>
                </div>
                {(() => {
                  const val = safeDebts.houseEstimatedValue || 0;
                  const sellPct = safeDebts.houseSellCostPct ?? 9;
                  const equity = val - sectionTotal;
                  const netEquity = equity - (val * sellPct / 100);
                  return (
                    <>
                      <div style={{ flex: 1, minWidth: 120 }}>
                        <div className="text-xs text-muted mb-1">Equity</div>
                        <div className={`font-bold ${equity >= 0 ? 'text-green' : 'text-red'}`}>{fmt(equity)}</div>
                      </div>
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <div className="text-xs text-muted mb-1" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          Net Equity (~<input
                            type="number"
                            value={sellPct}
                            onChange={(e) => setDebts({ ...safeDebts, houseSellCostPct: parseFloat(e.target.value) || 0 })}
                            style={{ width: 30, border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', textAlign: 'center', fontSize: 11, padding: 0 }}
                          />% costs)
                        </div>
                        <div className={`font-bold ${netEquity >= 0 ? 'text-green' : 'text-red'}`}>{fmt(netEquity)}</div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {items.length === 0 && (
              <p className="text-muted text-sm">No entries</p>
            )}

            {items.map((item) => (
              <div key={item.id} className="debt-item" style={{ flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <div className="font-semibold text-sm">{item.name}</div>
                  {(item.monthlyPayment || item.interestRate != null || item.payoffDate || item.limit) && (
                    <div className="flex gap-2" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                      {item.monthlyPayment && (
                        <span className="badge" style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981', fontSize: 11, padding: '2px 8px' }}>
                          {fmt(item.monthlyPayment)}/mo
                        </span>
                      )}
                      {item.interestRate != null && (
                        <span className="badge" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', fontSize: 11, padding: '2px 8px' }}>
                          {item.interestRate}% APR
                        </span>
                      )}
                      {item.payoffDate && (
                        <span className="badge" style={{ background: 'rgba(99,102,241,0.15)', color: '#6366f1', fontSize: 11, padding: '2px 8px' }}>
                          Payoff: {item.payoffDate}
                        </span>
                      )}
                      {item.limit && (
                        <span className="badge" style={{ background: 'rgba(136,146,164,0.15)', color: 'var(--text-muted)', fontSize: 11, padding: '2px 8px' }}>
                          Limit: {fmt(item.limit)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    className="editable-amount"
                    value={item.amount}
                    onChange={(e) => updateAmount(section.key, item.id, e.target.value)}
                    onFocus={(e) => e.target.select()}
                  />
                  <button className="btn-icon" onClick={() => openEdit(section.key, item)}>✏️</button>
                  <button className="btn-danger btn-sm" onClick={() => remove(section.key, item.id)}>✕</button>
                </div>
              </div>
            ))}

            {items.length > 0 && (
              <>
                <div
                  className="progress-bar"
                  style={{ marginTop: 12 }}
                  title={`${fmt(sectionTotal)} out of ${fmt(totalDebt)} total debt`}
                >
                  <div
                    className="progress-fill"
                    style={{ width: `${pct(sectionTotal, totalDebt)}%`, background: color }}
                  />
                </div>
                <div className="text-xs text-muted mt-1">
                  {pct(sectionTotal, totalDebt)}% of total debt
                </div>
              </>
            )}
            <div style={{ marginTop: 8 }}>
              <input
                type="text"
                placeholder="Add a note..."
                value={safeDebts[`${section.key}Notes`] || ''}
                onChange={(e) => setDebts({ ...safeDebts, [`${section.key}Notes`]: e.target.value })}
                style={{ width: '100%', fontSize: 12, padding: '4px 0', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', outline: 'none' }}
              />
            </div>
          </div>
        );
      })}

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editItem ? 'Edit' : 'Add'} — {debtSections.find((s) => s.key === modalSection)?.label}</h3>
            <div className="form-field">
              <label className="form-label">Name</label>
              <input
                type="text"
                placeholder="e.g. Chase Mortgage"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                autoFocus
              />
            </div>
            <div className="form-field">
              <label className="form-label">Amount Owed</label>
              <input
                type="number"
                placeholder="0"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            {debtSections.find((s) => s.key === modalSection)?.hasLimit && (
              <div className="form-field">
                <label className="form-label">Credit Limit (optional)</label>
                <input
                  type="number"
                  placeholder="0"
                  value={form.limit}
                  onChange={(e) => setForm({ ...form, limit: e.target.value })}
                />
              </div>
            )}
            <div className="form-field">
              <label className="form-label">Monthly Payment (optional)</label>
              <input
                type="number"
                placeholder="0"
                value={form.monthlyPayment}
                onChange={(e) => setForm({ ...form, monthlyPayment: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Interest Rate % (optional)</label>
              <input
                type="number"
                step="0.01"
                placeholder="e.g. 6.5"
                value={form.interestRate}
                onChange={(e) => setForm({ ...form, interestRate: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Payoff Date (optional, e.g. 08/28)</label>
              <input
                type="text"
                placeholder="MM/YY"
                value={form.payoffDate}
                onChange={(e) => setForm({ ...form, payoffDate: e.target.value })}
              />
            </div>
            <div className="flex gap-2 justify-end mt-4">
              <button className="btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={save}>
                {editItem ? 'Save Changes' : 'Add'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
