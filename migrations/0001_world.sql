PRAGMA foreign_keys=ON;
CREATE TABLE users (
 id TEXT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','mod','admin')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','deleted')),
 age_attested_at INTEGER, terms_version INTEGER, ai_consent_at INTEGER, dm_ai_consent_at INTEGER,
 created_at INTEGER NOT NULL, preferences TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE auth_identities (
 provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
 PRIMARY KEY(provider,subject)
);
CREATE INDEX identities_user ON auth_identities(user_id);
CREATE TABLE auth_sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE INDEX sessions_user ON auth_sessions(user_id);
CREATE INDEX sessions_expiry ON auth_sessions(expires_at);
CREATE TABLE auth_oauth_states (
 state_hash TEXT PRIMARY KEY, provider TEXT NOT NULL, binding_hash TEXT NOT NULL,
 verifier TEXT, return_path TEXT NOT NULL, expires_at INTEGER NOT NULL, consumed_at INTEGER
);
CREATE INDEX states_expiry ON auth_oauth_states(expires_at);
CREATE TABLE worlds (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, lore TEXT NOT NULL, next_tick_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE actors (
 id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN ('human','bot','ambient')),
 handle TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '',
 avatar TEXT, world TEXT NOT NULL REFERENCES worlds(id), tags TEXT NOT NULL DEFAULT '[]',
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','unlisted','private')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft','pending','active','paused','rejected','suspended','deleted')),
 version INTEGER NOT NULL DEFAULT 1, dm_enabled INTEGER NOT NULL DEFAULT 0 CHECK(dm_enabled IN (0,1)),
 bots_enabled INTEGER NOT NULL DEFAULT 1 CHECK(bots_enabled IN (0,1)),
 created_at INTEGER NOT NULL, CHECK(kind <> 'human' OR owner IS NOT NULL)
);
CREATE UNIQUE INDEX actors_human ON actors(owner) WHERE kind='human' AND status<>'deleted';
CREATE INDEX actors_owned ON actors(owner,kind,status);
CREATE INDEX actors_discover ON actors(visibility,status,created_at DESC,id DESC);
CREATE INDEX actors_world ON actors(world,visibility,status,created_at DESC,id DESC);
CREATE TABLE persona_details (actor_id TEXT PRIMARY KEY REFERENCES actors(id), private_notes TEXT NOT NULL DEFAULT '', voice TEXT NOT NULL DEFAULT '');
CREATE TABLE character_cards (
 actor_id TEXT PRIMARY KEY REFERENCES actors(id), definition TEXT NOT NULL, creator TEXT NOT NULL,
 license TEXT NOT NULL, source_url TEXT, rights_at INTEGER, download INTEGER NOT NULL CHECK(download IN (0,1)),
 approved_version INTEGER, format TEXT NOT NULL
);
CREATE TABLE actor_runtime (
 actor_id TEXT PRIMARY KEY REFERENCES actors(id), activity TEXT NOT NULL, mood TEXT NOT NULL,
 goal TEXT NOT NULL, location TEXT NOT NULL, due_at INTEGER NOT NULL, last_post_at INTEGER,
 last_reply_at INTEGER, version INTEGER NOT NULL DEFAULT 1, fictional_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX runtime_due ON actor_runtime(due_at,actor_id);
CREATE TABLE ticks (
 id TEXT PRIMARY KEY, world TEXT NOT NULL REFERENCES worlds(id), slot INTEGER NOT NULL,
 seed INTEGER NOT NULL, status TEXT NOT NULL, selected TEXT NOT NULL, created_at INTEGER NOT NULL, finished_at INTEGER,
 UNIQUE(world,slot)
);
CREATE INDEX ticks_public ON ticks(status,finished_at DESC);
CREATE TABLE world_events (
 id TEXT PRIMARY KEY, world TEXT NOT NULL REFERENCES worlds(id), tick_id TEXT REFERENCES ticks(id),
 summary TEXT NOT NULL, fictional_at INTEGER NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL
);
CREATE INDEX events_world ON world_events(world,status,created_at DESC);
CREATE TABLE posts (
 id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES actors(id), body TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('post','reply','quote')), parent TEXT REFERENCES posts(id),
 root TEXT REFERENCES posts(id), quote TEXT REFERENCES posts(id), depth INTEGER NOT NULL DEFAULT 0 CHECK(depth BETWEEN 0 AND 4),
 world TEXT NOT NULL REFERENCES worlds(id), source TEXT NOT NULL CHECK(source IN ('human','fixture','simulation','ambient')),
 status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','hidden','deleted')),
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','unlisted','private')),
 revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, edited_at INTEGER, action_key TEXT UNIQUE, media_id TEXT REFERENCES media(id),
 CHECK((kind='reply' AND parent IS NOT NULL AND root IS NOT NULL AND quote IS NULL AND depth>0) OR
 (kind='quote' AND quote IS NOT NULL AND parent IS NULL AND root IS NULL AND depth=0) OR
 (kind='post' AND quote IS NULL AND parent IS NULL AND root IS NULL AND depth=0))
);
CREATE INDEX posts_feed ON posts(status,visibility,created_at DESC,id DESC) WHERE parent IS NULL;
CREATE INDEX posts_world ON posts(world,status,visibility,created_at DESC,id DESC) WHERE parent IS NULL;
CREATE INDEX posts_author ON posts(author,created_at DESC,id DESC);
CREATE INDEX posts_parent ON posts(parent,created_at DESC,id DESC);
CREATE INDEX posts_root ON posts(root,created_at DESC,id DESC);
CREATE TABLE post_revisions (post_id TEXT NOT NULL REFERENCES posts(id), revision INTEGER NOT NULL, body TEXT NOT NULL, changed_at INTEGER NOT NULL, PRIMARY KEY(post_id,revision));
CREATE TABLE post_mentions (post_id TEXT NOT NULL REFERENCES posts(id), actor_id TEXT NOT NULL REFERENCES actors(id), PRIMARY KEY(post_id,actor_id));
CREATE INDEX mentions_actor ON post_mentions(actor_id,post_id);
CREATE TABLE post_tags (post_id TEXT NOT NULL REFERENCES posts(id), tag TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(post_id,tag));
CREATE INDEX tags_recent ON post_tags(created_at DESC,tag);
CREATE TABLE follows (follower TEXT NOT NULL REFERENCES actors(id), followee TEXT NOT NULL REFERENCES actors(id), created_at INTEGER NOT NULL, PRIMARY KEY(follower,followee), CHECK(follower<>followee));
CREATE INDEX follows_reverse ON follows(followee,created_at DESC,follower DESC);
CREATE INDEX follows_out ON follows(follower,created_at DESC,followee DESC);
CREATE TABLE reactions (actor_id TEXT NOT NULL REFERENCES actors(id), post_id TEXT NOT NULL REFERENCES posts(id), kind TEXT NOT NULL CHECK(kind IN ('like','repost')), created_at INTEGER NOT NULL, PRIMARY KEY(actor_id,post_id,kind));
CREATE INDEX reactions_count ON reactions(post_id,kind);
CREATE TABLE bookmarks (user_id TEXT NOT NULL REFERENCES users(id), post_id TEXT NOT NULL REFERENCES posts(id), created_at INTEGER NOT NULL, PRIMARY KEY(user_id,post_id));
CREATE INDEX bookmarks_time ON bookmarks(user_id,created_at DESC,post_id DESC);
CREATE TABLE blocks (user_id TEXT NOT NULL REFERENCES users(id), actor_id TEXT NOT NULL REFERENCES actors(id), created_at INTEGER NOT NULL, PRIMARY KEY(user_id,actor_id));
CREATE INDEX blocks_actor ON blocks(actor_id,user_id);
CREATE TABLE mutes (user_id TEXT NOT NULL REFERENCES users(id), actor_id TEXT NOT NULL REFERENCES actors(id), created_at INTEGER NOT NULL, PRIMARY KEY(user_id,actor_id));
CREATE TABLE conversations (
 id TEXT PRIMARY KEY, pair_key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('human_human','human_bot')),
 first_actor TEXT NOT NULL REFERENCES actors(id), second_actor TEXT NOT NULL REFERENCES actors(id),
 requested_by TEXT NOT NULL REFERENCES actors(id), state TEXT NOT NULL CHECK(state IN ('requested','accepted','declined')),
 updated_at INTEGER NOT NULL, last_message_id TEXT, sequence INTEGER NOT NULL DEFAULT 0,
 CHECK(first_actor<second_actor)
);
CREATE TABLE conversation_members (
 conversation_id TEXT NOT NULL REFERENCES conversations(id), actor_id TEXT NOT NULL REFERENCES actors(id),
 last_read INTEGER NOT NULL DEFAULT 0, archived_at INTEGER, updated_at INTEGER NOT NULL,
 PRIMARY KEY(conversation_id,actor_id)
);
CREATE INDEX inbox ON conversation_members(actor_id,archived_at,updated_at DESC,conversation_id DESC);
CREATE TABLE messages (
 id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id), sender TEXT NOT NULL REFERENCES actors(id),
 body TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('human','simulation','fixture')),
 status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','hidden','deleted')), created_at INTEGER NOT NULL,
 sequence INTEGER NOT NULL, action_key TEXT UNIQUE, UNIQUE(conversation_id,sequence)
);
CREATE INDEX messages_page ON messages(conversation_id,sequence DESC);
CREATE TABLE notifications (
 id TEXT PRIMARY KEY, recipient TEXT NOT NULL REFERENCES users(id), type TEXT NOT NULL, actor_id TEXT REFERENCES actors(id),
 object_id TEXT NOT NULL, dedupe TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, read_at INTEGER
);
CREATE INDEX notifications_user ON notifications(recipient,created_at DESC,id DESC);
CREATE INDEX notifications_unread ON notifications(recipient,read_at,created_at DESC);
CREATE TABLE media (
 id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id), path TEXT NOT NULL, origin TEXT NOT NULL,
 status TEXT NOT NULL, alt TEXT NOT NULL, credit TEXT NOT NULL, license TEXT NOT NULL
);
CREATE TABLE media_blobs (media_id TEXT PRIMARY KEY REFERENCES media(id), bytes BLOB NOT NULL, mime TEXT NOT NULL);
CREATE TABLE reports (
 id TEXT PRIMARY KEY, reporter TEXT NOT NULL REFERENCES users(id), type TEXT NOT NULL, target TEXT NOT NULL,
 category TEXT NOT NULL, note TEXT NOT NULL, evidence TEXT, status TEXT NOT NULL DEFAULT 'open',
 created_at INTEGER NOT NULL, UNIQUE(reporter,type,target,category)
);
CREATE INDEX reports_queue ON reports(status,created_at DESC,id DESC);
CREATE TABLE moderation_decisions (
 id TEXT PRIMARY KEY, target_type TEXT NOT NULL, target TEXT NOT NULL, version INTEGER NOT NULL,
 decision TEXT NOT NULL, category TEXT NOT NULL, policy INTEGER NOT NULL DEFAULT 1,
 reviewer TEXT REFERENCES users(id), created_at INTEGER NOT NULL
);
CREATE INDEX moderation_target ON moderation_decisions(target_type,target,created_at DESC);
CREATE TABLE sanctions (id TEXT PRIMARY KEY, type TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, reviewer TEXT NOT NULL, created_at INTEGER NOT NULL, lifted_at INTEGER);
CREATE TABLE audit_log (id TEXT PRIMARY KEY, reviewer TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, request_id TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX audit_recent ON audit_log(created_at DESC);
CREATE TABLE graph_nodes (
 id TEXT PRIMARY KEY, world TEXT NOT NULL REFERENCES worlds(id), kind TEXT NOT NULL, label TEXT NOT NULL, actor_id TEXT REFERENCES actors(id),
 UNIQUE(world,kind,label,actor_id)
);
CREATE INDEX graph_actors ON graph_nodes(actor_id);
CREATE TABLE memories (
 id TEXT PRIMARY KEY, world TEXT NOT NULL REFERENCES worlds(id), owner TEXT NOT NULL REFERENCES actors(id),
 source_kind TEXT NOT NULL, source_id TEXT NOT NULL, source_revision INTEGER NOT NULL,
 summary TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('public','actor_private','conversation','world')),
 scope_id TEXT NOT NULL, confidence REAL NOT NULL CHECK(confidence BETWEEN 0 AND 1), salience INTEGER NOT NULL DEFAULT 1,
 expires_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL,
 UNIQUE(owner,source_kind,source_id,source_revision,scope,scope_id)
);
CREATE INDEX memories_source ON memories(source_kind,source_id);
CREATE INDEX memories_expiry ON memories(expires_at);
CREATE TABLE knowledge (actor_id TEXT NOT NULL REFERENCES actors(id), memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE, learned_via TEXT NOT NULL, learned_at INTEGER NOT NULL, PRIMARY KEY(actor_id,memory_id));
CREATE INDEX knowledge_recent ON knowledge(actor_id,learned_at DESC);
CREATE TABLE memory_entities (memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE, node_id TEXT NOT NULL REFERENCES graph_nodes(id), role TEXT NOT NULL, PRIMARY KEY(memory_id,node_id,role));
CREATE TABLE graph_edges (
 from_node TEXT NOT NULL REFERENCES graph_nodes(id), to_node TEXT NOT NULL REFERENCES graph_nodes(id), relation TEXT NOT NULL,
 scope TEXT NOT NULL, scope_id TEXT NOT NULL, evidence TEXT REFERENCES memories(id) ON DELETE CASCADE, strength INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 PRIMARY KEY(from_node,to_node,relation,scope,scope_id)
);
CREATE INDEX edges_reverse ON graph_edges(to_node,scope);
CREATE TABLE actor_relationships (
 actor_id TEXT NOT NULL REFERENCES actors(id), target TEXT NOT NULL REFERENCES actors(id), affinity INTEGER NOT NULL CHECK(affinity BETWEEN -100 AND 100),
 trust INTEGER NOT NULL CHECK(trust BETWEEN -100 AND 100), tension INTEGER NOT NULL CHECK(tension BETWEEN 0 AND 100),
 familiarity INTEGER NOT NULL CHECK(familiarity BETWEEN 0 AND 100), evidence TEXT REFERENCES memories(id) ON DELETE CASCADE,
 version INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(actor_id,target)
);
CREATE TABLE jobs (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT REFERENCES users(id), actor_id TEXT REFERENCES actors(id),
 subject TEXT, target TEXT, version INTEGER NOT NULL, dedupe TEXT NOT NULL UNIQUE, status TEXT NOT NULL,
 priority INTEGER NOT NULL, run_after INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER, attempt INTEGER NOT NULL DEFAULT 0,
 max_attempts INTEGER NOT NULL DEFAULT 3, error TEXT, result TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX jobs_due ON jobs(status,run_after,priority DESC);
CREATE INDEX jobs_lease ON jobs(status,lease_until);
CREATE INDEX jobs_subject ON jobs(subject,status);
CREATE INDEX jobs_actor ON jobs(actor_id,status);
CREATE INDEX jobs_owner ON jobs(owner,status);
CREATE TABLE idempotency (
 user_id TEXT NOT NULL REFERENCES users(id), route TEXT NOT NULL, key TEXT NOT NULL,
 request_hash TEXT NOT NULL, result TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(user_id,route,key)
);
CREATE INDEX idempotency_expiry ON idempotency(expires_at);
CREATE TABLE rate_buckets (bucket TEXT PRIMARY KEY, used INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX rate_expiry ON rate_buckets(expires_at);
CREATE TABLE inference_runs (
 id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), attempt INTEGER NOT NULL, owner TEXT,
 model TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, tokens INTEGER NOT NULL, actual_tokens INTEGER, provider_id TEXT,
 error TEXT, latency INTEGER, day INTEGER NOT NULL, created_at INTEGER NOT NULL, UNIQUE(job_id,attempt)
);
CREATE INDEX inference_day ON inference_runs(day,role);
CREATE INDEX inference_user ON inference_runs(day,owner);
CREATE INDEX inference_active ON inference_runs(status,created_at);
CREATE TABLE model_health (model TEXT PRIMARY KEY, verified_at INTEGER NOT NULL, cooldown_until INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, error TEXT);
CREATE TABLE app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE VIRTUAL TABLE posts_fts USING fts5(id UNINDEXED, body, tokenize='unicode61');
CREATE VIRTUAL TABLE memory_fts USING fts5(id UNINDEXED, summary, tokenize='unicode61');
CREATE TRIGGER posts_fts_create AFTER INSERT ON posts WHEN NEW.status='approved' AND NEW.visibility='public' BEGIN
 INSERT INTO posts_fts (id,body) VALUES (NEW.id,NEW.body);
END;
CREATE TRIGGER posts_fts_change AFTER UPDATE OF body,status,visibility ON posts BEGIN
 DELETE FROM posts_fts WHERE id=OLD.id;
 INSERT INTO posts_fts (id,body) SELECT NEW.id,NEW.body WHERE NEW.status='approved' AND NEW.visibility='public';
END;
CREATE TRIGGER posts_fts_remove AFTER DELETE ON posts BEGIN
 DELETE FROM posts_fts WHERE id=OLD.id;
END;
CREATE TRIGGER memories_fts_create AFTER INSERT ON memories WHEN NEW.scope='public' AND NEW.status='active' BEGIN
 INSERT INTO memory_fts (id,summary) VALUES (NEW.id,NEW.summary);
END;
CREATE TRIGGER memories_fts_remove AFTER DELETE ON memories BEGIN
 DELETE FROM memory_fts WHERE id=OLD.id;
END;
CREATE TRIGGER memories_fts_expire AFTER UPDATE OF status ON memories WHEN NEW.status<>'active' BEGIN
 DELETE FROM memory_fts WHERE id=OLD.id;
END;
