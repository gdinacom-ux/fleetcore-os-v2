-- ============================================================================
-- FleetCore OS — PostgreSQL / Supabase Row Level Security (RLS) Policies
-- ============================================================================
-- Ejecución recomendada en Supabase SQL Editor o vía psql (usando DIRECT_URL):
--   psql "$DIRECT_URL" -f prisma/rls.sql
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fleet_current_tenant_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '');
$$;

CREATE OR REPLACE FUNCTION public.fleet_current_role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.fleet_is_backend_privileged()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT
    current_user IN ('postgres', 'service_role', 'supabase_admin')
    OR public.fleet_current_role() = 'super_admin'
    OR NULLIF(current_setting('app.bypass_rls', true), '') = 'on';
$$;

ALTER TABLE public."Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Vehicle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MaintenancePlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MaintenanceRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SparePart" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FuelLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RevokedRefreshToken" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fleet_tenant_isolation ON public."Tenant";
CREATE POLICY fleet_tenant_isolation ON public."Tenant"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR id = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR id = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_user_isolation ON public."User";
CREATE POLICY fleet_user_isolation ON public."User"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_vehicle_isolation ON public."Vehicle";
CREATE POLICY fleet_vehicle_isolation ON public."Vehicle"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_maintenance_plan_isolation ON public."MaintenancePlan";
CREATE POLICY fleet_maintenance_plan_isolation ON public."MaintenancePlan"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_maintenance_record_isolation ON public."MaintenanceRecord";
CREATE POLICY fleet_maintenance_record_isolation ON public."MaintenanceRecord"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_work_order_isolation ON public."WorkOrder";
CREATE POLICY fleet_work_order_isolation ON public."WorkOrder"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_spare_part_isolation ON public."SparePart";
CREATE POLICY fleet_spare_part_isolation ON public."SparePart"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_fuel_log_isolation ON public."FuelLog";
CREATE POLICY fleet_fuel_log_isolation ON public."FuelLog"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_audit_log_isolation ON public."AuditLog";
CREATE POLICY fleet_audit_log_isolation ON public."AuditLog"
  FOR ALL
  USING (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id())
  WITH CHECK (public.fleet_is_backend_privileged() OR "tenantId" = public.fleet_current_tenant_id());

DROP POLICY IF EXISTS fleet_revoked_token_backend_only ON public."RevokedRefreshToken";
CREATE POLICY fleet_revoked_token_backend_only ON public."RevokedRefreshToken"
  FOR ALL
  USING (public.fleet_is_backend_privileged())
  WITH CHECK (public.fleet_is_backend_privileged());

COMMIT;
