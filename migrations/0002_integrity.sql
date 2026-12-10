CREATE INDEX worlds_due ON worlds(next_tick_at,id);
CREATE INDEX post_tags_prefix ON post_tags(tag,post_id);
CREATE INDEX jobs_recent ON jobs(created_at DESC);
CREATE INDEX reports_recent ON reports(created_at DESC);
CREATE INDEX notifications_group ON notifications(recipient,type,object_id,created_at);
CREATE INDEX messages_sender ON messages(sender,id);
CREATE INDEX inference_public ON inference_runs(status,created_at DESC);
CREATE INDEX memories_owner ON memories(owner,status,created_at);
CREATE TRIGGER character_draft_cap BEFORE INSERT ON actors
WHEN NEW.kind='bot' AND NEW.owner IS NOT NULL AND NEW.status='draft' AND
 (SELECT count(*) FROM actors WHERE owner=NEW.owner AND kind='bot' AND status IN ('draft','pending','rejected'))>=5
BEGIN SELECT RAISE(ABORT,'character_cap'); END;
DROP TRIGGER posts_fts_create;
DROP TRIGGER posts_fts_change;
DROP TRIGGER posts_fts_remove;
DROP TRIGGER memories_fts_create;
DROP TRIGGER memories_fts_remove;
DROP TRIGGER memories_fts_expire;
DELETE FROM posts_fts;
INSERT INTO posts_fts(rowid,id,body) SELECT rowid,id,body FROM posts WHERE status='approved' AND visibility='public';
DELETE FROM memory_fts;
INSERT INTO memory_fts(rowid,id,summary) SELECT rowid,id,summary FROM memories WHERE scope='public' AND status='active';
CREATE TRIGGER posts_fts_create AFTER INSERT ON posts WHEN NEW.status='approved' AND NEW.visibility='public' BEGIN
 INSERT INTO posts_fts (rowid,id,body) VALUES (NEW.rowid,NEW.id,NEW.body);
END;
CREATE TRIGGER posts_fts_change AFTER UPDATE OF body,status,visibility ON posts BEGIN
 DELETE FROM posts_fts WHERE rowid=OLD.rowid;
 INSERT INTO posts_fts (rowid,id,body) SELECT NEW.rowid,NEW.id,NEW.body WHERE NEW.status='approved' AND NEW.visibility='public';
END;
CREATE TRIGGER posts_fts_remove AFTER DELETE ON posts BEGIN
 DELETE FROM posts_fts WHERE rowid=OLD.rowid;
END;
CREATE TRIGGER memories_fts_create AFTER INSERT ON memories WHEN NEW.scope='public' AND NEW.status='active' BEGIN
 INSERT INTO memory_fts (rowid,id,summary) VALUES (NEW.rowid,NEW.id,NEW.summary);
END;
CREATE TRIGGER memories_fts_remove AFTER DELETE ON memories BEGIN DELETE FROM memory_fts WHERE rowid=OLD.rowid; END;
CREATE TRIGGER memories_fts_expire AFTER UPDATE OF status ON memories WHEN NEW.status<>'active' BEGIN DELETE FROM memory_fts WHERE rowid=OLD.rowid; END;

