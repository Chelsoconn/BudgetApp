import { useEffect, useState, useCallback } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import './App.css';
import { initialBills, initialDebts, initialMonths, brandonSmall, brandonBig, chelseaPaycheck, truckAllowance, generatePaychecks } from './data/budgetData';
import { usePersistedState, useSaveStatus } from './hooks/usePersistedState';
import { getBudgetNow } from './utils/budgetDate';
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
import BankAccounts from './components/BankAccounts';
import AdminPanel from './components/AdminPanel';
import OnboardingWizard from './components/OnboardingWizard';

// Theme management
function useTheme() {
  const [theme, setThemeState] = useState(() => localStorage.getItem('app_theme') || 'dark');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app_theme', theme);
  }, [theme]);
  return [theme, setThemeState];
}

function ThemeSwitcher({ theme, setTheme }) {
  return (
    <div className="theme-switcher">
      <button
        className={`theme-btn${theme === 'light' ? ' active' : ''}`}
        onClick={() => setTheme('light')}
        title="Light"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
      </button>
      <button
        className={`theme-btn${theme === 'dark' ? ' active' : ''}`}
        onClick={() => setTheme('dark')}
        title="Dark"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      </button>
      <button
        className={`theme-btn${theme === 'midnight' ? ' active' : ''}`}
        onClick={() => setTheme('midnight')}
        title="Midnight"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
      </button>
    </div>
  );
}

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
  bank: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18"/><path d="M3 10h18"/><path d="M12 3l9 7H3l9-7z"/><path d="M5 10v8"/><path d="M9 10v8"/><path d="M15 10v8"/><path d="M19 10v8"/></svg>,
};

const NAV_TOP = [
  { path: '/dashboard', label: 'Dashboard', icon: icons.dashboard },
];
const NAV_BUDGET = [
  { path: '/monthly', label: 'Monthly', icon: icons.monthly },
  { path: '/bills', label: 'Bills', icon: icons.bills },
  { path: '/salary', label: 'Salary', icon: icons.salary },
  { path: '/debt', label: 'Debt', icon: icons.debt },
];

