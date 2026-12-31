-- Index reservation references for fast idempotency checks during settlement.
-- Non-unique by design so existing historical events are never rejected or rewritten.
CREATE INDEX IF NOT EXISTS ai_usage_events_reservation_idx
  ON ai_usage_events(reservation_id)
  WHERE reservation_id IS NOT NULL;
