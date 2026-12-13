import { useEffect, useState, useCallback } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import './App.css';
import { initialBills, initialDebts, initialMonths, brandonSmall, brandonBig, chelseaPaycheck, truckAllowance, generatePaychecks } from './data/budgetData';
import { usePersistedState, useSaveStatus } from './hooks/usePersistedState';
import Dashboard from './components/Dashboard';
import Bills from './components/Bills';
import MonthlyBudget from './components/MonthlyBudget';
import Debt from './components/Debt';
import SalaryCalc from './components/SalaryCalc';
import Playground from './components/Playground';
import Chat from './components/Chat';
import Schedule from './components/Schedule';
import BusinessExpenses from './components/BusinessExpenses';
import Login from './components/Login';
import UndoRedo from './components/UndoRedo';

// Inline SVG icons
const icons = {
  dashboard: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>,
  bills: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h8"/></svg>,
  monthly: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>,
  debt: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>,
  salary: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>,
  playground: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/></svg>,
  chat: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  schedule: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  business: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><path d="M12 12h.01"/></svg>,
};

const NAV_TOP = [
  { path: '/dashboard', label: 'Dashboard', icon: icons.dashboard },
];
const NAV_BUDGET = [
  { path: '/bills', label: 'Bills', icon: icons.bills },
  { path: '/monthly', label: 'Monthly', icon: icons.monthly },
  { path: '/debt', label: 'Debt', icon: icons.debt },
  { path: '/salary', label: 'Salary', icon: icons.salary },
];

function App() {
  const location = useLocation();
  const [authed, setAuthed] = useState(null);

  useEffect(() => {
    fetch('/api/auth-check').then(r => r.json()).then(d => setAuthed(d.authenticated)).catch(() => setAuthed(false));
  }, []);

  if (authed === null) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Loading...</div>;
  if (!authed) return <Login onLogin={() => setAuthed(true)} />;

  return <AuthenticatedApp onLogout={() => setAuthed(false)} />;
}

function SaveIndicator() {
  const saving = useSaveStatus();
  if (!saving) return null;
  return (
    <div style={{
      position: 'fixed', bottom: 16, right: 16, zIndex: 9999,
      background: '#f59e0b', color: '#000', padding: '6px 14px',
      borderRadius: 8, fontSize: 13, fontWeight: 600,
      boxShadow: '0 2px 8px rgba(0,0,0,0.2)', opacity: 0.9,
    }}>
      Saving...
    </div>
  );
}

