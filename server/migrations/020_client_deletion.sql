-- Keep the identity referenced by orders, payments and installation history.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
