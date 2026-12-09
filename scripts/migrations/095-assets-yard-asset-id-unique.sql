-- Replace global unique constraint on assets(asset_id) with composite unique (yard_id, asset_id)
-- so the same Premises ID can exist at different yards/locations.
DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'gapmc'
      AND t.relname = 'assets'
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = t.oid
          AND a.attnum = c.conkey[1]
          AND a.attname = 'asset_id'
      )
  LOOP
    EXECUTE format('ALTER TABLE gapmc.assets DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS assets_yard_id_asset_id_unique
  ON gapmc.assets (yard_id, asset_id);
