ALTER TABLE actor_life_events ADD COLUMN status TEXT NOT NULL DEFAULT 'recorded';
ALTER TABLE actor_life_events ADD COLUMN origin TEXT NOT NULL DEFAULT 'fixture';
ALTER TABLE actor_life_events ADD COLUMN consequence TEXT NOT NULL DEFAULT '';
ALTER TABLE actor_life_events ADD COLUMN next_goal TEXT NOT NULL DEFAULT '';
ALTER TABLE actor_life_events ADD COLUMN fictional_at INTEGER NOT NULL DEFAULT 0;
UPDATE actor_life_events SET fictional_at=coalesce((SELECT slot*1800000 FROM ticks WHERE id=tick_id),created_at);
CREATE INDEX life_history ON actor_life_events(actor_id,status,fictional_at DESC,id DESC);

-- Pending shared prompts from older workers are superseded by the next per-character tick.
UPDATE jobs SET status='cancelled',error='simulation_upgraded',lease_token=NULL,lease_until=NULL
WHERE kind='world' AND actor_id IS NULL AND status IN ('queued','retry','dispatched','running');
UPDATE ticks SET status='skipped',finished_at=CAST(strftime('%s','now') AS INTEGER)*1000
WHERE status='active';
