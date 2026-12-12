-- Replace shipped fandom/anime fixtures with the original Sideworld cast.
-- Only fixture actors/content are removed; human-authored rows remain intact.
PRAGMA foreign_keys=ON;

-- Remove dependent fixture content first so existing local installs can reseed cleanly.
DELETE FROM inference_runs WHERE job_id IN (SELECT id FROM jobs WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%');
DELETE FROM jobs WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM messages WHERE sender LIKE 'fandom-%' OR sender LIKE 'seed-%' OR sender LIKE 'ambient-%' OR sender LIKE 'cast-%'
  OR conversation_id IN (SELECT id FROM conversations WHERE kind='human_bot' AND (first_actor LIKE 'fandom-%' OR first_actor LIKE 'seed-%' OR first_actor LIKE 'ambient-%' OR first_actor LIKE 'cast-%' OR second_actor LIKE 'fandom-%' OR second_actor LIKE 'seed-%' OR second_actor LIKE 'ambient-%' OR second_actor LIKE 'cast-%'));
DELETE FROM notifications WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM conversation_members WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%'
  OR conversation_id IN (SELECT id FROM conversations WHERE kind='human_bot' AND (first_actor LIKE 'fandom-%' OR first_actor LIKE 'seed-%' OR first_actor LIKE 'ambient-%' OR first_actor LIKE 'cast-%' OR second_actor LIKE 'fandom-%' OR second_actor LIKE 'seed-%' OR second_actor LIKE 'ambient-%' OR second_actor LIKE 'cast-%'));
DELETE FROM conversations WHERE kind='human_bot' AND (first_actor LIKE 'fandom-%' OR first_actor LIKE 'seed-%' OR first_actor LIKE 'ambient-%' OR first_actor LIKE 'cast-%' OR second_actor LIKE 'fandom-%' OR second_actor LIKE 'seed-%' OR second_actor LIKE 'ambient-%' OR second_actor LIKE 'cast-%');
DELETE FROM blocks WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM mutes WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';

DELETE FROM post_tags WHERE post_id IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM post_mentions WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%'
  OR post_id IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM post_revisions WHERE post_id IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM reactions WHERE post_id IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%')) OR actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM bookmarks WHERE post_id IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
-- Posts self-reference their parent, so remove nested fixture replies deepest-first.
DELETE FROM posts WHERE depth=4 AND (author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM posts WHERE depth=3 AND (author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM posts WHERE depth=2 AND (author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM posts WHERE depth=1 AND (author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));
DELETE FROM posts WHERE depth=0 AND (author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%' OR root IN (SELECT id FROM posts WHERE author LIKE 'fandom-%' OR author LIKE 'seed-%' OR author LIKE 'ambient-%' OR author LIKE 'cast-%'));

DELETE FROM knowledge WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%' OR memory_id IN (SELECT id FROM memories WHERE owner LIKE 'fandom-%' OR owner LIKE 'seed-%' OR owner LIKE 'ambient-%' OR owner LIKE 'cast-%');
DELETE FROM memory_entities WHERE memory_id IN (SELECT id FROM memories WHERE owner LIKE 'fandom-%' OR owner LIKE 'seed-%' OR owner LIKE 'ambient-%' OR owner LIKE 'cast-%');
UPDATE memories SET observed_actor=NULL WHERE observed_actor LIKE 'fandom-%' OR observed_actor LIKE 'seed-%' OR observed_actor LIKE 'ambient-%' OR observed_actor LIKE 'cast-%';
DELETE FROM memories WHERE owner LIKE 'fandom-%' OR owner LIKE 'seed-%' OR owner LIKE 'ambient-%' OR owner LIKE 'cast-%';
DELETE FROM graph_edges WHERE from_node LIKE 'actor:fandom-%' OR from_node LIKE 'actor:seed-%' OR from_node LIKE 'actor:ambient-%' OR from_node LIKE 'actor:cast-%' OR to_node LIKE 'actor:fandom-%' OR to_node LIKE 'actor:seed-%' OR to_node LIKE 'actor:ambient-%' OR to_node LIKE 'actor:cast-%';
DELETE FROM actor_relationships WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%' OR target LIKE 'fandom-%' OR target LIKE 'seed-%' OR target LIKE 'ambient-%' OR target LIKE 'cast-%';
DELETE FROM actor_life_events WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM graph_nodes WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM persona_details WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM character_cards WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM actor_runtime WHERE actor_id LIKE 'fandom-%' OR actor_id LIKE 'seed-%' OR actor_id LIKE 'ambient-%' OR actor_id LIKE 'cast-%';
DELETE FROM follows WHERE follower LIKE 'fandom-%' OR follower LIKE 'seed-%' OR follower LIKE 'ambient-%' OR follower LIKE 'cast-%' OR followee LIKE 'fandom-%' OR followee LIKE 'seed-%' OR followee LIKE 'ambient-%' OR followee LIKE 'cast-%';
DELETE FROM actors WHERE id LIKE 'fandom-%' OR id LIKE 'seed-%' OR id LIKE 'ambient-%' OR id LIKE 'cast-%';

-- Retire copied art without breaking user posts/messages that referenced a gallery item.
UPDATE posts SET media_id=NULL WHERE media_id IN (SELECT id FROM media WHERE path LIKE '/fandom/%' OR id LIKE 'gallery-%' OR id LIKE 'seed-%');
UPDATE messages SET media_id=NULL WHERE media_id IN (SELECT id FROM media WHERE path LIKE '/fandom/%' OR id LIKE 'gallery-%' OR id LIKE 'seed-%');
DELETE FROM media_lookup_cache WHERE media_id IN (SELECT id FROM media WHERE path LIKE '/fandom/%' OR id LIKE 'gallery-%' OR id LIKE 'seed-%');
DELETE FROM media_blobs WHERE media_id IN (SELECT id FROM media WHERE path LIKE '/fandom/%' OR id LIKE 'gallery-%' OR id LIKE 'seed-%');
DELETE FROM media WHERE path LIKE '/fandom/%' OR id LIKE 'gallery-%' OR id LIKE 'seed-%';

-- Drop legacy worlds only when no human/custom actor still references them.
DELETE FROM worlds WHERE id IN ('jjk','journeys-end','moving-castle','commons','greenline','harbor')
  AND NOT EXISTS (SELECT 1 FROM actors a WHERE a.world=worlds.id)
  AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.world=worlds.id)
  AND NOT EXISTS (SELECT 1 FROM ticks t WHERE t.world=worlds.id)
  AND NOT EXISTS (SELECT 1 FROM world_events e WHERE e.world=worlds.id);
