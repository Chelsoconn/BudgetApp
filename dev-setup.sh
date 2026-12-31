#!/bin/bash
# Dev Setup: Creates local Postgres DB with prod data
# Usage: ./dev-setup.sh

set -e

DB_NAME="budgetingapp_dev"
APP_NAME="budgetingapp-house"
DUMP_DIR="/tmp/budgetapp_dump"

echo "=== BudgetingApp Local Dev Setup ==="

# 1. Drop and recreate local DB
echo "→ Resetting local database '$DB_NAME'..."
psql -U chelseaoconnor -d postgres -c "DROP DATABASE IF EXISTS $DB_NAME;" 2>/dev/null
psql -U chelseaoconnor -d postgres -c "CREATE DATABASE $DB_NAME;"
echo "  ✓ Database created"

# 2. Init schema via db.cjs
echo "→ Initializing schema..."
DATABASE_URL="postgresql://chelseaoconnor@localhost:5432/$DB_NAME" NODE_ENV=development node -e "
  const { initDb, pool } = require('./db.cjs');
  initDb().then(() => {
    console.log('  ✓ Schema initialized');
    return pool.query(\`CREATE TABLE IF NOT EXISTS budget_data (
      key TEXT PRIMARY KEY,
      value JSONB,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )\`);
  }).then(() => pool.end()).catch(e => { console.error(e); process.exit(1); });
"

# 3. Download all tables from prod
echo "→ Downloading prod data..."
mkdir -p "$DUMP_DIR"

# Order matters: parent tables first, then children
TABLES="bills debts paycheck_templates months paychecks month_expenses month_adjustments month_paid_bills month_bill_overrides settings sitter_days biz_categories biz_expenses budget_data history playgrounds"

for TABLE in $TABLES; do
  echo -n "  $TABLE... "
  heroku pg:psql --app $APP_NAME -c "COPY (SELECT * FROM $TABLE) TO STDOUT WITH CSV HEADER" 2>/dev/null > "$DUMP_DIR/${TABLE}.csv"
  ROWS=$(tail -n +2 "$DUMP_DIR/${TABLE}.csv" | wc -l | tr -d ' ')
  echo "$ROWS rows"
done

# 4. Import each table individually with FK checks disabled
echo "→ Importing to local DB..."

for TABLE in $TABLES; do
  ROWS=$(tail -n +2 "$DUMP_DIR/${TABLE}.csv" | wc -l | tr -d ' ')
  if [ "$ROWS" -gt "0" ]; then
    echo -n "  $TABLE ($ROWS)... "
    # Read header to get column names, use them explicitly in COPY
    HEADER=$(head -1 "$DUMP_DIR/${TABLE}.csv")
    COLS=$(echo "$HEADER" | tr ',' ',')
    psql -U chelseaoconnor -d $DB_NAME -c "SET session_replication_role = 'replica'" -c "\COPY $TABLE($COLS) FROM '$DUMP_DIR/${TABLE}.csv' WITH CSV HEADER" 2>&1 | grep -v "^SET$" || true
    echo "✓"
  fi
done

# 5. Fix sequences
echo "→ Fixing sequences..."
psql -U chelseaoconnor -d $DB_NAME <<'SEQSQL'
DO $$
DECLARE
  tbl TEXT;
  max_id BIGINT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY['bills','debts','months','paycheck_templates','paychecks','month_expenses','month_adjustments','month_paid_bills','month_bill_overrides','settings','sitter_days','biz_categories','biz_expenses','history'])
  LOOP
    BEGIN
      EXECUTE format('SELECT COALESCE(MAX(id), 0) FROM %I', tbl) INTO max_id;
      IF max_id > 0 THEN
        EXECUTE format('SELECT setval(pg_get_serial_sequence(%L, ''id''), %s)', tbl, max_id);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;
END $$;
SEQSQL
echo "  ✓ Sequences updated"

# Cleanup
rm -rf "$DUMP_DIR"

# Verify
echo "→ Verifying..."
psql -U chelseaoconnor -d $DB_NAME -c "SELECT 'bills' as tbl, count(*) FROM bills UNION ALL SELECT 'months', count(*) FROM months UNION ALL SELECT 'paychecks', count(*) FROM paychecks UNION ALL SELECT 'debts', count(*) FROM debts;"

echo ""
echo "=== Setup Complete ==="
echo ""
echo "Start dev server:  npm run dev:local"
echo "Start Vite (HMR):  npm run dev"
echo "(Run both in separate terminals for full local dev)"
echo ""
