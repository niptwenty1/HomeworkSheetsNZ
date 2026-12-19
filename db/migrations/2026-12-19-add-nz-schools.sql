BEGIN;

CREATE TABLE IF NOT EXISTS nz_schools (
  id bigint PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  city text NOT NULL DEFAULT ''
);

ALTER TABLE nz_schools ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON nz_schools TO service_role;

CREATE OR REPLACE FUNCTION replace_nz_schools(schools jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  school_count integer;
BEGIN
  IF jsonb_typeof(schools) IS DISTINCT FROM 'array' OR jsonb_array_length(schools) < 1000 THEN
    RAISE EXCEPTION 'School directory is empty or incomplete';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('replace_nz_schools'));

  INSERT INTO nz_schools (id, name, city)
  SELECT id, name, city FROM jsonb_to_recordset(schools) AS school(id bigint, name text, city text)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city;

  DELETE FROM nz_schools AS existing
  WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_to_recordset(schools) AS school(id bigint)
    WHERE school.id = existing.id
  );

  SELECT count(*) INTO school_count FROM nz_schools;
  RETURN school_count;
END;
$$;

REVOKE ALL ON FUNCTION replace_nz_schools(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION replace_nz_schools(jsonb) TO service_role;

COMMIT;
