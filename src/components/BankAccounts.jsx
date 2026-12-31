import { useState, useEffect, useCallback } from 'react';
import { usePlaidLink } from 'react-plaid-link';

function LinkButton({ onSuccess }) {
  const [linkToken, setLinkToken] = useState(null);

  useEffect(() => {
    fetch('/api/plaid/create-link-token', { method: 'POST' })
      .then(r => r.json())
      .then(d => setLinkToken(d.link_token))
      .catch(() => {});
  }, []);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: (publicToken) => {
      fetch('/api/plaid/exchange-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ public_token: publicToken }),
      })
        .then(r => r.json())
        .then(d => {
          if (d.ok) onSuccess(d.institution_name);
        });
    },
  });

  return (
    <button
      onClick={() => open()}
      disabled={!ready}
      style={{
        background: 'var(--accent)', color: '#fff', border: 'none',
        borderRadius: 10, padding: '10px 20px', fontWeight: 700,
        fontSize: 14, cursor: ready ? 'pointer' : 'default',
        opacity: ready ? 1 : 0.5,
      }}
    >
      + Link Account
    </button>
  );
}

const fmt = (n) => {
  if (n == null) return '--';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(n);
};

export default function BankAccounts() {
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [days, setDays] = useState(30);
  const [filterAccount, setFilterAccount] = useState('all');

  const loadData = useCallback(() => {
    fetch('/api/plaid/accounts').then(r => r.json()).then(setAccounts).catch(() => {});
    fetch(`/api/plaid/transactions?days=${days}`).then(r => r.json()).then(setTransactions).catch(() => {});
  }, [days]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await fetch('/api/plaid/sync-transactions', { method: 'POST' });
      loadData();
    } finally {
      setSyncing(false);
    }
  };

  const handleUnlink = async (itemId, name) => {
    if (!confirm(`Unlink ${name}? This removes all accounts and transactions from this institution.`)) return;
    await fetch(`/api/plaid/items/${itemId}`, { method: 'DELETE' });
    loadData();
  };

  const handleLinkSuccess = () => {
    loadData();
  };

  // Group accounts by institution
  const byInstitution = {};
  for (const a of accounts) {
    if (!byInstitution[a.institution]) byInstitution[a.institution] = { itemId: a.itemId, accounts: [] };
    byInstitution[a.institution].accounts.push(a);
  }

  const filtered = filterAccount === 'all'
    ? transactions
    : transactions.filter(t => t.accountName === filterAccount);

  return (
    <div style={{ padding: '24px 32px', maxWidth: 1100, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Bank Accounts</h2>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={handleSync}
            disabled={syncing || accounts.length === 0}
            style={{
              background: 'var(--card)', border: '1px solid var(--border)',
              borderRadius: 10, padding: '10px 20px', fontWeight: 600,
              fontSize: 14, cursor: 'pointer', color: 'var(--text)',
              opacity: syncing ? 0.5 : 1,
            }}
          >
            {syncing ? 'Syncing...' : 'Sync'}
          </button>
          <LinkButton onSuccess={handleLinkSuccess} />
        </div>
      </div>

      {/* Accounts cards */}
      {accounts.length === 0 ? (
        <div style={{
          background: 'var(--card)', border: '1px solid var(--border)',
          borderRadius: 16, padding: '48px 32px', textAlign: 'center',
          color: 'var(--text-muted)',
        }}>
          <p style={{ fontSize: 16, margin: '0 0 8px' }}>No accounts linked yet</p>
          <p style={{ fontSize: 13, margin: 0 }}>Click "Link Account" to connect your bank or credit card</p>
        </div>
      ) : (
        <>
          {Object.entries(byInstitution).map(([inst, { itemId, accounts: accts }]) => (
            <div key={inst} style={{
              background: 'var(--card)', border: '1px solid var(--border)',
              borderRadius: 16, padding: 20, marginBottom: 16,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{inst}</h3>
                <button
                  onClick={() => handleUnlink(itemId, inst)}
                  style={{
                    background: 'none', border: 'none', color: 'var(--danger)',
                    fontSize: 12, cursor: 'pointer', fontWeight: 600,
                  }}
                >
                  Unlink
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {accts.map(a => (
                  <div key={a.accountId} style={{
                    background: 'var(--bg)', borderRadius: 12, padding: 16,
                    border: '1px solid var(--border)',
                  }}>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>
                      {a.type} {a.subtype ? `- ${a.subtype}` : ''} {a.mask ? `(...${a.mask})` : ''}
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>
                      {a.officialName || a.name}
                    </div>
                    <div style={{ display: 'flex', gap: 16 }}>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Current</div>
                        <div style={{ fontSize: 18, fontWeight: 800 }}>{fmt(a.currentBalance)}</div>
                      </div>
                      {a.availableBalance != null && (
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Available</div>
                          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--success, #22c55e)' }}>{fmt(a.availableBalance)}</div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </>
      )}

      {/* Transactions */}
      {accounts.length > 0 && (
        <div style={{
          background: 'var(--card)', border: '1px solid var(--border)',
          borderRadius: 16, padding: 20, marginTop: 24,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              Transactions ({filtered.length})
            </h3>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <select
                value={filterAccount}
                onChange={e => setFilterAccount(e.target.value)}
                style={{
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 8, padding: '6px 10px', fontSize: 13, color: 'var(--text)',
                }}
              >
                <option value="all">All accounts</option>
                {accounts.map(a => (
                  <option key={a.accountId} value={a.name}>
                    {a.institution} - {a.name} (...{a.mask})
                  </option>
                ))}
              </select>
              <select
                value={days}
                onChange={e => setDays(Number(e.target.value))}
                style={{
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 8, padding: '6px 10px', fontSize: 13, color: 'var(--text)',
                }}
              >
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
                <option value={60}>60 days</option>
                <option value={90}>90 days</option>
              </select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 14, textAlign: 'center', padding: 20 }}>
              No transactions yet. Click "Sync" to pull in recent transactions.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border)' }}>
                    <th style={{ textAlign: 'left', padding: '8px 12px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Date</th>
                    <th style={{ textAlign: 'left', padding: '8px 12px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Description</th>
                    <th style={{ textAlign: 'left', padding: '8px 12px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Category</th>
                    <th style={{ textAlign: 'left', padding: '8px 12px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Account</th>
                    <th style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700, fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(tx => (
                    <tr key={tx.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{tx.date}</td>
                      <td style={{ padding: '10px 12px' }}>
                        {tx.merchantName || tx.name}
                        {tx.pending && <span style={{ marginLeft: 6, fontSize: 11, color: '#f59e0b', fontWeight: 600 }}>PENDING</span>}
                      </td>
                      <td style={{ padding: '10px 12px', color: 'var(--text-muted)', fontSize: 13 }}>{tx.category || '--'}</td>
                      <td style={{ padding: '10px 12px', fontSize: 13 }}>
                        {tx.institution} (...{tx.accountMask})
                      </td>
                      <td style={{
                        padding: '10px 12px', textAlign: 'right', fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: tx.amount < 0 ? 'var(--success, #22c55e)' : 'var(--text)',
                      }}>
                        {fmt(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