function AuthenticatedApp({ onLogout }) {
  const [bills, setBillsRaw, snapshotBills, cancelBills, billsLoaded] = usePersistedState('budget_bills', initialBills);
  const [debts, setDebtsRaw, snapshotDebts, cancelDebts, debtsLoaded] = usePersistedState('budget_debts', initialDebts);
  const [months, setMonthsRaw, snapshotMonths, cancelMonths, monthsLoaded] = usePersistedState('budget_months', initialMonths);
  const [paycheckConfig, setPaycheckConfigRaw, snapshotPaycheck, cancelPaycheck, paycheckLoaded] = usePersistedState('budget_paycheck_config', {
    brandonSmall,
    brandonBig,
    chelseaPay: chelseaPaycheck,
    truckAllowance,
  });

  // Wrap setters to auto-snapshot before changes
  const setBills = useCallback((v) => { snapshotBills(); setBillsRaw(v); }, [snapshotBills, setBillsRaw]);
  const setDebts = useCallback((v) => { snapshotDebts(); setDebtsRaw(v); }, [snapshotDebts, setDebtsRaw]);
  const setMonths = useCallback((v) => { snapshotMonths(); setMonthsRaw(v); }, [snapshotMonths, setMonthsRaw]);
  const setPaycheckConfig = useCallback((v) => { snapshotPaycheck(); setPaycheckConfigRaw(v); }, [snapshotPaycheck, setPaycheckConfigRaw]);
  const [playgrounds, setPlaygrounds, , , playgroundsLoaded] = usePersistedState('budget_playgrounds', []);
  const [sitterCoverage, setSitterCoverage, , , sitterLoaded] = usePersistedState('sitter_coverage', {});
  const [chatMessages, setChatMessages] = useState([]);
  const [dashNote, setDashNote, , , dashLoaded] = usePersistedState('dash_note', '');
  const [bizExpenses, setBizExpenses, , , bizLoaded] = usePersistedState('biz_expenses', { items: [], categories: ['Transportation','Equipment','Office Supplies','Software','Meals & Entertainment','Travel','Professional Services','Marketing','Other'] });

  const allLoaded = billsLoaded && debtsLoaded && monthsLoaded && paycheckLoaded && playgroundsLoaded && sitterLoaded && dashLoaded && bizLoaded;

  // Migrate: ensure truck allowance is correctly applied to Brandon's first paycheck (2027+ only)
  // Uses base amount (small/big) + truck to set the correct value, preventing double-adds
  useEffect(() => {
    if (!allLoaded) return;
    const ta = paycheckConfig.truckAllowance ?? truckAllowance;
    const bSmall = paycheckConfig.brandonSmall;
    const bBig = paycheckConfig.brandonBig;
    let changed = false;
    const updated = months.map(m => {
      // Remove truck from pre-2027 months
      if (m.year < 2027) {
        const hasTruck = m.paychecks.some(p => p.hasTruck);
        if (!hasTruck) return m;
        changed = true;
        return { ...m, paychecks: m.paychecks.map(p => {
          if (!p.hasTruck) return p;
          const base = p.type === 'big' ? bBig : bSmall;
          return { ...p, amount: base, hasTruck: false };
        })};
      }
      const brandonChecks = m.paychecks.filter(p => p.person === 'Brandon');
      if (brandonChecks.length === 0) return m;
      const first = brandonChecks[0];
      const firstIdx = m.paychecks.indexOf(first);
      const base = first.type === 'big' ? bBig : bSmall;
      const correctAmount = base + ta;
      // Fix: set to exact correct amount (base + truck), not increment
      if (first.amount !== correctAmount || !first.hasTruck) {
        changed = true;
        const newPaychecks = [...m.paychecks];
        newPaychecks[firstIdx] = { ...first, amount: correctAmount, hasTruck: true };
        return { ...m, paychecks: newPaychecks };
      }
      return m;
    });
    if (changed) setMonthsRaw(updated);
  }, [allLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // One-time fix: delete bad 2028 months so they regenerate correctly
  useEffect(() => {
    if (!allLoaded) return;
    const bad2028 = months.filter(m => m.year === 2028 && (!m.expenses || m.expenses.length < 2));
    if (bad2028.length > 0) {
      setMonthsRaw(months.filter(m => m.year !== 2028));
    }
  }, [allLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-generate next year(s) months from most recent full year template
  // Ensures both next year and year after exist (so we always have 2 years ahead)
  useEffect(() => {
    if (!allLoaded) return;
    const now = new Date();
    const curYear = now.getFullYear();
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const excludeLabels = ['teeth', 'house', 'cc'];

    let updated = [...months];
    let changed = false;

    // Generate for next year and year after (always have current + 2 years)
    // Also regenerate if paychecks have wrong amounts (migration fix)
    const bSmall = paycheckConfig.brandonSmall ?? brandonSmall;
    const cPay = paycheckConfig.chelseaPay ?? chelseaPaycheck;
    for (const targetYear of [curYear + 1, curYear + 2]) {
      const existing = updated.filter(m => m.year === targetYear);
      // Check if existing months have correct paycheck amounts
      const needsRegen = existing.length > 0 && existing.some(m => {
        const chelseaCheck = m.paychecks.find(p => p.person === 'Chelsea');
        return chelseaCheck && Math.abs(chelseaCheck.amount - cPay) > 1;
      });
      if (needsRegen) {
        updated = updated.filter(m => m.year !== targetYear);
        changed = true;
      } else if (existing.length > 0) {
        continue;
      }

      // Use the year before target as template
      const templateYear = targetYear - 1;
      const templateMonths = updated.filter(m => m.year === templateYear);
      if (templateMonths.length === 0) continue;

      const maxId = Math.max(0, ...updated.map(m => m.id));
      const newMonths = monthNames.map((name, mi) => {
        const template = templateMonths.find(m => m.name === name);
        const expenses = template
          ? (template.expenses ?? []).map(e => ({ ...e }))
          : [{ label: 'Spending', amount: 2150 }];
        const adjustments = template
          ? (template.adjustments ?? []).filter(a => {
              const label = (a.label || '').toLowerCase();
              return !excludeLabels.some(ex => label.includes(ex));
            }).map(a => ({ ...a }))
          : [];
        const notes = template?.notes ?? '';
        return {
          id: maxId + mi + 1,
          name,
          year: targetYear,
          expenses,
          paychecks: generatePaychecks(targetYear, mi).map(p => {
            if (p.person === 'Brandon') {
              const base = p.type === 'big' ? (paycheckConfig.brandonBig ?? brandonBig) : (paycheckConfig.brandonSmall ?? brandonSmall);
              return p.hasTruck
                ? { ...p, amount: base + (paycheckConfig.truckAllowance ?? truckAllowance) }
                : { ...p, amount: base };
            }
            if (p.person === 'Chelsea') return { ...p, amount: paycheckConfig.chelseaPay ?? chelseaPaycheck };
            return p;
          }),
          adjustments,
          notes,
        };
      });

      updated = [...updated, ...newMonths];
      changed = true;
    }

    if (changed) setMonthsRaw(updated);
  }, [allLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!allLoaded) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
        Loading budget data...
      </div>
    );
  }


  return (
    <div className="app">
      <SaveIndicator />
      <nav className="sidebar">
        <a
          href="https://oconnor-family-apps-6174f5c525d6.herokuapp.com/"
          className="nav-item"
          style={{ margin: '0 8px 8px', textDecoration: 'none', fontSize: 13, gap: 8 }}
        >
          <span className="nav-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          </span>
          <span>Hub</span>
        </a>
        <div className="sidebar-logo">
          <div className="logo-mark">B&C</div>
          <div>
            <h1>Tracker</h1>
            <p>Make that Monaay</p>
          </div>
        </div>
        <div className="nav-section">
          {NAV_TOP.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', padding: '0 12px', marginBottom: 4 }}>
            Budget
          </div>
          {NAV_BUDGET.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', padding: '0 12px', marginBottom: 4 }}>
            Scenarios
          </div>
          <NavLink
            to="/playgrounds"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <span className="nav-icon">{icons.playground}</span>
            <span>What-If</span>
            {playgrounds.length > 0 && (
              <span style={{
                marginLeft: 'auto', fontSize: 11, fontWeight: 700,
                background: 'rgba(99,102,241,0.15)', color: 'var(--accent-hover)',
                borderRadius: 999, padding: '1px 7px',
              }}>
                {playgrounds.length}
              </span>
            )}
          </NavLink>
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', padding: '0 12px', marginBottom: 4 }}>
            Business
          </div>
          <NavLink
            to="/business"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <span className="nav-icon">{icons.business}</span>
            <span>Expenses</span>
            {bizExpenses.items?.length > 0 && (
              <span style={{
                marginLeft: 'auto', fontSize: 11, fontWeight: 700,
                background: 'rgba(99,102,241,0.15)', color: 'var(--accent-hover)',
                borderRadius: 999, padding: '1px 7px',
              }}>
                {bizExpenses.items.length}
              </span>
            )}
          </NavLink>
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', padding: '0 12px', marginBottom: 4 }}>
            Scheduling
          </div>
          <NavLink
            to="/schedule"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <span className="nav-icon">{icons.schedule}</span>
            <span>Family Schedule</span>
          </NavLink>
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', padding: '0 12px', marginBottom: 4 }}>
            AI
          </div>
          <NavLink
            to="/chat"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <span className="nav-icon">{icons.chat}</span>
            <span>Ask AI</span>
          </NavLink>
        </div>
        <div style={{ marginTop: 'auto', padding: '12px 8px' }}>
          <button
            className="logout-btn"
            onClick={async () => { await fetch('/api/logout', { method: 'POST' }); onLogout(); }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            Log Out
          </button>
        </div>
      </nav>

      <main className="main">
        {!location.pathname.startsWith('/chat') && <UndoRedo onRestore={(key, data) => {
          // Cancel ALL pending saves first to prevent overwrites
          cancelBills();
          cancelDebts();
          cancelMonths();
          cancelPaycheck();
          // Set new state
          const setters = {
            budget_bills: setBillsRaw,
            budget_debts: setDebtsRaw,
            budget_months: setMonthsRaw,
            budget_paycheck_config: setPaycheckConfigRaw,
          };
          if (setters[key]) {
            setters[key](data);
          }
        }} />}
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard bills={bills} debts={debts} months={months} dashNote={dashNote} setDashNote={setDashNote} />} />
          <Route path="/bills" element={<Bills bills={bills} setBills={setBills} />} />
          <Route path="/monthly" element={<MonthlyBudget bills={bills} months={months} setMonths={setMonths} paycheckConfig={paycheckConfig} />} />
          <Route path="/monthly/:monthSlug" element={<MonthlyBudget bills={bills} months={months} setMonths={setMonths} paycheckConfig={paycheckConfig} />} />
          <Route path="/debt" element={<Debt debts={debts} setDebts={setDebts} />} />
          <Route path="/salary" element={<SalaryCalc paycheckConfig={paycheckConfig} setPaycheckConfig={setPaycheckConfig} months={months} setMonths={setMonths} />} />
          <Route path="/chat" element={<Chat chatMessages={chatMessages} setChatMessages={setChatMessages} />} />
          <Route path="/business" element={<BusinessExpenses bizExpenses={bizExpenses} setBizExpenses={setBizExpenses} />} />
          <Route path="/schedule" element={<Schedule sitterCoverage={sitterCoverage} setSitterCoverage={setSitterCoverage} />} />
          <Route path="/playgrounds" element={
            <Playground
              playgrounds={playgrounds} setPlaygrounds={setPlaygrounds}
              mainBills={bills} mainDebts={debts} mainMonths={months} mainPaycheckConfig={paycheckConfig}
            />
          } />
          <Route path="/playgrounds/:pgId" element={
            <Playground
              playgrounds={playgrounds} setPlaygrounds={setPlaygrounds}
              mainBills={bills} mainDebts={debts} mainMonths={months} mainPaycheckConfig={paycheckConfig}
            />
          } />
        </Routes>
      </main>
    </div>
  );
}

export default App;
