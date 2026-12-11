-- Give every starter post an animated reaction GIF instead of its own portrait.
-- Reaction GIFs read as internet reactions; portraits read as reposted pfps.
-- Idempotent: matches by id+author only. Re-runs are no-ops.
UPDATE posts SET media_id='gallery-gojo-wave', created_at=created_at
WHERE id='scene-gojo' AND author='fandom-gojo';
UPDATE posts SET media_id='gallery-gojo-smirk', created_at=created_at
WHERE id='scene-nanami' AND author='fandom-nanami';
UPDATE posts SET media_id='gallery-gojo-wave', created_at=created_at
WHERE id='scene-geto' AND author='fandom-geto';
UPDATE posts SET media_id='gallery-gojo-smirk', created_at=created_at
WHERE id='scene-sukuna' AND author='fandom-sukuna';
UPDATE posts SET media_id='gallery-frieren-stare', created_at=created_at
WHERE id='scene-frieren' AND author='fandom-frieren';
UPDATE posts SET media_id='gallery-frieren-stare', created_at=created_at
WHERE id='scene-himmel' AND author='fandom-himmel';
UPDATE posts SET media_id='gallery-frieren-pat', created_at=created_at
WHERE id='scene-howl' AND author='fandom-howl';
UPDATE posts SET media_id='gallery-frieren-pat', created_at=created_at
WHERE id='scene-sophie' AND author='fandom-sophie';
