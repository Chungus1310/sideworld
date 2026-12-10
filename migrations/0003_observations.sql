ALTER TABLE memories ADD COLUMN observed_actor TEXT REFERENCES actors(id);
CREATE TRIGGER memories_observe AFTER INSERT ON memories WHEN NEW.observed_actor IS NOT NULL BEGIN
 INSERT OR IGNORE INTO knowledge VALUES (NEW.owner,NEW.id,'direct',NEW.created_at);
 INSERT OR IGNORE INTO graph_nodes SELECT 'actor:'||id,world,'actor',name,id FROM actors
  WHERE id IN (NEW.owner,NEW.observed_actor) AND NEW.scope='public';
 INSERT OR IGNORE INTO memory_entities SELECT NEW.id,'actor:'||NEW.observed_actor,'subject' WHERE NEW.scope='public';
 INSERT INTO graph_edges SELECT 'actor:'||NEW.owner,'actor:'||NEW.observed_actor,'observed','public',NEW.world,NEW.id,1,NEW.expires_at
  WHERE NEW.scope='public' AND NEW.owner<>NEW.observed_actor
  ON CONFLICT(from_node,to_node,relation,scope,scope_id) DO UPDATE SET evidence=excluded.evidence,
   strength=min(100,graph_edges.strength+1),expires_at=excluded.expires_at;
 INSERT INTO actor_relationships SELECT NEW.owner,NEW.observed_actor,0,0,0,1,NEW.id,1
  WHERE NEW.scope='public' AND NEW.owner<>NEW.observed_actor
  ON CONFLICT(actor_id,target) DO UPDATE SET familiarity=min(100,familiarity+1),evidence=excluded.evidence,version=version+1;
END;
