-- M-02: License Manager → trader_licences sync, exactly as running in production on 29 December 2026.
-- Copied from the live database so the repository matches it. Nothing needs to be run on production.
-- It replaces the versions in 058, 059 and 060: do not re-run those, because they would overwrite these
-- functions, and 059 / 060 file licences with an unrecognised yard under Margao Main Yard without warning.
-- A licence with an unrecognised yard is skipped here; Trader Licences (M-02) warns Admin and Head Office about it.

CREATE OR REPLACE FUNCTION gapmc.resolve_yard_id(p_yard text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'gapmc'
AS $function$
  SELECT y.id
  FROM gapmc.yards y
  WHERE COALESCE(y.is_active, true)
    AND NULLIF(trim(p_yard), '') IS NOT NULL
    AND (
      lower(trim(y.name)) = lower(trim(p_yard))
      OR lower(trim(y.name)) LIKE lower(trim(p_yard)) || ' %'
      OR lower(trim(y.name)) LIKE lower(trim(p_yard)) || '%'
      OR lower(trim(y.name)) LIKE lower(split_part(trim(p_yard), ' ', 1)) || ' %'
      OR lower(trim(y.name)) = lower(split_part(trim(p_yard), ' ', 1))
    )
  ORDER BY
    CASE
      WHEN lower(trim(y.name)) = lower(trim(p_yard)) THEN 0
      WHEN lower(trim(y.name)) LIKE lower(trim(p_yard)) || ' %' THEN 1
      WHEN lower(trim(y.name)) LIKE lower(trim(p_yard)) || '%' THEN 2
      ELSE 3
    END,
    length(y.name)
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION gapmc.sync_trader_licence_from_applications()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'gapmc'
AS $function$
DECLARE
  v_active boolean;
  v_valid_to text;
  v_valid_from text;
  v_yard_id text;
  v_updated integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.license_number IS NOT NULL THEN
      UPDATE gapmc.trader_licences t
      SET
        lm_is_active = false,
        lm_status = 'License Deleted',
        lm_synced_at = now()
      WHERE t.licence_no = OLD.license_number;
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.license_number IS NULL THEN
    RETURN NEW;
  END IF;

  v_active :=
    NEW.status = 'License Issued'
    AND NEW.superseded_by_license_number IS NULL
    AND (
      NEW.expiry_date IS NULL
      OR (NEW.expiry_date AT TIME ZONE 'UTC')::date
         >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
    );

  v_valid_to := CASE
    WHEN NEW.expiry_date IS NULL THEN NULL
    ELSE to_char((NEW.expiry_date AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD')
  END;

  v_valid_from := CASE
    WHEN NEW.issue_date IS NULL THEN NULL
    ELSE to_char((NEW.issue_date AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD')
  END;

  v_yard_id := gapmc.resolve_yard_id(NEW.yard);

  UPDATE gapmc.trader_licences t
  SET
    firm_name = COALESCE(NULLIF(trim(NEW.firm_name), ''), NULLIF(trim(NEW.trader_name), ''), t.firm_name),
    contact_name = COALESCE(NULLIF(trim(NEW.trader_name), ''), t.contact_name),
    yard_id = COALESCE(v_yard_id, t.yard_id),
    mobile = COALESCE(NULLIF(trim(NEW.mobile_number), ''), t.mobile),
    email = COALESCE(NULLIF(trim(NEW.email), ''), t.email),
    address = COALESCE(NULLIF(trim(NEW.business_address), ''), NULLIF(trim(NEW.residential_address), ''), t.address),
    pan = COALESCE(NULLIF(trim(NEW.pan_number), ''), t.pan),
    gstin = COALESCE(NULLIF(trim(NEW.gst_number), ''), t.gstin),
    valid_to = COALESCE(v_valid_to, t.valid_to),
    valid_from = COALESCE(v_valid_from, t.valid_from),
    commodities = CASE
      WHEN NEW.commodities IS NULL THEN t.commodities
      ELSE to_jsonb(NEW.commodities)
    END,
    lm_status = NEW.status,
    lm_is_active = v_active,
    lm_license_class = NEW.license_class,
    lm_synced_at = now(),
    status = CASE
      WHEN COALESCE(t.is_blocked, false) THEN t.status
      WHEN t.status IN ('Active', 'Expired') AND v_active THEN 'Active'
      WHEN t.status IN ('Active', 'Expired') AND NOT v_active THEN 'Expired'
      ELSE t.status
    END,
    updated_at = to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM-DD"T"HH24:MI:SS')
  WHERE t.licence_no = NEW.license_number;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  -- Create a new App 2 master row once an LM licence is issued/expired.
  -- Pending applications (including placeholder number "New") are not copied.
  IF v_updated = 0
     AND NEW.status IN ('License Issued', 'License Expired')
     AND NULLIF(trim(NEW.license_number), '') IS NOT NULL
     AND upper(trim(NEW.license_number)) <> 'NEW'
     AND v_yard_id IS NOT NULL
  THEN
    INSERT INTO gapmc.trader_licences (
      id,
      licence_no,
      firm_name,
      yard_id,
      contact_name,
      mobile,
      email,
      address,
      pan,
      gstin,
      licence_type,
      valid_from,
      valid_to,
      status,
      application_kind,
      commodities,
      lm_status,
      lm_is_active,
      lm_license_class,
      lm_synced_at,
      created_at,
      updated_at
    )
    SELECT
      'lm-' || regexp_replace(NEW.license_number, '[^a-zA-Z0-9_-]+', '-', 'g'),
      NEW.license_number,
      COALESCE(NULLIF(trim(NEW.firm_name), ''), NULLIF(trim(NEW.trader_name), ''), 'N/A'),
      v_yard_id,
      NULLIF(trim(NEW.trader_name), ''),
      COALESCE(NULLIF(trim(NEW.mobile_number), ''), 'N/A'),
      NULLIF(trim(NEW.email), ''),
      COALESCE(NULLIF(trim(NEW.business_address), ''), NULLIF(trim(NEW.residential_address), '')),
      NULLIF(trim(NEW.pan_number), ''),
      NULLIF(trim(NEW.gst_number), ''),
      'Associated',
      v_valid_from,
      v_valid_to,
      CASE WHEN v_active THEN 'Active' ELSE 'Expired' END,
      NEW.application_type,
      CASE WHEN NEW.commodities IS NULL THEN NULL ELSE to_jsonb(NEW.commodities) END,
      NEW.status,
      v_active,
      NEW.license_class,
      now(),
      to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM-DD"T"HH24:MI:SS'),
      to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM-DD"T"HH24:MI:SS')
    WHERE NOT EXISTS (
      SELECT 1
      FROM gapmc.trader_licences t
      WHERE t.licence_no = NEW.license_number
    );
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_trader_licence_from_applications ON public.applications;
CREATE TRIGGER trg_sync_trader_licence_from_applications AFTER INSERT OR UPDATE OF license_number, trader_name, firm_name, license_class, yard, mobile_number, email, business_address, residential_address, pan_number, gst_number, commodities, commodity, status, issue_date, expiry_date, superseded_by_license_number, updated_at ON public.applications FOR EACH ROW EXECUTE FUNCTION gapmc.sync_trader_licence_from_applications();

DROP TRIGGER IF EXISTS trg_sync_trader_licence_from_applications_del ON public.applications;
CREATE TRIGGER trg_sync_trader_licence_from_applications_del AFTER DELETE ON public.applications FOR EACH ROW EXECUTE FUNCTION gapmc.sync_trader_licence_from_applications();
