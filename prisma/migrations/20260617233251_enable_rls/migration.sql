-- Lê a GUC; NULL quando nunca setada (fail-closed).
CREATE OR REPLACE FUNCTION app_current_workspace_id()
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_workspace_id', true), '')
$$;

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'Account','Category','Transaction','RecurringRule',
    'SinkingFund','CardInvoice','BudgetOverride'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
        FOR ALL
        USING ("workspaceId" = app_current_workspace_id())
        WITH CHECK ("workspaceId" = app_current_workspace_id())
    $f$, tbl);
  END LOOP;
END $$;
