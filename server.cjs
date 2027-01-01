const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const crypto = require('crypto');
const path = require('path');
const bcrypt = require('bcryptjs');
const { PlaidClient, PlaidEnvironment } = require('plaid');
const { pool, initDb, loaders, savers, pushHistory, undo, redo, getHistoryCounts } = require('./db.cjs');

const app = express();

// Plaid client
const envMap = { sandbox: PlaidEnvironment.Sandbox, production: PlaidEnvironment.Production };
const plaidClient = new PlaidClient({
  clientId: process.env.PLAID_CLIENT_ID,
  secret: process.env.PLAID_SECRET,
  environment: envMap[process.env.PLAID_ENV || 'sandbox'],
});
const PORT = process.env.PORT || 3000;

// Trust Heroku's reverse proxy so secure cookies work
app.set('trust proxy', 1);

app.use(express.json({ limit: '5mb', strict: false }));
app.use(express.text({ limit: '5mb', type: 'text/plain' }));

// Session middleware — stored in PostgreSQL so sessions survive dyno restarts
app.use(session({
  store: new pgSession({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  },
}));

// Auth endpoints (before auth middleware)
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  try {
    const { rows } = await pool.query('SELECT * FROM users WHERE username = $1', [username.toLowerCase().trim()]);
    if (rows.length === 0) return res.status(401).json({ error: 'Invalid username or password' });
    const user = rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid username or password' });
    req.session.authenticated = true;
    req.session.userId = user.id;
    req.session.isAdmin = user.is_admin;
    res.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        isAdmin: user.is_admin,
        onboardingComplete: user.onboarding_complete,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ ok: true });
});

app.get('/api/auth-check', async (req, res) => {
  if (!req.session.authenticated || !req.session.userId) {
    return res.json({ authenticated: false });
  }
  try {
    const { rows } = await pool.query('SELECT id, username, display_name, is_admin, onboarding_complete FROM users WHERE id = $1', [req.session.userId]);
    if (rows.length === 0) return res.json({ authenticated: false });
    const user = rows[0];
    res.json({
      authenticated: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        isAdmin: user.is_admin,
        onboardingComplete: user.onboarding_complete,
      },
    });
  } catch (err) {
    res.json({ authenticated: false });
  }
});

// Auth middleware — protect all other /api routes
app.use('/api', (req, res, next) => {
  if (req.session.authenticated && req.session.userId) {
    req.userId = req.session.userId;
    return next();
  }
  res.status(401).json({ error: 'Not authenticated' });
});

// Static files (CSS/JS are fine to serve, the app itself checks auth)
app.use(express.static(path.join(__dirname, 'dist'), {
  etag: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  },
}));

// ── Admin endpoints ──

