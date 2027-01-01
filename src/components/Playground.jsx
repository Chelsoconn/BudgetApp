import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { fmt } from '../utils/format';
import { computeAllMonths, computeCarryover } from '../utils/computeMonth';
import Dashboard from './Dashboard';
import Bills from './Bills';
import MonthlyBudget from './MonthlyBudget';
import Debt from './Debt';
import SalaryCalc from './SalaryCalc';

const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'bills', label: 'Bills' },
  { id: 'salary', label: 'Salary' },
  { id: 'debt', label: 'Debt' },
  { id: 'chat', label: 'Ask AI' },
];

// Inline chat for playground — own message state, posts scenario data to AI
function PgChat({ bills, debts, months, paycheckConfig }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    const userMsg = { role: 'user', content: text };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput('');
    setLoading(true);
    setError('');

    try {
      const scenarioData = { bills, debts, months, paycheckConfig };
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: updated.slice(-20), scenarioData }),
      });
      if (!res.ok) throw new Error('Request failed');
      const { reply } = await res.json();
      setMessages([...updated, { role: 'assistant', content: reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 200px)', maxHeight: 600 }}>
      <div className="card flex-1" style={{ overflowY: 'auto', marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
        {messages.length === 0 && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.5 }}>
            <span className="text-sm text-muted">Ask about this scenario...</span>
          </div>
        )}
        {messages.map((msg, i) => (
          <div key={i} style={{ alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '80%', padding: '10px 14px', borderRadius: 12, background: msg.role === 'user' ? 'var(--accent)' : 'var(--surface2)', color: msg.role === 'user' ? 'white' : 'var(--text)', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
            {msg.content}
          </div>
        ))}
        {loading && <div style={{ alignSelf: 'flex-start', padding: '10px 14px', borderRadius: 12, background: 'var(--surface2)', fontSize: 14 }}><span className="text-muted">Thinking...</span></div>}
      </div>
      {error && <div className="text-sm text-red mb-2">{error}</div>}
      <div className="flex gap-2">
        <input type="text" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} placeholder="Ask about this scenario..." style={{ flex: 1, padding: '12px 16px', fontSize: 14 }} disabled={loading} />
        <button className="btn-primary" onClick={send} disabled={loading || !input.trim()} style={{ padding: '12px 20px' }}>Send</button>
      </div>
    </div>
  );
}

