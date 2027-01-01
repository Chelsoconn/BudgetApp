import { useState, useEffect } from 'react';

export default function AdminPanel() {
  const [users, setUsers] = useState([]);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const loadUsers = async () => {
    try {
      const res = await fetch('/api/admin/users');
      if (res.ok) setUsers(await res.json());
    } catch { /* ignore */ }
  };

  useEffect(() => { loadUsers(); }, []);

  const invite = async (e) => {
    e.preventDefault();
    if (!username.trim() || !displayName.trim() || !password.trim()) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/api/admin/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), displayName: displayName.trim(), password }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccess(`User "${displayName.trim()}" created! They can log in with username "${username.trim()}".`);
        setUsername('');
        setDisplayName('');
        setPassword('');
        loadUsers();
      } else {
        setError(data.error || 'Failed to create user');
      }
    } catch {
      setError('Connection error');
    } finally {
      setLoading(false);
    }
  };

  const deleteUser = async (id, name) => {
    if (!confirm(`Delete user "${name}" and ALL their data? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      if (res.ok) loadUsers();
    } catch { /* ignore */ }
  };

  return (
    <div style={{ maxWidth: 600, margin: '0 auto', padding: '24px 16px' }}>
      <h2 style={{ marginBottom: 24 }}>Manage Users</h2>

      <div style={{
        background: 'var(--card-bg)', borderRadius: 12, padding: 24, marginBottom: 24,
        border: '1px solid var(--card-border)',
      }}>
        <h3 style={{ marginBottom: 16 }}>Invite New User</h3>
        <form onSubmit={invite}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              type="text"
              placeholder="Username (for login)"
              value={username}
              onChange={e => setUsername(e.target.value)}
              style={{ padding: '10px 14px', fontSize: 14, borderRadius: 8, border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text)' }}
            />
            <input
              type="text"
              placeholder="Display Name"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              style={{ padding: '10px 14px', fontSize: 14, borderRadius: 8, border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text)' }}
            />
            <input
              type="text"
              placeholder="Temporary Password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              style={{ padding: '10px 14px', fontSize: 14, borderRadius: 8, border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text)' }}
            />
            {error && <div style={{ color: '#ef4444', fontSize: 13 }}>{error}</div>}
            {success && <div style={{ color: '#22c55e', fontSize: 13 }}>{success}</div>}
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !username.trim() || !displayName.trim() || !password.trim()}
              style={{ padding: '10px', fontSize: 14 }}
            >
              {loading ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </div>

      <div style={{
        background: 'var(--card-bg)', borderRadius: 12, padding: 24,
        border: '1px solid var(--card-border)',
      }}>
        <h3 style={{ marginBottom: 16 }}>Users</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {users.map(u => (
            <div key={u.id} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 14px', borderRadius: 8,
              background: 'var(--bg)', border: '1px solid var(--card-border)',
            }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {u.displayName}
                  {u.isAdmin && <span style={{ marginLeft: 8, fontSize: 11, color: '#f59e0b', fontWeight: 700 }}>ADMIN</span>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  @{u.username} {u.onboardingComplete ? '' : '(setup pending)'}
                </div>
              </div>
              {!u.isAdmin && (
                <button
                  onClick={() => deleteUser(u.id, u.displayName)}
                  style={{
                    background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer',
                    fontSize: 13, fontWeight: 600, padding: '4px 8px',
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
