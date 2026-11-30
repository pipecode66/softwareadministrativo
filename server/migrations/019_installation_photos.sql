CREATE TABLE installation_photos (
  id uuid PRIMARY KEY,
  installation_id uuid NOT NULL REFERENCES installations(id),
  requested_event_id uuid REFERENCES installation_events(id),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 6),
  uploaded_by uuid NOT NULL REFERENCES users(id),
  image bytea NOT NULL CHECK (octet_length(image) BETWEEN 4 AND 163840),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (requested_event_id IS NOT NULL OR position = 1)
);
CREATE UNIQUE INDEX installation_reference_photo_idx ON installation_photos(installation_id)
  WHERE requested_event_id IS NULL;
CREATE UNIQUE INDEX installation_progress_photo_idx ON installation_photos(requested_event_id, position)
  WHERE requested_event_id IS NOT NULL;
ALTER TABLE installation_photos ENABLE ROW LEVEL SECURITY;
