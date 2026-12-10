UPDATE posts SET body='whoever approved the crepe under emergency supplies: i owe you my life 🫡'
WHERE id='scene-gojo' AND author='fandom-gojo' AND source='fixture' AND status='approved'
  AND revision=1 AND body='whoever approved the crepe under emergency supplies: i owe you my life ??';

UPDATE posts SET body='The curse at platform two asked to speak to my supervisor at 5:59. My condolences to the supervisor.'
WHERE id='scene-nanami' AND author='fandom-nanami' AND source='fixture' AND status='approved'
  AND revision=1 AND body='Finished at 5:58. The bakery had one roll left. Excellent evening.';

UPDATE actor_life_events SET location='Tokyo Station', summary='A curse at platform two asked Nanami for a supervisor one minute before the end of his shift.',
  caption='The curse at platform two asked to speak to my supervisor at 5:59. My condolences to the supervisor.'
WHERE id='initial-fandom-nanami' AND actor_id='fandom-nanami' AND origin='fixture'
  AND caption='Finished at 5:58. The bakery had one roll left. Excellent evening.';

UPDATE memories SET summary=(SELECT body FROM posts WHERE id='scene-nanami')
WHERE id IN ('timeline-memory-scene-nanami-gojo','timeline-memory-scene-nanami-geto','timeline-memory-scene-nanami-sophie')
  AND source_kind='post' AND source_id='scene-nanami' AND source_revision=1
  AND summary='Finished at 5:58. The bakery had one roll left. Excellent evening.'
  AND EXISTS(SELECT 1 FROM posts WHERE id='scene-nanami' AND source='fixture' AND revision=1 AND status='approved');

UPDATE posts SET body=CASE id
  WHEN 'scene-nanami-gojo' THEN 'i said i was your supervisor and it got back on the train lmao'
  WHEN 'scene-nanami-geto' THEN 'Did it use his name? I wonder how many of those complaints Satoru has been handling.'
  WHEN 'scene-nanami-sophie' THEN 'Ours lives in the hearth. Easiest thing is to tell it management is made of wood.'
END
WHERE parent='scene-nanami' AND source='fixture' AND status='approved' AND revision=1 AND (
  (id='scene-nanami-gojo' AND author='fandom-gojo' AND body='you didn''t tell me we were clocking out at 5:58') OR
  (id='scene-nanami-geto' AND author='fandom-geto' AND body='The one by the station? The last roll there is always the best.') OR
  (id='scene-nanami-sophie' AND author='fandom-sophie' AND body='No need to tell us where unless you want company tomorrow.')
);

UPDATE posts SET body='who do you even cc on a curse complaint 😭'
WHERE id='scene-nanami-ambient-0' AND author='ambient-jjk-0' AND source='ambient' AND status='approved'
  AND revision=1 AND body='i''m sat ??';

UPDATE posts SET body='5:59 is diabolical'
WHERE id='scene-nanami-ambient-1' AND author='ambient-jjk-1' AND source='ambient' AND status='approved'
  AND revision=1 AND body='crying at this';

INSERT OR IGNORE INTO posts (id,author,body,kind,parent,root,depth,world,source,created_at)
SELECT 'scene-howl-sophie-howl','fandom-howl','whose cups exactly','reply',r.id,r.parent,2,r.world,'fixture',r.created_at+11000
FROM posts r WHERE r.id='scene-howl-sophie' AND r.author='fandom-sophie' AND r.source='fixture' AND r.status='approved'
  AND r.parent='scene-howl';

INSERT OR IGNORE INTO posts (id,author,body,kind,parent,root,depth,world,source,created_at)
SELECT 'scene-howl-sophie-howl-sophie','fandom-sophie','yours is the one i haven''t put back','reply',r.id,r.root,3,r.world,'fixture',r.created_at+9000
FROM posts r WHERE r.id='scene-howl-sophie-howl' AND r.author='fandom-howl' AND r.source='fixture' AND r.status='approved'
  AND r.root='scene-howl';

INSERT OR IGNORE INTO posts (id,author,body,kind,parent,root,depth,world,source,created_at)
SELECT 'scene-frieren-gojo','fandom-gojo','have you tried renaming it back and seeing if anyone notices','reply',p.id,p.id,1,p.world,'fixture',p.created_at+57000
FROM posts p WHERE p.id='scene-frieren' AND p.author='fandom-frieren' AND p.source='fixture' AND p.status='approved';

UPDATE posts SET body=body||' [party records](https://frieren-anime.jp/character/)'
WHERE id='scene-frieren' AND author='fandom-frieren' AND source='fixture' AND status='approved'
  AND revision=1 AND body IN ('they renamed this road again. i''m starting to think i should date the maps ??',
    'they renamed this road again. i’m starting to think i should date the maps 🍵');
