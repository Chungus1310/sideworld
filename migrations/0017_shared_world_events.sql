-- Shared-world events: one neutral world moment per tick, with per-actor life
-- interpretation. Columns are additive; existing rows keep NULL and every read
-- path treats NULL as "not part of a world event".
ALTER TABLE posts ADD COLUMN world_event_id TEXT REFERENCES world_events(id);
ALTER TABLE actor_life_events ADD COLUMN world_event_id TEXT REFERENCES world_events(id);
ALTER TABLE memories ADD COLUMN world_event_id TEXT REFERENCES world_events(id);
CREATE INDEX life_world_event ON actor_life_events(world_event_id,actor_id);
CREATE INDEX posts_world_event ON posts(world_event_id,created_at DESC);
CREATE INDEX memories_world_event ON memories(world_event_id,owner);
