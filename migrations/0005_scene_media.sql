ALTER TABLE messages ADD COLUMN media_id TEXT REFERENCES media(id);
ALTER TABLE media ADD COLUMN created_at INTEGER;
CREATE INDEX post_attachments ON posts(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX message_attachments ON messages(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX media_age ON media(created_at) WHERE created_at IS NOT NULL;
