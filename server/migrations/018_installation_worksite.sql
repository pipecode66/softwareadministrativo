-- Previous installations keep their history. Administration confirms their pin
-- before the next location check. Never infer the site from a worker's GPS.
ALTER TABLE installations
  ADD COLUMN site_latitude double precision,
  ADD COLUMN site_longitude double precision,
  ADD CONSTRAINT installations_site_coordinates_check CHECK (
    (site_latitude IS NULL AND site_longitude IS NULL)
    OR (site_latitude IS NOT NULL AND site_longitude IS NOT NULL
        AND site_latitude BETWEEN -90 AND 90 AND site_longitude BETWEEN -180 AND 180)
  );
