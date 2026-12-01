-- =============================================================================
-- WMD Purchase Portal — Supabase Database Schema
-- Aligned with MainApp (`sync-user-access` Edge Function) & cross-platform IDs
-- Safe to run multiple times (idempotent).
-- =============================================================================

-- 1. Users table (synced from MainApp; Purchase stores per-module permissions in JSONB)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT,
  role TEXT NOT NULL DEFAULT 'staff',
  role_label TEXT,
  department TEXT NOT NULL DEFAULT 'Purchase',
  avatar_initials TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Add `permissions` column if `users` already existed from MainApp sync
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_users_email_lower ON public.users (lower(email));
CREATE INDEX IF NOT EXISTS idx_users_status ON public.users (status);

-- 2. Master Suppliers (Tab 1: Master Supplier Sheet)
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code TEXT,
  name TEXT NOT NULL UNIQUE,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  country TEXT,
  address TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Drop blocking audit FKs if they were created previously (keeps audit IDs without blocking writes)
ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS suppliers_created_by_fkey;
ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS suppliers_updated_by_fkey;

CREATE INDEX IF NOT EXISTS idx_suppliers_name ON public.suppliers (name);
CREATE INDEX IF NOT EXISTS idx_suppliers_status ON public.suppliers (status);

-- 3. Raw Materials & Halal Certification Records (Tab 2: Raw Materials)
-- ON DELETE CASCADE ensures deleting a supplier removes all linked raw materials with zero stale data.
CREATE TABLE IF NOT EXISTS public.raw_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  material_code TEXT,
  material_name TEXT NOT NULL,
  halal_cert_body TEXT,
  halal_expiry_date DATE,
  halal_expiry_raw TEXT,
  halal_status TEXT NOT NULL DEFAULT 'NO HALAL CERTIFICATE',
  cert_file_name TEXT,
  extra_note TEXT,
  uom TEXT,
  unit_price NUMERIC(12, 4),
  currency TEXT NOT NULL DEFAULT 'MYR',
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.raw_materials DROP CONSTRAINT IF EXISTS raw_materials_created_by_fkey;
ALTER TABLE public.raw_materials DROP CONSTRAINT IF EXISTS raw_materials_updated_by_fkey;

CREATE INDEX IF NOT EXISTS idx_raw_materials_supplier_id ON public.raw_materials (supplier_id);
CREATE INDEX IF NOT EXISTS idx_raw_materials_name ON public.raw_materials (material_name);
CREATE INDEX IF NOT EXISTS idx_raw_materials_halal_status ON public.raw_materials (halal_status);
CREATE INDEX IF NOT EXISTS idx_raw_materials_expiry ON public.raw_materials (halal_expiry_date);

-- 4. Auto-update `updated_at` trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON public.suppliers;
CREATE TRIGGER trg_suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_raw_materials_updated_at ON public.raw_materials;
CREATE TRIGGER trg_raw_materials_updated_at
  BEFORE UPDATE ON public.raw_materials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Row Level Security (aligned with MainApp SSO architecture)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raw_materials ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'purchase_users_all'
  ) THEN
    CREATE POLICY purchase_users_all ON public.users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'suppliers' AND policyname = 'purchase_suppliers_all'
  ) THEN
    CREATE POLICY purchase_suppliers_all ON public.suppliers FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'raw_materials' AND policyname = 'purchase_raw_materials_all'
  ) THEN
    CREATE POLICY purchase_raw_materials_all ON public.raw_materials FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
