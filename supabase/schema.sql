-- ============================================================================
-- HISABNAMA (হিসাবনামা) — Supabase PostgreSQL Schema & Row Level Security
-- Copy and run this entire script in: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Helper Functions for Authentication & RBAC
CREATE OR REPLACE FUNCTION public.current_user_email()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_owner(p_owner_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT auth.uid() IS NOT NULL AND auth.uid()::text = p_owner_id;
$$;

-- 2. Tables (Integer Paisa Arithmetic: 1 BDT = 100 Paisa)

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'family_viewer', 'market_viewer', 'entry_operator', 'custom')),
  workspace_owner_uid TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  permissions JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_members (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'family_viewer', 'market_viewer', 'entry_operator', 'custom')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  permissions JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, email)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_email ON public.workspace_members (lower(email));
CREATE INDEX IF NOT EXISTS idx_workspace_members_owner ON public.workspace_members (owner_id);

-- RBAC Helper (depends on workspace_members)
CREATE OR REPLACE FUNCTION public.is_workspace_member_active(p_owner_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    auth.uid()::text = p_owner_id
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members m
      WHERE m.owner_id = p_owner_id
        AND lower(m.email) = public.current_user_email()
        AND m.is_active = TRUE
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_module_access(p_owner_id TEXT, p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    auth.uid()::text = p_owner_id
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members m
      WHERE m.owner_id = p_owner_id
        AND lower(m.email) = public.current_user_email()
        AND m.is_active = TRUE
        AND (
          m.role = 'super_admin'
          OR coalesce((m.permissions -> p_module ->> p_action)::boolean, FALSE) = TRUE
        )
    )
  );
$$;

-- Prevent self-escalation of workspace_owner_uid or role on user_profiles
CREATE OR REPLACE FUNCTION public.enforce_user_profile_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Keep id/uid bound to the authenticated user unless an owner is editing a member profile
  IF TG_OP = 'INSERT' THEN
    IF NEW.id <> auth.uid()::text OR NEW.uid <> auth.uid()::text THEN
      RAISE EXCEPTION 'Cannot create profile for another user';
    END IF;
  END IF;

  -- If binding to another user's workspace, verify active workspace_members invitation for caller email
  IF NEW.workspace_owner_uid <> NEW.uid THEN
    SELECT * INTO v_member
    FROM public.workspace_members m
    WHERE m.owner_id = NEW.workspace_owner_uid
      AND lower(m.email) = public.current_user_email()
      AND m.is_active = TRUE
    LIMIT 1;

    IF NOT FOUND AND auth.uid()::text <> NEW.workspace_owner_uid THEN
      RAISE EXCEPTION 'No active workspace invitation for this workspace';
    END IF;

    IF FOUND AND auth.uid()::text <> NEW.workspace_owner_uid THEN
      NEW.role := v_member.role;
      NEW.permissions := v_member.permissions;
      NEW.is_active := v_member.is_active;
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_user_profile_security ON public.user_profiles;
CREATE TRIGGER trg_enforce_user_profile_security
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_user_profile_security();

CREATE TABLE IF NOT EXISTS public.accounts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('cash', 'bkash', 'nagad', 'rocket', 'bank', 'custom')),
  bank_name TEXT,
  account_number_masked TEXT,
  opening_balance_paisa BIGINT NOT NULL DEFAULT 0,
  current_balance_paisa BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_accounts_owner ON public.accounts (owner_id);

CREATE TABLE IF NOT EXISTS public.account_movements (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa >= 0),
  balance_after_paisa BIGINT NOT NULL,
  reference_module TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_movements_owner_acc ON public.account_movements (owner_id, account_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.account_transfers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  from_account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  to_account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  transfer_type TEXT NOT NULL CHECK (transfer_type IN ('transfer', 'adjustment')),
  occurred_at TEXT NOT NULL,
  notes TEXT,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_transfers_owner ON public.account_transfers (owner_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.monthly_closings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  total_personal_assets_paisa BIGINT NOT NULL,
  total_custodial_paisa BIGINT NOT NULL,
  account_snapshots JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, month_key)
);

CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  name TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  parent_id TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_categories_owner ON public.categories (owner_id, kind);

CREATE TABLE IF NOT EXISTS public.personal_transactions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  occurred_at TEXT NOT NULL,
  month_key TEXT NOT NULL,
  category_id TEXT NOT NULL,
  category_name TEXT NOT NULL,
  subcategory_id TEXT,
  subcategory_name TEXT,
  account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  source_or_payer TEXT,
  location TEXT,
  beneficiary TEXT,
  attachment_name TEXT,
  trip_id TEXT,
  linked_direct_fund_id TEXT,
  is_reversal BOOLEAN NOT NULL DEFAULT FALSE,
  reverses_transaction_id TEXT,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_personal_tx_owner_month ON public.personal_transactions (owner_id, month_key, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.trips (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  destination TEXT NOT NULL,
  country TEXT NOT NULL,
  city TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  transport_type TEXT NOT NULL,
  total_expense_paisa BIGINT NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trips_owner ON public.trips (owner_id, start_date DESC);

CREATE TABLE IF NOT EXISTS public.trip_expenses (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  trip_id TEXT NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('Accommodation', 'Food', 'Tickets', 'Local Transportation', 'Sightseeing', 'Other')),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  occurred_at TEXT NOT NULL,
  description TEXT NOT NULL,
  linked_personal_tx_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trip_expenses_owner ON public.trip_expenses (owner_id, trip_id);

CREATE TABLE IF NOT EXISTS public.grocery_products (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  parent_category TEXT NOT NULL,
  default_unit TEXT NOT NULL,
  default_unit_price_paisa BIGINT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_grocery_products_owner ON public.grocery_products (owner_id);

CREATE TABLE IF NOT EXISTS public.grocery_purchases (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  purchased_at TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  payment_splits JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  receipt_name TEXT,
  total_amount_paisa BIGINT NOT NULL CHECK (total_amount_paisa > 0),
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
ALTER TABLE public.grocery_purchases
  ADD COLUMN IF NOT EXISTS payment_splits JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_grocery_purchases_owner_month ON public.grocery_purchases (owner_id, month_key, purchased_at DESC);

CREATE TABLE IF NOT EXISTS public.grocery_settlements (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  total_grocery_paisa BIGINT NOT NULL DEFAULT 0,
  previous_unpaid_paisa BIGINT NOT NULL DEFAULT 0,
  paid_paisa BIGINT NOT NULL DEFAULT 0,
  remaining_due_paisa BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('UNPAID', 'PARTIALLY_PAID', 'PAID')),
  payments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, month_key)
);

CREATE TABLE IF NOT EXISTS public.direct_funds (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  category TEXT NOT NULL,
  purpose TEXT NOT NULL,
  amount_received_paisa BIGINT NOT NULL CHECK (amount_received_paisa > 0),
  amount_spent_paisa BIGINT NOT NULL DEFAULT 0,
  refunds_paisa BIGINT NOT NULL DEFAULT 0,
  remaining_paisa BIGINT NOT NULL DEFAULT 0,
  retained_surplus_paisa BIGINT NOT NULL DEFAULT 0,
  receiving_account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  received_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'SETTLED_RETAINED', 'SETTLED_RETURNED')),
  settled_at TEXT,
  surplus_income_tx_id TEXT,
  expenses JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_direct_funds_owner ON public.direct_funds (owner_id, received_at DESC);

CREATE TABLE IF NOT EXISTS public.custodial_ledger (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('opening', 'deposit', 'withdrawal', 'transfer', 'payment_on_behalf')),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  recipient TEXT,
  payment_method TEXT,
  reference TEXT,
  occurred_at TEXT NOT NULL,
  notes TEXT,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_custodial_owner ON public.custodial_ledger (owner_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.cash_exchanges (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  person_name TEXT NOT NULL,
  source_account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  destination_account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  settlement_account_id TEXT,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  occurred_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'COMPLETED')),
  reference TEXT,
  notes TEXT,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_cash_exchanges_owner ON public.cash_exchanges (owner_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.contacts_ledger (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  ledger_type TEXT NOT NULL CHECK (ledger_type IN ('receivable', 'payable', 'loan_taken', 'loan_given')),
  person_name TEXT NOT NULL,
  principal_paisa BIGINT NOT NULL CHECK (principal_paisa > 0),
  additional_borrowed_paisa BIGINT NOT NULL DEFAULT 0,
  interest_paisa BIGINT NOT NULL DEFAULT 0,
  paid_paisa BIGINT NOT NULL DEFAULT 0,
  remaining_paisa BIGINT NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL,
  due_date TEXT,
  account_id TEXT,
  notes TEXT,
  entries JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contacts_ledger_owner ON public.contacts_ledger (owner_id);

CREATE TABLE IF NOT EXISTS public.special_expenses (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  year INTEGER NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  account_id TEXT NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  occurred_at TEXT NOT NULL,
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_special_expenses_owner ON public.special_expenses (owner_id, year DESC);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner ON public.audit_logs (owner_id, occurred_at DESC);

-- ============================================================================
-- 3. Enable Row Level Security (RLS) on EVERY Table
-- ============================================================================

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grocery_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grocery_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grocery_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custodial_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_exchanges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- user_profiles policies
DROP POLICY IF EXISTS "user_profiles_select" ON public.user_profiles;
CREATE POLICY "user_profiles_select" ON public.user_profiles
  FOR SELECT USING (
    auth.uid()::text = id
    OR auth.uid()::text = workspace_owner_uid
  );

DROP POLICY IF EXISTS "user_profiles_insert" ON public.user_profiles;
CREATE POLICY "user_profiles_insert" ON public.user_profiles
  FOR INSERT WITH CHECK (auth.uid()::text = id);

DROP POLICY IF EXISTS "user_profiles_update" ON public.user_profiles;
CREATE POLICY "user_profiles_update" ON public.user_profiles
  FOR UPDATE USING (
    auth.uid()::text = id
    OR auth.uid()::text = workspace_owner_uid
  ) WITH CHECK (
    auth.uid()::text = id
    OR auth.uid()::text = workspace_owner_uid
  );

-- workspace_members policies
DROP POLICY IF EXISTS "workspace_members_select" ON public.workspace_members;
CREATE POLICY "workspace_members_select" ON public.workspace_members
  FOR SELECT USING (
    public.is_workspace_owner(owner_id)
    OR lower(email) = public.current_user_email()
  );

DROP POLICY IF EXISTS "workspace_members_insert" ON public.workspace_members;
CREATE POLICY "workspace_members_insert" ON public.workspace_members
  FOR INSERT WITH CHECK (public.has_module_access(owner_id, 'admin', 'add'));

DROP POLICY IF EXISTS "workspace_members_update" ON public.workspace_members;
CREATE POLICY "workspace_members_update" ON public.workspace_members
  FOR UPDATE USING (public.has_module_access(owner_id, 'admin', 'edit'))
  WITH CHECK (public.has_module_access(owner_id, 'admin', 'edit'));

DROP POLICY IF EXISTS "workspace_members_delete" ON public.workspace_members;
CREATE POLICY "workspace_members_delete" ON public.workspace_members
  FOR DELETE USING (public.has_module_access(owner_id, 'admin', 'delete'));

-- Helper macro via DO block for standard module-scoped tables
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN
    SELECT * FROM (VALUES
      ('accounts', 'accounts'),
      ('account_movements', 'accounts'),
      ('account_transfers', 'accounts'),
      ('monthly_closings', 'accounts'),
      ('categories', 'personal'),
      ('personal_transactions', 'personal'),
      ('trips', 'trips'),
      ('trip_expenses', 'trips'),
      ('grocery_products', 'grocery'),
      ('grocery_purchases', 'grocery'),
      ('grocery_settlements', 'grocery'),
      ('direct_funds', 'direct_funds'),
      ('custodial_ledger', 'custodial'),
      ('cash_exchanges', 'cash_exchange'),
      ('contacts_ledger', 'loans'),
      ('special_expenses', 'special_expenses')
    ) AS tbl(table_name, module_key)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_select" ON public.%I;', t.table_name, t.table_name);
    EXECUTE format(
      'CREATE POLICY "%s_select" ON public.%I FOR SELECT USING (public.has_module_access(owner_id, %L, ''view''));',
      t.table_name, t.table_name, t.module_key
    );

    EXECUTE format('DROP POLICY IF EXISTS "%s_insert" ON public.%I;', t.table_name, t.table_name);
    EXECUTE format(
      'CREATE POLICY "%s_insert" ON public.%I FOR INSERT WITH CHECK (public.has_module_access(owner_id, %L, ''add''));',
      t.table_name, t.table_name, t.module_key
    );

    EXECUTE format('DROP POLICY IF EXISTS "%s_update" ON public.%I;', t.table_name, t.table_name);
    EXECUTE format(
      'CREATE POLICY "%s_update" ON public.%I FOR UPDATE USING (public.has_module_access(owner_id, %L, ''edit'')) WITH CHECK (public.has_module_access(owner_id, %L, ''edit''));',
      t.table_name, t.table_name, t.module_key, t.module_key
    );

    EXECUTE format('DROP POLICY IF EXISTS "%s_delete" ON public.%I;', t.table_name, t.table_name);
    EXECUTE format(
      'CREATE POLICY "%s_delete" ON public.%I FOR DELETE USING (public.has_module_access(owner_id, %L, ''delete''));',
      t.table_name, t.table_name, t.module_key
    );
  END LOOP;
END $$;

-- Special cross-module allowance: grocery/personal/trips/etc. update accounts.current_balance_paisa when active workspace operators record transactions
DROP POLICY IF EXISTS "accounts_select" ON public.accounts;
CREATE POLICY "accounts_select" ON public.accounts
  FOR SELECT USING (public.is_workspace_member_active(owner_id));

DROP POLICY IF EXISTS "accounts_update" ON public.accounts;
CREATE POLICY "accounts_update" ON public.accounts
  FOR UPDATE USING (
    public.has_module_access(owner_id, 'accounts', 'edit')
    OR public.has_module_access(owner_id, 'personal', 'add')
    OR public.has_module_access(owner_id, 'personal', 'delete')
    OR public.has_module_access(owner_id, 'grocery', 'add')
    OR public.has_module_access(owner_id, 'grocery', 'delete')
    OR public.has_module_access(owner_id, 'trips', 'add')
    OR public.has_module_access(owner_id, 'trips', 'delete')
    OR public.has_module_access(owner_id, 'direct_funds', 'add')
    OR public.has_module_access(owner_id, 'direct_funds', 'delete')
    OR public.has_module_access(owner_id, 'custodial', 'add')
    OR public.has_module_access(owner_id, 'custodial', 'delete')
    OR public.has_module_access(owner_id, 'cash_exchange', 'add')
    OR public.has_module_access(owner_id, 'cash_exchange', 'delete')
    OR public.has_module_access(owner_id, 'loans', 'add')
    OR public.has_module_access(owner_id, 'loans', 'delete')
    OR public.has_module_access(owner_id, 'special_expenses', 'add')
    OR public.has_module_access(owner_id, 'special_expenses', 'delete')
  );

DROP POLICY IF EXISTS "account_movements_insert" ON public.account_movements;
CREATE POLICY "account_movements_insert" ON public.account_movements
  FOR INSERT WITH CHECK (public.is_workspace_member_active(owner_id));

-- audit_logs: readable by admin, insertable by active workspace members, NEVER updatable or deletable
DROP POLICY IF EXISTS "audit_logs_select" ON public.audit_logs;
CREATE POLICY "audit_logs_select" ON public.audit_logs
  FOR SELECT USING (public.has_module_access(owner_id, 'admin', 'view'));

DROP POLICY IF EXISTS "audit_logs_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_insert" ON public.audit_logs
  FOR INSERT WITH CHECK (
    public.is_workspace_member_active(owner_id)
    AND actor_uid = auth.uid()::text
  );

-- ============================================================================
-- 4. Grant Table & Function Privileges to Authenticated Users (RLS enforced)
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated, anon;

GRANT EXECUTE ON FUNCTION public.current_user_email() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_owner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_member_active(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_module_access(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