export default function Playground({ playgrounds, setPlaygrounds, mainBills, mainDebts, mainMonths, mainPaycheckConfig }) {
  const { pgId } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [showCreate, setShowCreate] = useState(false);
  const [showRename, setShowRename] = useState(null);
  const [newName, setNewName] = useState('');
  const [search, setSearch] = useState('');
  const [pgDashNote, setPgDashNote] = useState('');

  const current = pgId ? playgrounds.find((p) => p.id === pgId) : null;

  const updatePg = (updates) => {
    setPlaygrounds(prev => prev.map((p) => p.id === pgId ? { ...p, ...updates } : p));
  };

  // Strip past months from existing playgrounds on load
  useEffect(() => {
    if (!current) return;
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const now = new Date();
    const curKey = now.getFullYear() * 12 + now.getMonth();
    const firstFutureIdx = current.months.findIndex(m => m.year * 12 + monthNames.indexOf(m.name) >= curKey);
    if (firstFutureIdx > 0) {
      const trimmed = current.months.slice(firstFutureIdx);
      const carryover = computeCarryover(current.months, current.bills, firstFutureIdx);
      trimmed[0] = { ...trimmed[0], carryoverOverride: carryover };
      updatePg({ months: trimmed });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pgId]);

  const createPlayground = (name) => {
    if (playgrounds.length >= 5) return;
    const id = (Date.now() + Math.random()).toString(36);
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonthIdx = now.getMonth();
    const curKey = curYear * 12 + curMonthIdx;
    const startIdx = mainMonths.findIndex(m => m.year * 12 + monthNames.indexOf(m.name) >= curKey);
    const futureMonths = startIdx >= 0 ? JSON.parse(JSON.stringify(mainMonths.slice(startIdx))) : [];
    if (futureMonths.length > 0 && startIdx > 0) {
      const carryover = computeCarryover(mainMonths, mainBills, startIdx);
      futureMonths[0].carryoverOverride = carryover;
    }
    const pg = {
      id,
      name: name || `Scenario ${playgrounds.length + 1}`,
      createdAt: new Date().toISOString(),
      bills: JSON.parse(JSON.stringify(mainBills)),
      debts: JSON.parse(JSON.stringify(mainDebts)),
      months: futureMonths,
      paycheckConfig: { ...mainPaycheckConfig },
    };
    setPlaygrounds([...playgrounds, pg]);
    setShowCreate(false);
    setNewName('');
    navigate(`/playgrounds/${id}`);
  };

  const deletePlayground = (id) => {
    setPlaygrounds(prev => prev.filter((p) => p.id !== id));
    if (pgId === id) navigate('/playgrounds');
  };

  const renamePlayground = (id, name) => {
    setPlaygrounds(prev => prev.map((p) => p.id === id ? { ...p, name } : p));
    setShowRename(null);
  };

  // Playground list view
  if (!current) {
    const filtered = playgrounds.filter((p) =>
      p.name.toLowerCase().includes(search.toLowerCase())
    );

    return (
      <div>
        <div className="page-header">
          <h2>Budget Scenarios</h2>
          <p>Create up to 5 playground budgets to test different scenarios without affecting your main budget</p>
        </div>

        <div className="flex items-center gap-3 mb-4" style={{ flexWrap: 'wrap' }}>
          <input type="text" placeholder="Search scenarios..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
          <button className="btn-primary" disabled={playgrounds.length >= 5} onClick={() => setShowCreate(true)}>
            + New Scenario {playgrounds.length >= 5 && '(max 5)'}
          </button>
        </div>

        {showCreate && (
          <div className="card mb-4">
            <div className="font-bold mb-3">Create New Scenario</div>
            <div className="text-sm text-muted mb-3">This copies your current budget (current month forward) as a starting point. Changes here won't affect your real numbers.</div>
            <div className="flex gap-2">
              <input type="text" placeholder="Scenario name" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && createPlayground(newName)} style={{ flex: 1 }} autoFocus />
              <button className="btn-primary" onClick={() => createPlayground(newName)}>Create</button>
              <button className="btn-ghost" onClick={() => { setShowCreate(false); setNewName(''); }}>Cancel</button>
            </div>
          </div>
        )}

        {filtered.length === 0 && !showCreate && (
          <div className="card" style={{ textAlign: 'center', padding: 40 }}>
            <div className="text-muted mb-2">No scenarios yet</div>
            <div className="text-sm text-muted">Create one to start experimenting with your budget</div>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {filtered.map((pg) => {
            const allM = computeAllMonths(pg.months, pg.bills);
            const targetYear = new Date().getFullYear() + 2;
            const decTarget = allM.find((m) => m.name === 'December' && m.year === targetYear);
            const endOfTarget = decTarget?.monthFinal ?? 0;
            return (
              <div key={pg.id} className="card" style={{ cursor: 'pointer', transition: 'border-color 0.15s' }}
                onClick={() => navigate(`/playgrounds/${pg.id}`)}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--accent)'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border)'}>
                <div className="flex justify-between items-center">
                  <div>
                    {showRename === pg.id ? (
                      <input autoFocus type="text" defaultValue={pg.name} onClick={e => e.stopPropagation()}
                        onBlur={e => renamePlayground(pg.id, e.target.value.trim() || pg.name)}
                        onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setShowRename(null); }}
                        style={{ fontSize: 16, fontWeight: 700, background: 'transparent', border: 'none', borderBottom: '1px solid var(--accent)', color: 'var(--text)', outline: 'none' }} />
                    ) : (
                      <div className="font-bold" style={{ fontSize: 16 }}>{pg.name}</div>
                    )}
                    <div className="text-xs text-muted mt-1">Created {new Date(pg.createdAt).toLocaleDateString()}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-xs text-muted">End of {targetYear}</div>
                      <div className={`font-bold ${endOfTarget >= 0 ? 'text-green' : 'text-red'}`}>{fmt(endOfTarget)}</div>
                    </div>
                    <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                      <button className="btn-ghost btn-sm" onClick={() => setShowRename(pg.id)}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                      </button>
                      <button className="btn-danger btn-sm" onClick={() => deletePlayground(pg.id)}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="text-xs text-muted mt-4" style={{ textAlign: 'center' }}>{playgrounds.length}/5 scenarios used</div>
      </div>
    );
  }

  // Single playground view — uses the REAL components with isolated data
  return (
    <div>
      <div className="flex items-center gap-3 mb-4" style={{ flexWrap: 'wrap' }}>
        <button className="btn-ghost btn-sm" onClick={() => navigate('/playgrounds')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>
          &nbsp;Back
        </button>
        <div style={{ flex: 1 }}>
          <div className="font-bold" style={{ fontSize: 16 }}>{current.name}</div>
          <div className="text-xs text-muted">Scenario — changes don't affect your main budget</div>
        </div>
        <span className="badge" style={{ background: 'rgba(99,102,241,0.15)', color: 'var(--accent-hover)', padding: '4px 10px' }}>Scenario</span>
      </div>

      <div className="flex gap-1 mb-4" style={{ flexWrap: 'wrap' }}>
        {TABS.map((tab) => (
          <button key={tab.id} className={`month-tab${activeTab === tab.id ? ' active' : ''}`} onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'dashboard' && (
        <Dashboard
          bills={current.bills}
          debts={current.debts}
          months={current.months}
          dashNote={pgDashNote}
          setDashNote={setPgDashNote}
        />
      )}
      {activeTab === 'monthly' && (
        <MonthlyBudget
          bills={current.bills}
          months={current.months}
          setMonths={m => updatePg({ months: typeof m === 'function' ? m(current.months) : m })}
          paycheckConfig={current.paycheckConfig}
          standalone
        />
      )}
      {activeTab === 'bills' && (
        <Bills
          bills={current.bills}
          setBills={b => updatePg({ bills: typeof b === 'function' ? b(current.bills) : b })}
        />
      )}
      {activeTab === 'salary' && (
        <SalaryCalc
          paycheckConfig={current.paycheckConfig}
          setPaycheckConfig={pc => updatePg({ paycheckConfig: typeof pc === 'function' ? pc(current.paycheckConfig) : pc })}
          months={current.months}
          setMonths={m => updatePg({ months: typeof m === 'function' ? m(current.months) : m })}
        />
      )}
      {activeTab === 'debt' && (
        <Debt
          debts={current.debts}
          setDebts={d => updatePg({ debts: typeof d === 'function' ? d(current.debts) : d })}
        />
      )}
      {activeTab === 'chat' && (
        <PgChat
          bills={current.bills}
          debts={current.debts}
          months={current.months}
          paycheckConfig={current.paycheckConfig}
        />
      )}
    </div>
  );
}