function App() {
  const [user, setUser] = useState(undefined); // undefined = loading, null = not authed, object = authed

  // Apply saved theme immediately on app load
  useEffect(() => {
    const saved = localStorage.getItem('app_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
  }, []);

  useEffect(() => {
    fetch('/api/auth-check').then(r => r.json()).then(d => {
      setUser(d.authenticated ? d.user : null);
    }).catch(() => setUser(null));
  }, []);

  if (user === undefined) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Loading...</div>;
  if (!user) return <Login onLogin={(u) => setUser(u)} />;

  if (!user.onboardingComplete) {
    return <OnboardingWizard user={user} onComplete={() => setUser({ ...user, onboardingComplete: true })} onLogout={() => setUser(null)} />;
  }

  return <AuthenticatedApp user={user} onLogout={() => setUser(null)} />;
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

function AuthenticatedApp({ user, onLogout }) {
  const [theme, setTheme] = useTheme();
  const location = useLocation();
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

  // Auto-generate next year(s) months from most recent full year template
  // Ensures both next year and year after exist (so we always have 2 years ahead)
  useEffect(() => {
    if (!allLoaded) return;
    const { year: curYear } = getBudgetNow();
    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const excludeLabels = ['teeth', 'house', 'cc'];

    let updated = [...months];
    let changed = false;

    // Generate for next year and year after (always have current + 2 years)
    // Also regenerate if paychecks have wrong amounts (migration fix)
    const eNames = paycheckConfig.earnerNames || ['Brandon', 'Chelsea'];
    const e1Name = eNames[0];
    const e2Name = eNames[1];
    const bSmall = paycheckConfig.brandonSmall ?? brandonSmall;
    const cPay = paycheckConfig.chelseaPay ?? chelseaPaycheck;
    for (const targetYear of [curYear + 1, curYear + 2]) {
      const existing = updated.filter(m => m.year === targetYear);
      // Check if existing months have correct paycheck amounts
      if (existing.length > 0) {
        // Fix individual months with empty paychecks or missing expenses
        let fixedAny = false;
        updated = updated.map(m => {
          if (m.year !== targetYear) return m;
          const fixes = {};
          if (!m.paychecks || m.paychecks.length === 0) {
            const mi = monthNames.indexOf(m.name);
            fixes.paychecks = generatePaychecks(targetYear, mi).map(p => {
              if (p.person === 'Brandon' || p.person === e1Name) {
                const base = p.type === 'big' ? (paycheckConfig.brandonBig ?? brandonBig) : bSmall;
                return p.hasTruck ? { ...p, amount: base + (paycheckConfig.truckAllowance ?? truckAllowance) } : { ...p, amount: base };
              }
              if (p.person === 'Chelsea' || p.person === e2Name) return { ...p, amount: cPay };
              return p;
            });
          }
          if (!m.expenses || m.expenses.length === 0) {
            // Copy expenses from same month in template year
            const templateMonth = updated.find(t => t.year === targetYear - 1 && t.name === m.name);
            fixes.expenses = templateMonth
              ? (templateMonth.expenses ?? []).map(e => ({ ...e }))
              : [{ label: 'Spending', amount: 2150 }];
          }
          // Ensure hasTruck flag exists on first earner1 paycheck for 2027+
          if (targetYear >= 2027 && m.paychecks && m.paychecks.length > 0 && !m.paychecks.some(p => p.hasTruck)) {
            const firstBrandonIdx = m.paychecks.findIndex(p => p.person === 'Brandon' || p.person === e1Name);
            if (firstBrandonIdx >= 0) {
              fixes.paychecks = (fixes.paychecks || [...m.paychecks]).map((p, i) =>
                i === firstBrandonIdx ? { ...p, hasTruck: true } : p
              );
            }
          }
          if (Object.keys(fixes).length === 0) return m;
          fixedAny = true;
          return { ...m, ...fixes };
        });
        if (fixedAny) changed = true;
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
            if (p.person === 'Brandon' || p.person === e1Name) {
              const base = p.type === 'big' ? (paycheckConfig.brandonBig ?? brandonBig) : (paycheckConfig.brandonSmall ?? brandonSmall);
              return p.hasTruck
                ? { ...p, amount: base + (paycheckConfig.truckAllowance ?? truckAllowance) }
                : { ...p, amount: base };
            }
            if (p.person === 'Chelsea' || p.person === e2Name) return { ...p, amount: paycheckConfig.chelseaPay ?? chelseaPaycheck };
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
        <div className="sidebar-logo">
          <div className="logo-mark">B<span style={{ fontSize: 10, opacity: 0.7, margin: '0 1px' }}>&</span>C</div>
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
        <div className="nav-section" style={{ borderTop: '1px solid var(--sidebar-border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sidebar-text)', padding: '0 12px', marginBottom: 4 }}>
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
        <div className="nav-section" style={{ borderTop: '1px solid var(--sidebar-border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sidebar-text)', padding: '0 12px', marginBottom: 4 }}>
            Banking
          </div>
          <NavLink
            to="/accounts"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <span className="nav-icon">{icons.bank}</span>
            <span>Accounts</span>
          </NavLink>
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--sidebar-border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sidebar-text)', padding: '0 12px', marginBottom: 4 }}>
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
        <div className="nav-section" style={{ borderTop: '1px solid var(--sidebar-border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sidebar-text)', padding: '0 12px', marginBottom: 4 }}>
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
                background: 'var(--sidebar-active-bg)', color: 'var(--sidebar-text-active)',
                borderRadius: 999, padding: '1px 7px',
              }}>
                {bizExpenses.items.length}
              </span>
            )}
          </NavLink>
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--sidebar-border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sidebar-text)', padding: '0 12px', marginBottom: 4 }}>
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
                background: 'var(--sidebar-active-bg)', color: 'var(--sidebar-text-active)',
                borderRadius: 999, padding: '1px 7px',
              }}>
                {playgrounds.length}
              </span>
            )}
          </NavLink>
        </div>
        <div className="nav-section" style={{ borderTop: '1px solid var(--sidebar-border)', marginTop: 4, paddingTop: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sidebar-text)', padding: '0 12px', marginBottom: 4 }}>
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
        <div style={{ marginTop: 'auto', padding: '12px 8px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {user.isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              style={{ fontSize: 13 }}
            >
              <span className="nav-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
              </span>
              <span>Manage Users</span>
            </NavLink>
          )}
          <div style={{ fontSize: 12, color: 'var(--sidebar-text)', padding: '0 12px', opacity: 0.7 }}>
            {user.displayName}
          </div>
          <ThemeSwitcher theme={theme} setTheme={setTheme} />
          <button
            className="logout-btn"
            onClick={async () => { await fetch('/api/logout', { method: 'POST' }); onLogout(); }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            Log Out
          </button>
        </div>
      </nav>

      <div className="mobile-theme-switcher">
        <ThemeSwitcher theme={theme} setTheme={setTheme} />
      </div>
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
          <Route path="/dashboard" element={<Dashboard bills={bills} debts={debts} months={months} dashNote={dashNote} setDashNote={setDashNote} paycheckConfig={paycheckConfig} />} />
          <Route path="/bills" element={<Bills bills={bills} setBills={setBills} />} />
          <Route path="/monthly" element={<MonthlyBudget bills={bills} months={months} setMonths={setMonths} paycheckConfig={paycheckConfig} />} />
          <Route path="/monthly/:monthSlug" element={<MonthlyBudget bills={bills} months={months} setMonths={setMonths} paycheckConfig={paycheckConfig} />} />
          <Route path="/debt" element={<Debt debts={debts} setDebts={setDebts} />} />
          <Route path="/accounts" element={<BankAccounts />} />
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
          {user.isAdmin && <Route path="/admin" element={<AdminPanel />} />}
        </Routes>
      </main>
    </div>
  );
}

export default App;