app.post('/api/admin/invite', async (req, res) => {
  if (!req.session.isAdmin) return res.status(403).json({ error: 'Admin only' });
  const { username, displayName, password } = req.body;
  if (!username || !displayName || !password) return res.status(400).json({ error: 'Username, display name, and password required' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      'INSERT INTO users (username, password_hash, display_name, is_admin, onboarding_complete) VALUES ($1, $2, $3, false, false) RETURNING id, username, display_name',
      [username.toLowerCase().trim(), hash, displayName.trim()]
    );
    res.json({ ok: true, user: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Username already taken' });
    console.error('Invite error:', err);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

app.get('/api/admin/users', async (req, res) => {
  if (!req.session.isAdmin) return res.status(403).json({ error: 'Admin only' });
  try {
    const { rows } = await pool.query('SELECT id, username, display_name, is_admin, onboarding_complete, created_at FROM users ORDER BY id');
    res.json(rows.map(u => ({
      id: u.id,
      username: u.username,
      displayName: u.display_name,
      isAdmin: u.is_admin,
      onboardingComplete: u.onboarding_complete,
      createdAt: u.created_at,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to list users' });
  }
});

app.delete('/api/admin/users/:id', async (req, res) => {
  if (!req.session.isAdmin) return res.status(403).json({ error: 'Admin only' });
  const targetId = parseInt(req.params.id);
  if (targetId === req.userId) return res.status(400).json({ error: 'Cannot delete yourself' });
  try {
    await pool.query('DELETE FROM users WHERE id = $1', [targetId]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ── Onboarding endpoint ──
app.post('/api/onboarding/complete', async (req, res) => {
  try {
    await pool.query('UPDATE users SET onboarding_complete = true WHERE id = $1', [req.userId]);
    req.session.onboardingComplete = true;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to complete onboarding' });
  }
});

// ── Plaid endpoints ──

// Create a link token for Plaid Link
app.post('/api/plaid/create-link-token', async (req, res) => {
  try {
    const response = await plaidClient.link.createToken({
      user: { client_user_id: `user-${req.userId}` },
      client_name: 'Budget Tracker',
      products: ['transactions'],
      country_codes: ['US'],
      language: 'en',
    });
    res.json({ link_token: response.link_token });
  } catch (err) {
    console.error('Plaid link token error:', err.message);
    res.status(500).json({ error: 'Failed to create link token' });
  }
});

// Exchange public token after user links an account
app.post('/api/plaid/exchange-token', async (req, res) => {
  try {
    const { public_token } = req.body;
    const exchangeResponse = await plaidClient.item.exchangePublicToken({ public_token });
    const access_token = exchangeResponse.access_token;
    const item_id = exchangeResponse.item_id;

    // Get institution info
    const itemResponse = await plaidClient.item.get({ access_token });
    const institutionId = itemResponse.item.institution_id;
    let institutionName = 'Unknown';
    if (institutionId) {
      try {
        const instResponse = await plaidClient.institutions.getById({
          institution_id: institutionId,
          country_codes: ['US'],
        });
        institutionName = instResponse.institution.name;
      } catch (e) { /* use default */ }
    }

    // Save item
    await pool.query(
      `INSERT INTO plaid_items (item_id, access_token, institution_name, user_id) VALUES ($1, $2, $3, $4)
       ON CONFLICT (item_id) DO UPDATE SET access_token = $2, institution_name = $3`,
      [item_id, access_token, institutionName, req.userId]
    );

    // Fetch and save accounts
    const accountsResponse = await plaidClient.accounts.get({ access_token });
    for (const acct of accountsResponse.accounts) {
      await pool.query(
        `INSERT INTO plaid_accounts (item_id, account_id, name, official_name, type, subtype, mask, current_balance, available_balance, balance_updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (account_id) DO UPDATE SET name=$3, official_name=$4, type=$5, subtype=$6, mask=$7, current_balance=$8, available_balance=$9, balance_updated_at=NOW()`,
        [item_id, acct.account_id, acct.name, acct.official_name, acct.type, acct.subtype, acct.mask,
         acct.balances.current, acct.balances.available]
      );
    }

    res.json({ ok: true, institution_name: institutionName });
  } catch (err) {
    console.error('Plaid exchange error:', err.message);
    res.status(500).json({ error: 'Failed to exchange token' });
  }
});

// Get all linked accounts (scoped to user)
app.get('/api/plaid/accounts', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.*, i.institution_name FROM plaid_accounts a
       JOIN plaid_items i ON i.item_id = a.item_id
       WHERE i.user_id = $1
       ORDER BY i.institution_name, a.name`,
      [req.userId]
    );
    res.json(rows.map(r => ({
      accountId: r.account_id,
      itemId: r.item_id,
      name: r.name,
      officialName: r.official_name,
      type: r.type,
      subtype: r.subtype,
      mask: r.mask,
      currentBalance: r.current_balance != null ? Number(r.current_balance) : null,
      availableBalance: r.available_balance != null ? Number(r.available_balance) : null,
      institution: r.institution_name,
      updatedAt: r.balance_updated_at,
    })));
  } catch (err) {
    console.error('Plaid accounts error:', err);
    res.status(500).json({ error: 'Failed to load accounts' });
  }
});

// Sync transactions (pull latest from Plaid)
app.post('/api/plaid/sync-transactions', async (req, res) => {
  try {
    const { rows: items } = await pool.query('SELECT item_id, access_token FROM plaid_items WHERE user_id = $1', [req.userId]);
    let totalCount = 0;

    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - 30);
    const start = startDate.toISOString().split('T')[0];
    const end = now.toISOString().split('T')[0];

    for (const item of items) {
      // Refresh balances
      const acctResp = await plaidClient.accounts.get({ access_token: item.access_token });
      for (const acct of acctResp.accounts) {
        await pool.query(
          `UPDATE plaid_accounts SET current_balance=$1, available_balance=$2, balance_updated_at=NOW() WHERE account_id=$3`,
          [acct.balances.current, acct.balances.available, acct.account_id]
        );
      }

      // Fetch transactions
      const txResp = await plaidClient.transactions.get({
        access_token: item.access_token,
        start_date: start,
        end_date: end,
        options: { count: 500 },
      });

      for (const tx of txResp.transactions) {
        await pool.query(
          `INSERT INTO plaid_transactions (account_id, transaction_id, name, amount, date, category, merchant_name, pending)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (transaction_id) DO UPDATE SET name=$3, amount=$4, date=$5, category=$6, merchant_name=$7, pending=$8`,
          [tx.account_id, tx.transaction_id, tx.name, tx.amount, tx.date,
           tx.personal_finance_category?.primary || (tx.category || []).join(', '),
           tx.merchant_name, tx.pending]
        );
      }
      totalCount += txResp.transactions.length;
    }

    res.json({ ok: true, count: totalCount });
  } catch (err) {
    console.error('Plaid sync error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to sync transactions' });
  }
});

// Get transactions
app.get('/api/plaid/transactions', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const { rows } = await pool.query(
      `SELECT t.*, a.name as account_name, a.mask, i.institution_name
       FROM plaid_transactions t
       JOIN plaid_accounts a ON a.account_id = t.account_id
       JOIN plaid_items i ON i.item_id = a.item_id
       WHERE i.user_id = $1 AND t.date >= $2
       ORDER BY t.date DESC, t.id DESC`,
      [req.userId, cutoff.toISOString().split('T')[0]]
    );
    res.json(rows.map(r => ({
      id: r.transaction_id,
      name: r.name,
      amount: Number(r.amount),
      date: r.date,
      category: r.category,
      merchantName: r.merchant_name,
      pending: r.pending,
      accountName: r.account_name,
      accountMask: r.mask,
      institution: r.institution_name,
    })));
  } catch (err) {
    console.error('Plaid transactions error:', err);
    res.status(500).json({ error: 'Failed to load transactions' });
  }
});

// Get Plaid-derived balances for auto-fill (bank balance from Navy Federal, Amex owed)
app.get('/api/plaid/balances', async (req, res) => {
  try {
    const { rows: accounts } = await pool.query(
      `SELECT a.*, i.institution_name FROM plaid_accounts a
       JOIN plaid_items i ON i.item_id = a.item_id
       WHERE i.user_id = $1`,
      [req.userId]
    );

    let bankBalance = null;
    let amexBalance = null;
    let amexOwed = null;

    for (const acct of accounts) {
      const inst = (acct.institution_name || '').toLowerCase();
      const name = (acct.name || '').toLowerCase();
      const type = (acct.type || '').toLowerCase();

      // Navy Federal checking/savings → bank balance
      if (inst.includes('navy federal') && (type === 'depository')) {
        // Use available balance if present, else current
        const bal = acct.available_balance != null ? Number(acct.available_balance) : Number(acct.current_balance);
        bankBalance = (bankBalance || 0) + bal;
      }

      // Amex credit card → amex balance + pending
      if (inst.includes('american express') || inst.includes('amex')) {
        const current = acct.current_balance != null ? Number(acct.current_balance) : 0;
        amexBalance = (amexBalance || 0) + current;

        // Sum pending transactions for this account
        const { rows: pendingTx } = await pool.query(
          `SELECT COALESCE(SUM(amount), 0) as total FROM plaid_transactions WHERE account_id = $1 AND pending = true`,
          [acct.account_id]
        );
        const pendingTotal = Number(pendingTx[0].total);
        amexOwed = (amexOwed || 0) + current + pendingTotal;
      }
    }

    res.json({ bankBalance, amexBalance, amexOwed });
  } catch (err) {
    console.error('Plaid balances error:', err);
    res.status(500).json({ error: 'Failed to get balances' });
  }
});

// Detect paychecks from Plaid transactions (Navy Federal deposits)
app.get('/api/plaid/detected-paychecks', async (req, res) => {
  try {
    // Look for incoming deposits (negative amounts in Plaid = money coming in)
    const { rows } = await pool.query(
      `SELECT t.name, t.amount, t.date, t.merchant_name, i.institution_name
       FROM plaid_transactions t
       JOIN plaid_accounts a ON a.account_id = t.account_id
       JOIN plaid_items i ON i.item_id = a.item_id
       WHERE i.user_id = $1
         AND LOWER(i.institution_name) LIKE '%navy federal%'
         AND t.amount < 0
         AND t.pending = false
       ORDER BY t.date DESC`,
      [req.userId]
    );

    const paychecks = [];
    for (const tx of rows) {
      const name = (tx.name || '').toLowerCase();
      const merchant = (tx.merchant_name || '').toLowerCase();
      const combined = name + ' ' + merchant;

      // Brandon keywords — any single keyword match is enough
      const brandonKeywords = ['crane', 'big b', 'payroll', 'salary', 'big b crane'];
      const isBrandon = brandonKeywords.some(kw => combined.includes(kw));

      let person = null;
      if (isBrandon) {
        person = 'Brandon';
      } else if (combined.includes('ach') || combined.includes('credit') || combined.includes('deposit') || combined.includes('direct dep')) {
        person = 'Chelsea';
      }

      if (person) {
        paychecks.push({
          person,
          amount: Math.abs(Number(tx.amount)),
          date: tx.date,
          description: tx.name,
        });
      }
    }

    res.json(paychecks);
  } catch (err) {
    console.error('Detected paychecks error:', err);
    res.status(500).json({ error: 'Failed to detect paychecks' });
  }
});

// Detect bill payments from Plaid transactions
app.get('/api/plaid/detected-bills', async (req, res) => {
  try {
    // Look for outgoing payments (positive amounts in Plaid = money going out)
    const { rows } = await pool.query(
      `SELECT t.name, t.amount, t.date, t.merchant_name, t.account_id, i.institution_name
       FROM plaid_transactions t
       JOIN plaid_accounts a ON a.account_id = t.account_id
       JOIN plaid_items i ON i.item_id = a.item_id
       WHERE i.user_id = $1
         AND t.amount > 0
         AND t.pending = false
       ORDER BY t.date DESC`,
      [req.userId]
    );

    // Load bills to match against
    const bills = await loaders.budget_bills(req.userId);

    // Define keyword → bill name mappings
    const billMatchers = [
      { keywords: ['champion', 'championmrt', 'mortgage'], billName: 'Mortgage' },
      { keywords: ['sofi'], billName: 'CC' },
      { keywords: ['weshare'], billName: 'Health Insurance' },
      { keywords: ['state farm'], billName: 'Car Insurance', multiPayment: true },
      { keywords: ['starlink'], billName: 'Starlink' },
      { keywords: ['transfer to loan'], billName: 'Boat' },
      { keywords: ['truist'], billName: 'Brinkley Payment' },
      { keywords: ['at&t'], billName: 'Internet' },
      { keywords: ['lazy nine', 'mud'], billName: 'Water' },
      { keywords: ['verizon'], billName: 'Phones' },
      { keywords: ['affirm'], billName: 'Treadmill' },
      { keywords: ['us department of education', 'dept of education', 'education'], billName: 'Student Loans', multiPayment: true },
      { keywords: ['pedernales'], billName: 'Electricity' },
    ];

    // Group payments by bill
    const byBill = {};
    for (const tx of rows) {
      const combined = ((tx.name || '') + ' ' + (tx.merchant_name || '')).toLowerCase();

      for (const matcher of billMatchers) {
        if (matcher.keywords.some(kw => combined.includes(kw))) {
          const bill = bills.find(b => b.name === matcher.billName);
          if (bill) {
            if (!byBill[bill.id]) {
              byBill[bill.id] = {
                billId: bill.id,
                billName: bill.name,
                billAmount: bill.amount,
                multiPayment: matcher.multiPayment || false,
                payments: [],
              };
            }
            byBill[bill.id].payments.push({
              amount: Number(tx.amount),
              date: tx.date,
              description: tx.name,
            });
          }
          break;
        }
      }
    }

    // Return grouped: each bill with its payments and totals
    const detected = Object.values(byBill).map(b => ({
      ...b,
      totalPaid: b.payments.reduce((s, p) => s + p.amount, 0),
      paymentCount: b.payments.length,
    }));

    res.json(detected);
  } catch (err) {
    console.error('Detected bills error:', err);
    res.status(500).json({ error: 'Failed to detect bills' });
  }
});

// Remove a linked institution
app.delete('/api/plaid/items/:itemId', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT access_token FROM plaid_items WHERE item_id = $1 AND user_id = $2', [req.params.itemId, req.userId]);
    if (rows.length > 0) {
      try { await plaidClient.item.remove({ access_token: rows[0].access_token }); } catch (e) { /* ok if already removed */ }
    }
    await pool.query('DELETE FROM plaid_items WHERE item_id = $1 AND user_id = $2', [req.params.itemId, req.userId]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Plaid delete error:', err);
    res.status(500).json({ error: 'Failed to remove item' });
  }
});

// PUT /api/data/version — no-op now (schema managed by normalized tables)
app.put('/api/data/version', (req, res) => res.json({ ok: true }));

// GET /api/data/:key — load from normalized tables
app.get('/api/data/:key', async (req, res) => {
  const key = req.params.key;
  try {
    if (loaders[key]) {
      const data = await loaders[key](req.userId);
      return res.json(data);
    }
    // Fallback to budget_data for playgrounds etc.
    const { rows } = await pool.query('SELECT value FROM budget_data WHERE key = $1', [key]);
    if (rows.length === 0) return res.status(404).json({ error: 'not found' });
    res.json(rows[0].value);
  } catch (err) {
    console.error(`GET /api/data/${key} error:`, err);
    res.status(500).json({ error: 'db error' });
  }
});

// POST /api/snapshot/:key — explicitly save a snapshot before making changes
app.post('/api/snapshot/:key', async (req, res) => {
  try {
    await pushHistory(req.params.key, req.userId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Snapshot failed' });
  }
});

// POST /api/snapshot-all — snapshot all budget keys at once (for multi-key changes like salary)
app.post('/api/snapshot-all', async (req, res) => {
  try {
    const keys = ['budget_bills', 'budget_debts', 'budget_months', 'budget_paycheck_config'];
    for (const key of keys) await pushHistory(key, req.userId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Snapshot failed' });
  }
});

// PUT or POST /api/data/:key — save to normalized tables (NO auto-history)
const upsertData = async (req, res) => {
  const key = req.params.key;
  try {
    if (savers[key]) {
      await savers[key](req.body, req.userId);
      return res.json({ ok: true });
    }
    await pool.query(
      `INSERT INTO budget_data (key, value, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
      [key, JSON.stringify(req.body)]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(`PUT /api/data/${key} error:`, err);
    res.status(500).json({ error: 'db error' });
  }
};
app.put('/api/data/:key', upsertData);
app.post('/api/data/:key', upsertData);

// Undo/Redo endpoints
app.post('/api/undo/:key', async (req, res) => {
  try {
    const snapshot = await undo(req.params.key, req.userId);
    if (snapshot === null) return res.status(404).json({ error: 'Nothing to undo' });
    res.json({ data: snapshot });
  } catch (err) {
    console.error('Undo error:', err);
    res.status(500).json({ error: 'Undo failed' });
  }
});

app.post('/api/redo/:key', async (req, res) => {
  try {
    const snapshot = await redo(req.params.key, req.userId);
    if (snapshot === null) return res.status(404).json({ error: 'Nothing to redo' });
    res.json({ data: snapshot });
  } catch (err) {
    console.error('Redo error:', err);
    res.status(500).json({ error: 'Redo failed' });
  }
});

app.get('/api/history/:key', async (req, res) => {
  try {
    const counts = await getHistoryCounts(req.params.key, req.userId);
    res.json(counts);
  } catch (err) {
    res.status(500).json({ error: 'History check failed' });
  }
});

// Summary: total undo/redo across all keys
app.get('/api/history-summary', async (req, res) => {
  try {
    const { rows: [u] } = await pool.query("SELECT COUNT(*) as c FROM history WHERE user_id = $1 AND type = 'undo'", [req.userId]);
    const { rows: [r] } = await pool.query("SELECT COUNT(*) as c FROM history WHERE user_id = $1 AND type = 'redo'", [req.userId]);
    res.json({ undoCount: parseInt(u.c), redoCount: parseInt(r.c) });
  } catch (err) {
    res.status(500).json({ error: 'History check failed' });
  }
});

// Undo the most recent change — restores all keys snapshotted within 2s of each other
app.post('/api/undo-latest', async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT id, data_key, created_at FROM history WHERE user_id = $1 AND type = 'undo' ORDER BY id DESC LIMIT 1", [req.userId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Nothing to undo' });

    const latest = rows[0];
    const cutoff = new Date(new Date(latest.created_at).getTime() - 2000);

    // Find all keys snapshotted around the same time
    const { rows: group } = await pool.query(
      "SELECT DISTINCT data_key FROM history WHERE user_id = $1 AND type = 'undo' AND created_at >= $2 ORDER BY data_key",
      [req.userId, cutoff]
    );

    const restored = {};
    for (const row of group) {
      const snapshot = await undo(row.data_key, req.userId);
      if (snapshot !== null) restored[row.data_key] = snapshot;
    }

    if (Object.keys(restored).length === 0) return res.status(404).json({ error: 'Nothing to undo' });
    res.json({ restored });
  } catch (err) {
    console.error('Undo-latest error:', err);
    res.status(500).json({ error: 'Undo failed' });
  }
});

// Redo the most recent undone change — restores all keys
app.post('/api/redo-latest', async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT id, data_key, created_at FROM history WHERE user_id = $1 AND type = 'redo' ORDER BY id DESC LIMIT 1", [req.userId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Nothing to redo' });

    const latest = rows[0];
    const cutoff = new Date(new Date(latest.created_at).getTime() - 2000);

    const { rows: group } = await pool.query(
      "SELECT DISTINCT data_key FROM history WHERE user_id = $1 AND type = 'redo' AND created_at >= $2 ORDER BY data_key",
      [req.userId, cutoff]
    );

    const restored = {};
    for (const row of group) {
      const snapshot = await redo(row.data_key, req.userId);
      if (snapshot !== null) restored[row.data_key] = snapshot;
    }

    if (Object.keys(restored).length === 0) return res.status(404).json({ error: 'Nothing to redo' });
    res.json({ restored });
  } catch (err) {
    console.error('Redo-latest error:', err);
    res.status(500).json({ error: 'Redo failed' });
  }
});

// ── Chat with tool-use (MCP-style) ──

// Budget tools the model can call to fetch only the data it needs
const chatTools = [
  {
    type: 'function',
    function: {
      name: 'get_bills',
      description: 'Get all monthly bills with name, amount, and category. Returns total and per-bill breakdown.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_debts',
      description: 'Get all debts grouped by type: vehicles, student loans, credit cards, medical. Includes balances and credit limits.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_paycheck_config',
      description: "Get paycheck configuration: pay amounts per earner.",
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_month',
      description: 'Get detailed budget data for a specific month including income, expenses, bills, adjustments, balances, and computed financials (carryover, final balance). Pass month name and year.',
      parameters: {
        type: 'object',
        properties: {
          month: { type: 'string', description: 'Month name, e.g. "January"' },
          year: { type: 'integer', description: 'Year, e.g. 2026' },
        },
        required: ['month', 'year'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_monthly_summary',
      description: 'Get a high-level summary of ALL months: income, expenses, final balance, and carryover chain. Use this for trend analysis, projections, or finding specific months.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_business_expenses',
      description: 'Get business expenses: totals by category and full item list with dates.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_schedule',
      description: "Get family schedule info: work rotation, holidays, school days off.",
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
];

// Tool handlers — each returns a string for the model
async function handleTool(name, args, scenarioData, userId) {
  const fmt = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

  // If scenarioData is provided, use it instead of DB (for playground what-if)
  if (scenarioData) return handleScenarioTool(name, args, scenarioData, fmt);

  if (name === 'get_bills') {
    const bills = await loaders.budget_bills(userId);
    const total = bills.reduce((s, b) => s + b.amount, 0);
    return `Monthly Bills (${fmt(total)}/mo total, ${bills.length} bills):\n` +
      bills.map(b => `  ${b.name}: ${fmt(b.amount)}/mo (${b.category})`).join('\n');
  }

  if (name === 'get_debts') {
    const debts = await loaders.budget_debts(userId);
    const all = Object.values(debts).flat();
    const total = all.reduce((s, d) => s + d.amount, 0);
    const lines = [
      ...debts.vehicles.map(d => `  Vehicle — ${d.name}: ${fmt(d.amount)}`),
      ...debts.studentLoans.map(d => `  Student Loan — ${d.name}: ${fmt(d.amount)}`),
      ...debts.creditCards.map(d => `  Credit Card — ${d.name}: ${fmt(d.amount)}${d.limit ? ` (limit ${fmt(d.limit)})` : ''}`),
      ...debts.medicalDebt.filter(d => d.amount > 0).map(d => `  Medical — ${d.name}: ${fmt(d.amount)}`),
    ];
    return `Debts (${fmt(total)} total):\n${lines.join('\n')}`;
  }

  if (name === 'get_paycheck_config') {
    const pc = await loaders.budget_paycheck_config(userId);
    return `Paycheck Config:\n  Brandon small (weekly): ${fmt(pc.brandonSmall)}\n  Brandon big (every 3rd week): ${fmt(pc.brandonBig)}\n  Chelsea (15th + last day): ${fmt(pc.chelseaPay)}`;
  }

  if (name === 'get_month') {
    const months = await loaders.budget_months(userId);
    const bills = await loaders.budget_bills(userId);
    const idx = months.findIndex(m => m.name === args.month && m.year === args.year);
    if (idx < 0) return `No data found for ${args.month} ${args.year}. Available months: ${months.map(m => `${m.name} ${m.year}`).join(', ')}`;
    const m = months[idx];
    // Compute carryover chain
    let carryover = 0;
    for (let i = 0; i < idx; i++) {
      carryover = computeMonth(months[i], bills, carryover).monthFinal;
    }
    const c = computeMonth(m, bills, carryover);
    const paycheckLines = m.paychecks.map(p => `  ${p.person} (${p.type}): ${fmt(p.amount)}${p.date ? ` on ${p.date}` : ''}`).join('\n');
    const expenseLines = (m.expenses || []).map(e => `  ${e.label}: ${fmt(e.amount)}`).join('\n');
    const adjLines = (m.adjustments || []).map(a => `  ${a.label}: ${fmt(a.amount)}`).join('\n');
    let result = `${m.name} ${m.year}:\n`;
    result += `  Carryover from previous: ${fmt(c.effectiveCarryover)}\n`;
    result += `  Paychecks (${fmt(c.totalIncome)}):\n${paycheckLines}\n`;
    if (c.bankBalance) result += `  Bank balance: ${fmt(c.bankBalance)}\n`;
    if (c.amexBalance) result += `  Amex balance: ${fmt(c.amexBalance)}\n`;
    result += `  Bills: ${fmt(c.activeBillsTotal)}\n`;
    if (expenseLines) result += `  Extra expenses (${fmt(c.extraExpenses)}):\n${expenseLines}\n`;
    if (adjLines) result += `  Adjustments (${fmt(c.adjustments)}):\n${adjLines}\n`;
    result += `  Total available: ${fmt(c.totalAvailable)}\n`;
    result += `  Total expenses: ${fmt(c.effectiveExpenses)}\n`;
    result += `  Month final balance: ${fmt(c.monthFinal)}`;
    if (m.notes) result += `\n  Notes: ${m.notes}`;
    return result;
  }

  if (name === 'get_monthly_summary') {
    const months = await loaders.budget_months(userId);
    const bills = await loaders.budget_bills(userId);
    let carryover = 0;
    const lines = months.map(m => {
      const c = computeMonth(m, bills, carryover);
      const brandonCount = m.paychecks.filter(p => p.person === 'Brandon').length;
      const chelseaCount = m.paychecks.filter(p => p.person === 'Chelsea').length;
      const line = `  ${m.name} ${m.year}: Income ${fmt(c.totalIncome)} (${brandonCount}B+${chelseaCount}C checks), Expenses ${fmt(c.effectiveExpenses)}, Final ${fmt(c.monthFinal)}`;
      carryover = c.monthFinal;
      return line;
    });
    const last = months.length > 0 ? carryover : 0;
    return `Monthly Summary (${months.length} months):\n${lines.join('\n')}\n\n  Ending balance: ${fmt(last)}`;
  }

  if (name === 'get_business_expenses') {
    const biz = await loaders.biz_expenses(userId);
    const items = biz.items || [];
    if (items.length === 0) return 'No business expenses recorded.';
    const total = items.reduce((s, i) => s + i.amount, 0);
    const byCategory = {};
    items.forEach(i => { byCategory[i.category] = (byCategory[i.category] || 0) + i.amount; });
    const catLines = Object.entries(byCategory).sort((a, b) => b[1] - a[1])
      .map(([cat, amt]) => `  ${cat}: ${fmt(amt)} (${Math.round(amt / total * 100)}%)`).join('\n');
    const itemLines = items.map(i => `  ${i.date || 'no date'} | ${i.description} | ${i.category} | ${fmt(i.amount)}`).join('\n');
    return `Business Expenses (${fmt(total)} total, ${items.length} items):\nBy category:\n${catLines}\nAll items:\n${itemLines}`;
  }

  if (name === 'get_schedule') {
    return getScheduleInfo();
  }

  return `Unknown tool: ${name}`;
}

// Playground what-if: use scenario data instead of DB
function handleScenarioTool(name, args, data, fmt) {
  if (name === 'get_bills') {
    const bills = data.bills || [];
    const total = bills.reduce((s, b) => s + b.amount, 0);
    return `[SCENARIO] Bills (${fmt(total)}/mo):\n` + bills.map(b => `  ${b.name}: ${fmt(b.amount)}/mo (${b.category})`).join('\n');
  }
  if (name === 'get_debts') {
    const debts = data.debts || { vehicles: [], studentLoans: [], creditCards: [], medicalDebt: [] };
    const all = Object.values(debts).flat();
    return `[SCENARIO] Debts (${fmt(all.reduce((s, d) => s + d.amount, 0))} total):\n` +
      all.map(d => `  ${d.name}: ${fmt(d.amount)}`).join('\n');
  }
  if (name === 'get_monthly_summary') {
    const months = data.months || [];
    const bills = data.bills || [];
    let carryover = 0;
    const lines = months.map(m => {
      const c = computeMonth(m, bills, carryover);
      const line = `  ${m.name} ${m.year}: Income ${fmt(c.totalIncome)}, Expenses ${fmt(c.effectiveExpenses)}, Final ${fmt(c.monthFinal)}`;
      carryover = c.monthFinal;
      return line;
    });
    return `[SCENARIO] Monthly Summary:\n${lines.join('\n')}`;
  }
  if (name === 'get_month') {
    const months = data.months || [];
    const bills = data.bills || [];
    const idx = months.findIndex(m => m.name === args.month && m.year === args.year);
    if (idx < 0) return `[SCENARIO] No data for ${args.month} ${args.year}`;
    let carryover = 0;
    for (let i = 0; i < idx; i++) carryover = computeMonth(months[i], bills, carryover).monthFinal;
    const c = computeMonth(months[idx], bills, carryover);
    return `[SCENARIO] ${args.month} ${args.year}: Income ${fmt(c.totalIncome)}, Expenses ${fmt(c.effectiveExpenses)}, Final ${fmt(c.monthFinal)}`;
  }
  if (name === 'get_paycheck_config') return '[SCENARIO] Paycheck config not available in scenario mode.';
  if (name === 'get_business_expenses') return '[SCENARIO] Business expenses not available in scenario mode.';
  if (name === 'get_schedule') return getScheduleInfo();
  return `Unknown tool: ${name}`;
}

// Shared month computation (mirrors computeMonth.js)
function computeMonth(month, bills, carryoverIn) {
  const paidBills = new Set(month.paidBills || []);
  const billOverrides = month.billOverrides || {};
  const billAmount = (bill) => billOverrides[bill.id] ?? bill.amount;
  const activeBillsTotal = bills.filter(b => !paidBills.has(b.id)).reduce((s, b) => s + billAmount(b), 0);
  const totalIncome = month.paychecks.reduce((s, p) => s + p.amount, 0);
  const bankBalance = month.bankBalance ?? 0;
  const amexBalance = month.amexBalance ?? 0;
  const extraExpenses = (month.expenses || []).reduce((s, e) => s + (e.amount ?? 0), 0);
  const totalExpenses = activeBillsTotal + extraExpenses;
  const adjustments = (month.adjustments || []).reduce((s, a) => s + a.amount, 0);
  const effectiveCarryover = month.carryoverOverride ?? carryoverIn;
  const effectiveIncome = month.incomeOverride ?? totalIncome;
  const effectiveExpenses = month.expensesOverride ?? totalExpenses;
  const totalAvailable = effectiveIncome + bankBalance - amexBalance + effectiveCarryover;
  const difference = totalAvailable - effectiveExpenses;
  const monthFinal = difference + adjustments;
  return { totalIncome, bankBalance, amexBalance, activeBillsTotal, extraExpenses, totalExpenses, adjustments, effectiveCarryover, effectiveIncome, effectiveExpenses, totalAvailable, difference, monthFinal };
}

function getScheduleInfo() {
  const ANCHOR = new Date(2026, 2, 26);
  const CYCLE = 21, WORK = 14;
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let diff = Math.floor((todayMid - ANCHOR) / 86400000);
  diff = ((diff % CYCLE) + CYCLE) % CYCLE;
  const brandonStatus = diff < WORK ? 'At Work' : 'Home';
  const daysLeft = diff < WORK ? WORK - diff : CYCLE - diff;

  return `Family Schedule:
  Brandon (dad): 14 days work / 7 days home rotation. Currently: ${brandonStatus} (${daysLeft} days left in stretch). Anchor: Mar 26 2026.
  Chelsea (mom): Off on federal holidays: New Year's, MLK Day, Memorial Day, Independence Day, Labor Day, Thanksgiving, Christmas.
  Maka & Jack (kids, Lake Travis ISD):
    2025-2026 days off: Sep 1 (Labor Day), Oct 10 & 13, Nov 24-28 (Thanksgiving), Dec 22-31 (Winter Break), Jan 1-2 & 5-7, Feb 13 & 16, Mar 16-20 (Spring Break), Mar 23, Apr 3, May 25 (Memorial Day), May 23-Aug 11 (Summer)
    2026-2027 days off: Sep 7 (Labor Day), Sep 21 (Yom Kippur), Oct 9 & 12, Oct 30, Nov 2 & 23-27 (Thanksgiving), Dec 18-31 (Winter Break), Jan 1 & 4-5 & 18 (MLK), Feb 11-12 & 15, Mar 15-19 (Spring Break), Mar 26, Apr 23 & 26, May 31 (Memorial Day), May 28-Jul 31 (Summer)
    Early release: Aug 13 2025, Sep 22, Oct 22, Dec 19, Feb 12, Mar 13, May 15, May 22 (last day 2026), May 27 (last day 2027)`;
}

// POST /api/chat — tool-use loop: model calls tools to fetch budget data on demand
app.post('/api/chat', async (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'OPENAI_API_KEY not set' });

  const { messages, scenarioData } = req.body;

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const systemPrompt = `You are a smart, helpful financial advisor and family assistant for a household budget app. Today is ${dateStr}.

You have tools to look up budget data on demand. Use them to answer questions — don't guess at numbers.
${scenarioData ? '\nIMPORTANT: This is a WHAT-IF SCENARIO. Data from tools reflects the scenario, not the real budget. Analyze based on scenario numbers only.' : ''}
Your job:
- Answer questions about their finances, schedule, and family logistics
- Give practical, specific advice with dollar amounts
- Run what-if scenarios when asked
- Be concise but thorough. Reference specific numbers from the data.

Start by calling the tools you need, then answer.`;

  try {
    const cleanMessages = (messages || []).map(m => ({
      role: String(m.role || 'user'),
      content: String(m.content || ''),
    }));

    let apiMessages = [
      { role: 'system', content: systemPrompt },
      ...cleanMessages,
    ];

    // Tool-use loop: let the model call tools until it produces a final response
    const MAX_ROUNDS = 5;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'gpt-4.1',
          messages: apiMessages,
          tools: chatTools,
          max_tokens: 2000,
        }),
      });

      if (!response.ok) {
        const err = await response.text();
        console.error('OpenAI error:', err);
        return res.status(500).json({ error: 'OpenAI API error' });
      }

      const data = await response.json();
      const choice = data.choices[0];
      apiMessages.push(choice.message);

      // If no tool calls, we have the final answer
      if (choice.finish_reason !== 'tool_calls' || !choice.message.tool_calls?.length) {
        return res.json({ reply: choice.message.content });
      }

      // Execute tool calls in parallel
      const toolResults = await Promise.all(
        choice.message.tool_calls.map(async (tc) => {
          const args = JSON.parse(tc.function.arguments || '{}');
          const result = await handleTool(tc.function.name, args, scenarioData || null, req.userId);
          return { role: 'tool', tool_call_id: tc.id, content: result };
        })
      );
      apiMessages.push(...toolResults);
    }

    // If we exhausted rounds, return whatever we have
    const lastAssistant = apiMessages.filter(m => m.role === 'assistant').pop();
    res.json({ reply: lastAssistant?.content || 'Sorry, I had trouble processing that request.' });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: 'Chat request failed' });
  }
});

// SPA fallback (must be last)
app.get('{*path}', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('DB init failed:', err);
    app.listen(PORT, () => console.log(`Server running on port ${PORT} (no DB)`));
  });
