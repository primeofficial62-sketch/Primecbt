-- Prevent duplicate successful usage events when a reservation is settled more than once.
-- Additive and non-destructive; existing events are preserved.
CREATE UNIQUE INDEX IF NOT EXISTS ai_usage_events_reservation_unique
  ON ai_usage_events(reservation_id)
  WHERE reservation_id IS NOT NULL;
