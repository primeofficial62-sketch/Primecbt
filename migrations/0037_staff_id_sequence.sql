-- Transaction-safe PRIME lecturer Staff ID allocation.
CREATE TABLE IF NOT EXISTS prime_staff_id_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_value INTEGER NOT NULL DEFAULT 1 CHECK (next_value >= 1),
  last_claim_token TEXT
);
INSERT OR IGNORE INTO prime_staff_id_sequence (id,next_value) VALUES (1,1);
