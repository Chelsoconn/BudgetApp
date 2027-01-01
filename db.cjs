const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false,
});

async function initDb() {
  // Users table (must be first — other tables reference it)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      is_admin BOOLEAN DEFAULT false,
      onboarding_complete BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bills (
      id INT PRIMARY KEY,
      name TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      category TEXT DEFAULT 'Other',
      sort_order INT DEFAULT 0
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS debts (
      id SERIAL PRIMARY KEY,
      app_id INT NOT NULL,
      name TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      debt_type TEXT NOT NULL,
      credit_limit NUMERIC(12,2)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS months (
      id SERIAL PRIMARY KEY,
      app_id INT NOT NULL,
      name TEXT NOT NULL,
      year INT NOT NULL,
      notes TEXT DEFAULT '',
      bank_balance NUMERIC(12,2),
      amex_balance NUMERIC(12,2),
      amex_owed NUMERIC(12,2),
      safe_zone NUMERIC(12,2),
      carryover_override NUMERIC(12,2),
      income_override NUMERIC(12,2),
      expenses_override NUMERIC(12,2),
      sort_order INT DEFAULT 0,
      UNIQUE(app_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS paycheck_templates (
      id SERIAL PRIMARY KEY,
      person TEXT NOT NULL,
      pay_type TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      UNIQUE (person, pay_type)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS paychecks (
      id SERIAL PRIMARY KEY,
      month_id INT NOT NULL REFERENCES months(id) ON DELETE CASCADE,
      template_id INT NOT NULL REFERENCES paycheck_templates(id),
      pay_date TEXT DEFAULT '',
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      has_truck BOOLEAN NOT NULL DEFAULT false
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS month_expenses (
      id SERIAL PRIMARY KEY,
      month_id INT NOT NULL REFERENCES months(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS month_adjustments (
      id SERIAL PRIMARY KEY,
      month_id INT NOT NULL REFERENCES months(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS month_paid_bills (
      id SERIAL PRIMARY KEY,
      month_id INT NOT NULL REFERENCES months(id) ON DELETE CASCADE,
      bill_id INT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
      UNIQUE (month_id, bill_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS month_bill_overrides (
      id SERIAL PRIMARY KEY,
      month_id INT NOT NULL REFERENCES months(id) ON DELETE CASCADE,
      bill_id INT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
      amount NUMERIC(12,2) NOT NULL,
      UNIQUE (month_id, bill_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      id SERIAL PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      value TEXT NOT NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sitter_days (
      id SERIAL PRIMARY KEY,
      date_key TEXT NOT NULL UNIQUE,
      covered BOOLEAN DEFAULT false,
      note TEXT DEFAULT ''
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS biz_categories (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS biz_expenses (
      id SERIAL PRIMARY KEY,
      description TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      category_id INT REFERENCES biz_categories(id),
      expense_date TEXT DEFAULT '',
      app_id BIGINT
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS history (
      id SERIAL PRIMARY KEY,
      data_key TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'undo',
      snapshot JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_history_key_type ON history(data_key, type, id DESC)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS playgrounds (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL DEFAULT '{}'
    )
  `);

  // Plaid tables
  await pool.query(`
    CREATE TABLE IF NOT EXISTS plaid_items (
      id SERIAL PRIMARY KEY,
      item_id TEXT NOT NULL UNIQUE,
      access_token TEXT NOT NULL,
      institution_name TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS plaid_accounts (
      id SERIAL PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES plaid_items(item_id) ON DELETE CASCADE,
      account_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      official_name TEXT,
      type TEXT,
      subtype TEXT,
      mask TEXT,
      current_balance NUMERIC(12,2),
      available_balance NUMERIC(12,2),
      balance_updated_at TIMESTAMPTZ
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS plaid_transactions (
      id SERIAL PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES plaid_accounts(account_id) ON DELETE CASCADE,
      transaction_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL,
      date TEXT NOT NULL,
      category TEXT,
      merchant_name TEXT,
      pending BOOLEAN DEFAULT false
    )
  `);

  // Migrations: add new columns if they don't exist
  await pool.query(`ALTER TABLE bills ADD COLUMN IF NOT EXISTS end_date TEXT`);
  await pool.query(`ALTER TABLE debts ADD COLUMN IF NOT EXISTS monthly_payment NUMERIC(12,2)`);
  await pool.query(`ALTER TABLE debts ADD COLUMN IF NOT EXISTS interest_rate NUMERIC(6,3)`);
  await pool.query(`ALTER TABLE debts ADD COLUMN IF NOT EXISTS payoff_date TEXT`);
  await pool.query(`ALTER TABLE paychecks ADD COLUMN IF NOT EXISTS has_truck BOOLEAN NOT NULL DEFAULT false`);

  // ── Multi-user migration ──

  // Seed admin user FIRST (before adding FK columns that reference users)
  const { rows: existingUsers } = await pool.query('SELECT id FROM users LIMIT 1');
  if (existingUsers.length === 0) {
    const appPassword = process.env.APP_PASSWORD || 'admin';
    const hash = await bcrypt.hash(appPassword, 10);
    await pool.query(
      `INSERT INTO users (id, username, password_hash, display_name, is_admin, onboarding_complete)
       VALUES (1, 'admin', $1, 'Admin', true, true)
       ON CONFLICT (id) DO NOTHING`,
      [hash]
    );
    await pool.query(`SELECT setval('users_id_seq', (SELECT COALESCE(MAX(id),0) FROM users))`);
  }

  // Add user_id to all data tables (DEFAULT 1 requires user 1 to exist)
  const tablesNeedingUserId = [
    'bills', 'debts', 'months', 'paycheck_templates', 'settings',
    'sitter_days', 'biz_categories', 'biz_expenses', 'history',
    'playgrounds', 'plaid_items',
  ];
  for (const table of tablesNeedingUserId) {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS user_id INT REFERENCES users(id) ON DELETE CASCADE DEFAULT 1`);
  }

  // Backfill user_id = 1 for any existing rows that have NULL
  for (const table of tablesNeedingUserId) {
    await pool.query(`UPDATE ${table} SET user_id = 1 WHERE user_id IS NULL`);
  }

  // Fix unique constraints that need user_id scoping
  // paycheck_templates: unique(person, pay_type) → unique(person, pay_type, user_id)
  try {
    await pool.query(`ALTER TABLE paycheck_templates DROP CONSTRAINT IF EXISTS paycheck_templates_person_pay_type_key`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS paycheck_templates_user_person_type ON paycheck_templates(user_id, person, pay_type)`);
  } catch (e) { /* constraint may already be updated */ }

  // settings: unique(key) → unique(key, user_id)
  try {
    await pool.query(`ALTER TABLE settings DROP CONSTRAINT IF EXISTS settings_key_key`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS settings_user_key ON settings(user_id, key)`);
  } catch (e) { /* may already be updated */ }

  // sitter_days: unique(date_key) → unique(date_key, user_id)
  try {
    await pool.query(`ALTER TABLE sitter_days DROP CONSTRAINT IF EXISTS sitter_days_date_key_key`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS sitter_days_user_date ON sitter_days(user_id, date_key)`);
  } catch (e) { /* may already be updated */ }

  // biz_categories: unique(name) → unique(name, user_id)
  try {
    await pool.query(`ALTER TABLE biz_categories DROP CONSTRAINT IF EXISTS biz_categories_name_key`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS biz_categories_user_name ON biz_categories(user_id, name)`);
  } catch (e) { /* may already be updated */ }

  // months: unique(app_id) → unique(app_id, user_id)
  try {
    await pool.query(`ALTER TABLE months DROP CONSTRAINT IF EXISTS months_app_id_unique`);
    await pool.query(`DROP INDEX IF EXISTS months_app_id_unique`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS months_user_app_id ON months(user_id, app_id)`);
  } catch (e) { /* may already be updated */ }

  // bills: id was a global PK — need to allow same id across users
  // Change PK from (id) to a serial + unique(user_id, id)
  try {
    // Check if bills_pkey is still just (id) — if so, migrate
    const { rows: pkCols } = await pool.query(`
      SELECT a.attname FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = 'bills'::regclass AND i.indisprimary
    `);
    if (pkCols.length === 1 && pkCols[0].attname === 'id') {
      // Drop FKs that reference bills(id), change PK, recreate FKs
      await pool.query(`ALTER TABLE month_paid_bills DROP CONSTRAINT IF EXISTS month_paid_bills_bill_id_fkey`);
      await pool.query(`ALTER TABLE month_bill_overrides DROP CONSTRAINT IF EXISTS month_bill_overrides_bill_id_fkey`);
      await pool.query(`ALTER TABLE bills DROP CONSTRAINT bills_pkey`);
      await pool.query(`ALTER TABLE bills ADD PRIMARY KEY (user_id, id)`);
      // Recreate FKs is not needed — bill_id references are within the same user's data
      // and the month delete cascades handle cleanup
    }
  } catch (e) { /* may already be migrated */ }
}

// ── Read helpers: assemble normalized data into JSON shapes the frontend expects ──
// All loaders/savers now take userId as first (or last) parameter

async function loadBills(userId) {
  const { rows } = await pool.query('SELECT * FROM bills WHERE user_id = $1 ORDER BY sort_order', [userId]);
  return rows.map(r => ({ id: r.id, name: r.name, amount: Number(r.amount), category: r.category, ...(r.end_date ? { endDate: r.end_date } : {}) }));
}

async function loadDebts(userId) {
  const { rows } = await pool.query('SELECT * FROM debts WHERE user_id = $1 ORDER BY id', [userId]);
  const result = { house: [], vehicles: [], studentLoans: [], creditCards: [], personalLoans: [], medicalDebt: [] };
  const typeMap = { house: 'house', vehicle: 'vehicles', student_loan: 'studentLoans', credit_card: 'creditCards', personal_loan: 'personalLoans', medical: 'medicalDebt' };
  for (const r of rows) {
    const arr = result[typeMap[r.debt_type]];
    if (arr) arr.push({
      id: r.app_id, name: r.name, amount: Number(r.amount),
      ...(r.credit_limit ? { limit: Number(r.credit_limit) } : {}),
      ...(r.monthly_payment ? { monthlyPayment: Number(r.monthly_payment) } : {}),
      ...(r.interest_rate ? { interestRate: Number(r.interest_rate) } : {}),
      ...(r.payoff_date ? { payoffDate: r.payoff_date } : {}),
    });
  }
  // Load section notes
  try {
    const { rows: noteRows } = await pool.query("SELECT value FROM budget_data WHERE key = 'debt_notes'");
    if (noteRows.length > 0) Object.assign(result, noteRows[0].value);
  } catch (e) { /* ignore if no notes yet */ }
  return result;
}

async function loadMonths(userId) {
  const { rows: monthRows } = await pool.query('SELECT * FROM months WHERE user_id = $1 ORDER BY sort_order', [userId]);

  // Build template lookup: template_id -> {person, pay_type}
  const { rows: tmplRows } = await pool.query('SELECT id, person, pay_type FROM paycheck_templates WHERE user_id = $1', [userId]);
  const tmplMap = {};
  for (const t of tmplRows) tmplMap[t.id] = { person: t.person, payType: t.pay_type };

  const result = [];
  for (const m of monthRows) {
    const { rows: paychecks } = await pool.query('SELECT * FROM paychecks WHERE month_id = $1 ORDER BY id', [m.id]);
    const { rows: expenses } = await pool.query('SELECT * FROM month_expenses WHERE month_id = $1 ORDER BY id', [m.id]);
    const { rows: adjustments } = await pool.query('SELECT * FROM month_adjustments WHERE month_id = $1 ORDER BY id', [m.id]);
    const { rows: paidBills } = await pool.query(
      'SELECT bill_id FROM month_paid_bills WHERE month_id = $1', [m.id]);
    const { rows: overrides } = await pool.query(
      'SELECT bill_id, amount FROM month_bill_overrides WHERE month_id = $1', [m.id]);

    const month = {
      id: m.app_id, name: m.name, year: m.year, notes: m.notes || '',
      paychecks: paychecks.map(p => {
        const tmpl = tmplMap[p.template_id] || { person: 'Brandon', payType: 'small' };
        const obj = { date: p.pay_date, amount: Number(p.amount), person: tmpl.person, type: tmpl.payType };
        if (p.has_truck) obj.hasTruck = true;
        return obj;
      }),
      expenses: expenses.map(e => ({ label: e.label, amount: Number(e.amount) })),
      adjustments: adjustments.map(a => ({ label: a.label, amount: Number(a.amount) })),
      paidBills: paidBills.map(p => p.bill_id),
      billOverrides: Object.fromEntries(overrides.map(o => [String(o.bill_id), Number(o.amount)])),
    };
    if (m.bank_balance !== null) month.bankBalance = Number(m.bank_balance);
    if (m.amex_balance !== null) month.amexBalance = Number(m.amex_balance);
    if (m.amex_owed !== null) month.amexOwed = Number(m.amex_owed);
    if (m.safe_zone !== null) month.safeZone = Number(m.safe_zone);
    if (m.carryover_override !== null) month.carryoverOverride = Number(m.carryover_override);
    if (m.income_override !== null) month.incomeOverride = Number(m.income_override);
    if (m.expenses_override !== null) month.expensesOverride = Number(m.expenses_override);
    result.push(month);
  }
  return result;
}

async function loadPaycheckConfig(userId) {
  const { rows } = await pool.query('SELECT person, pay_type, amount FROM paycheck_templates WHERE user_id = $1', [userId]);
  const map = {};
  const earnerNames = [];
  for (const r of rows) {
    map[`${r.person}_${r.pay_type}`] = Number(r.amount);
    if (!earnerNames.includes(r.person)) earnerNames.push(r.person);
  }
  return {
    brandonSmall: map['Brandon_small'] || map[`${earnerNames[0]}_small`] || 0,
    brandonBig: map['Brandon_big'] || map[`${earnerNames[0]}_big`] || 0,
    chelseaPay: map['Chelsea_regular'] || map[`${earnerNames[1]}_regular`] || 0,
    earnerNames: earnerNames.length > 0 ? earnerNames : ['Earner 1'],
  };
}

async function loadDashNote(userId) {
  const { rows } = await pool.query("SELECT value FROM settings WHERE user_id = $1 AND key = 'dash_note'", [userId]);
  return rows.length > 0 ? rows[0].value : '';
}

async function loadSitterCoverage(userId) {
  const { rows } = await pool.query('SELECT * FROM sitter_days WHERE user_id = $1', [userId]);
  const result = {};
  for (const r of rows) result[r.date_key] = { covered: r.covered, note: r.note || '' };
  return result;
}

async function loadBizExpenses(userId) {
  const { rows: cats } = await pool.query('SELECT name FROM biz_categories WHERE user_id = $1 ORDER BY id', [userId]);
  const { rows: items } = await pool.query(
    'SELECT e.*, c.name AS category_name FROM biz_expenses e LEFT JOIN biz_categories c ON c.id = e.category_id WHERE e.user_id = $1 ORDER BY e.id',
    [userId]
  );
  return {
    categories: cats.map(c => c.name),
    items: items.map(i => ({ id: i.app_id || i.id, description: i.description, amount: Number(i.amount), category: i.category_name || 'Other', date: i.expense_date })),
  };
}

// ── Write helpers: decompose frontend JSON into normalized rows ──
// All save functions use transactions so a crash mid-save can't leave partial data.

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await fn(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function saveBills(bills, userId) {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1002)');
    await client.query('DELETE FROM bills WHERE user_id = $1', [userId]);
    for (let i = 0; i < bills.length; i++) {
      const b = bills[i];
      await client.query('INSERT INTO bills (id, name, amount, category, sort_order, end_date, user_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [b.id, b.name, b.amount, b.category || 'Other', i, b.endDate || null, userId]);
    }
  });
}

async function saveDebts(debts, userId) {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1003)');
    await client.query('DELETE FROM debts WHERE user_id = $1', [userId]);
    const types = { house: 'house', vehicles: 'vehicle', studentLoans: 'student_loan', creditCards: 'credit_card', personalLoans: 'personal_loan', medicalDebt: 'medical' };
    for (const [key, type] of Object.entries(types)) {
      for (const d of (debts[key] || [])) {
        await client.query('INSERT INTO debts (app_id, name, amount, debt_type, credit_limit, monthly_payment, interest_rate, payoff_date, user_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
          [d.id, d.name, d.amount, type, d.limit || null, d.monthlyPayment || null, d.interestRate || null, d.payoffDate || null, userId]);
      }
    }
    // Save section notes
    const notes = {};
    for (const key of Object.keys(debts)) {
      if (key.endsWith('Notes') || key === 'houseEstimatedValue' || key === 'houseSellCostPct') notes[key] = debts[key];
    }
    await client.query(
      `INSERT INTO budget_data (key, value, updated_at) VALUES ('debt_notes', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
      [JSON.stringify(notes)]
    );
  });
}

async function getOrCreateTemplate(clientOrPool, person, payType, tmplMap, userId) {
  const key = `${person}_${payType}`;
  if (tmplMap[key]) return tmplMap[key];
  const { rows: [row] } = await clientOrPool.query(
    'INSERT INTO paycheck_templates (person, pay_type, amount, user_id) VALUES ($1, $2, 0, $3) ON CONFLICT (user_id, person, pay_type) DO UPDATE SET person=$1 RETURNING id',
    [person, payType, userId]
  );
  tmplMap[key] = row.id;
  return row.id;
}

async function saveMonths(months, userId) {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1001)');

    const { rows: tmplRows } = await client.query('SELECT id, person, pay_type FROM paycheck_templates WHERE user_id = $1', [userId]);
    const tmplMap = {};
    for (const t of tmplRows) tmplMap[`${t.person}_${t.pay_type}`] = t.id;

    await client.query('DELETE FROM months WHERE user_id = $1', [userId]);

    for (let i = 0; i < months.length; i++) {
      const m = months[i];
      const { rows: [inserted] } = await client.query(
        `INSERT INTO months (app_id, name, year, notes, bank_balance, amex_balance, amex_owed, safe_zone, carryover_override, income_override, expenses_override, sort_order, user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [m.id, m.name, m.year, m.notes || '', m.bankBalance ?? null, m.amexBalance ?? null,
         m.amexOwed ?? null, m.safeZone ?? null,
         m.carryoverOverride ?? null, m.incomeOverride ?? null, m.expensesOverride ?? null, i, userId]
      );
      const mid = inserted.id;

      for (const p of (m.paychecks || [])) {
        const person = p.person || 'Brandon';
        let payType = p.type || 'small';
        if (person === 'Chelsea') payType = 'regular';
        if (payType === 'semi-monthly') payType = 'regular';
        const tId = await getOrCreateTemplate(client, person, payType, tmplMap, userId);
        await client.query('INSERT INTO paychecks (month_id, template_id, pay_date, amount, has_truck) VALUES ($1, $2, $3, $4, $5)',
          [mid, tId, p.date || '', p.amount, !!p.hasTruck]);
      }
      for (const e of (m.expenses || [])) {
        await client.query('INSERT INTO month_expenses (month_id, label, amount) VALUES ($1, $2, $3)', [mid, e.label, e.amount]);
      }
      for (const a of (m.adjustments || [])) {
        await client.query('INSERT INTO month_adjustments (month_id, label, amount) VALUES ($1, $2, $3)', [mid, a.label, a.amount]);
      }
      for (const billId of (m.paidBills || [])) {
        await client.query('INSERT INTO month_paid_bills (month_id, bill_id) VALUES ($1, $2)', [mid, billId]);
      }
      for (const [billId, amt] of Object.entries(m.billOverrides || {})) {
        await client.query('INSERT INTO month_bill_overrides (month_id, bill_id, amount) VALUES ($1, $2, $3)', [mid, parseInt(billId), amt]);
      }
    }
  });
}

async function savePaycheckConfig(config, userId) {
  await withTransaction(async (client) => {
    const names = config.earnerNames || ['Brandon', 'Chelsea'];
    const earner1 = names[0] || 'Brandon';
    const earner2 = names[1] || 'Chelsea';
    // Delete old templates for this user and re-insert with current names
    await client.query('DELETE FROM paycheck_templates WHERE user_id = $1', [userId]);
    await client.query(
      "INSERT INTO paycheck_templates (person, pay_type, amount, user_id) VALUES ($1, 'small', $2, $3)",
      [earner1, config.brandonSmall, userId]);
    await client.query(
      "INSERT INTO paycheck_templates (person, pay_type, amount, user_id) VALUES ($1, 'big', $2, $3)",
      [earner1, config.brandonBig, userId]);
    if (names.length > 1) {
      await client.query(
        "INSERT INTO paycheck_templates (person, pay_type, amount, user_id) VALUES ($1, 'regular', $2, $3)",
        [earner2, config.chelseaPay, userId]);
    }
  });
}

async function saveDashNote(note, userId) {
  const val = typeof note === 'string' ? note : JSON.stringify(note);
  await pool.query(
    "INSERT INTO settings (key, value, user_id) VALUES ('dash_note', $1, $2) ON CONFLICT (user_id, key) DO UPDATE SET value = $1",
    [val, userId]);
}

async function saveSitterCoverage(coverage, userId) {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1004)');
    await client.query('DELETE FROM sitter_days WHERE user_id = $1', [userId]);
    for (const [dateKey, val] of Object.entries(coverage)) {
      const covered = typeof val === 'boolean' ? val : val?.covered ?? false;
      const note = typeof val === 'object' ? (val?.note || '') : '';
      await client.query('INSERT INTO sitter_days (date_key, covered, note, user_id) VALUES ($1, $2, $3, $4)', [dateKey, covered, note, userId]);
    }
  });
}

async function saveBizExpenses(biz, userId) {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1005)');
    await client.query('DELETE FROM biz_expenses WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM biz_categories WHERE user_id = $1', [userId]);
    for (const cat of (biz.categories || [])) {
      await client.query('INSERT INTO biz_categories (name, user_id) VALUES ($1, $2) ON CONFLICT (user_id, name) DO NOTHING', [cat, userId]);
    }
    const { rows: catRows } = await client.query('SELECT id, name FROM biz_categories WHERE user_id = $1', [userId]);
    const catMap = Object.fromEntries(catRows.map(c => [c.name, c.id]));

    for (const item of (biz.items || [])) {
      await client.query('INSERT INTO biz_expenses (app_id, description, amount, category_id, expense_date, user_id) VALUES ($1, $2, $3, $4, $5, $6)',
        [item.id, item.description, item.amount, catMap[item.category] || null, item.date || '', userId]);
    }
  });
}

async function loadPlaygrounds(userId) {
  const { rows } = await pool.query('SELECT * FROM playgrounds WHERE user_id = $1 ORDER BY created_at', [userId]);
  return rows.map(r => ({ id: r.id, name: r.name, createdAt: r.created_at, ...r.data }));
}

async function savePlaygrounds(playgrounds, userId) {
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1006)');
    await client.query('DELETE FROM playgrounds WHERE user_id = $1', [userId]);
    for (const pg of (playgrounds || [])) {
      const { id, name, createdAt, ...data } = pg;
      await client.query(
        'INSERT INTO playgrounds (id, name, created_at, data, user_id) VALUES ($1, $2, $3, $4, $5)',
        [id, name, createdAt || new Date().toISOString(), data, userId]
      );
    }
  });
}

// Key-to-loader/saver mapping
const loaders = {
  budget_bills: loadBills,
  budget_debts: loadDebts,
  budget_months: loadMonths,
  budget_paycheck_config: loadPaycheckConfig,
  dash_note: loadDashNote,
  sitter_coverage: loadSitterCoverage,
  biz_expenses: loadBizExpenses,
  budget_playgrounds: loadPlaygrounds,
};

const savers = {
  budget_bills: saveBills,
  budget_debts: saveDebts,
  budget_months: saveMonths,
  budget_paycheck_config: savePaycheckConfig,
  dash_note: saveDashNote,
  sitter_coverage: saveSitterCoverage,
  biz_expenses: saveBizExpenses,
  budget_playgrounds: savePlaygrounds,
};

// ── History helpers ──

// Only track history for these budget keys
const HISTORY_KEYS = new Set(['budget_bills', 'budget_debts', 'budget_months', 'budget_paycheck_config']);

// Keys that should skip the next pushHistory call (set after undo/redo)
const skipHistoryKeys = new Set();

async function pushHistory(dataKey, userId) {
  if (!HISTORY_KEYS.has(dataKey)) return;
  const skipKey = `${userId}:${dataKey}`;
  if (skipHistoryKeys.has(skipKey)) {
    skipHistoryKeys.delete(skipKey);
    return;
  }
  const loader = loaders[dataKey];
  if (!loader) return;
  try {
    const current = await loader(userId);
    const currentJson = JSON.stringify(current);

    // Don't push if identical to the most recent snapshot
    const { rows: last } = await pool.query(
      "SELECT snapshot FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'undo' ORDER BY id DESC LIMIT 1",
      [dataKey, userId]
    );
    if (last.length > 0 && JSON.stringify(last[0].snapshot) === currentJson) return;

    await pool.query(
      "INSERT INTO history (data_key, type, snapshot, user_id) VALUES ($1, 'undo', $2, $3)",
      [dataKey, currentJson, userId]
    );
    // Keep only last 20
    await pool.query(`
      DELETE FROM history WHERE id NOT IN (
        SELECT id FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'undo' ORDER BY id DESC LIMIT 20
      ) AND data_key = $1 AND user_id = $2 AND type = 'undo'
    `, [dataKey, userId]);
    // Clear redo stack when new change is made
    await pool.query("DELETE FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'redo'", [dataKey, userId]);
  } catch (e) {
    console.error('pushHistory error:', e.message);
  }
}

async function undo(dataKey, userId) {
  const loader = loaders[dataKey];
  const saver = savers[dataKey];
  if (!loader || !saver) return null;

  const { rows } = await pool.query(
    "SELECT id, snapshot FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'undo' ORDER BY id DESC LIMIT 1",
    [dataKey, userId]
  );
  if (rows.length === 0) return null;

  // Save current to redo
  const current = await loader(userId);
  await pool.query(
    "INSERT INTO history (data_key, type, snapshot, user_id) VALUES ($1, 'redo', $2, $3)",
    [dataKey, JSON.stringify(current), userId]
  );
  // Keep only last 20 redo
  await pool.query(`
    DELETE FROM history WHERE id NOT IN (
      SELECT id FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'redo' ORDER BY id DESC LIMIT 20
    ) AND data_key = $1 AND user_id = $2 AND type = 'redo'
  `, [dataKey, userId]);

  // Restore the snapshot
  const snapshot = rows[0].snapshot;
  await saver(snapshot, userId);

  // Remove used history entry
  await pool.query('DELETE FROM history WHERE id = $1', [rows[0].id]);

  // Skip next pushHistory for this key (the frontend will re-save the restored data)
  const skipKey = `${userId}:${dataKey}`;
  skipHistoryKeys.add(skipKey);
  setTimeout(() => skipHistoryKeys.delete(skipKey), 15000);

  return snapshot;
}

async function redo(dataKey, userId) {
  const loader = loaders[dataKey];
  const saver = savers[dataKey];
  if (!loader || !saver) return null;

  const { rows } = await pool.query(
    "SELECT id, snapshot FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'redo' ORDER BY id DESC LIMIT 1",
    [dataKey, userId]
  );
  if (rows.length === 0) return null;

  // Save current to undo history
  const current = await loader(userId);
  await pool.query(
    "INSERT INTO history (data_key, type, snapshot, user_id) VALUES ($1, 'undo', $2, $3)",
    [dataKey, JSON.stringify(current), userId]
  );

  // Restore redo snapshot
  const snapshot = rows[0].snapshot;
  await saver(snapshot, userId);

  // Remove used redo entry
  await pool.query('DELETE FROM history WHERE id = $1', [rows[0].id]);

  // Skip next pushHistory for this key
  const skipKey = `${userId}:${dataKey}`;
  skipHistoryKeys.add(skipKey);
  setTimeout(() => skipHistoryKeys.delete(skipKey), 5000);

  return snapshot;
}

async function getHistoryCounts(dataKey, userId) {
  const { rows: [h] } = await pool.query("SELECT COUNT(*) as c FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'undo'", [dataKey, userId]);
  const { rows: [r] } = await pool.query("SELECT COUNT(*) as c FROM history WHERE data_key = $1 AND user_id = $2 AND type = 'redo'", [dataKey, userId]);
  return { undoCount: parseInt(h.c), redoCount: parseInt(r.c) };
}

module.exports = { pool, initDb, loaders, savers, pushHistory, undo, redo, getHistoryCounts };
