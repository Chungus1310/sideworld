-- The original fixture used typographic punctuation and an emoji.
UPDATE posts SET body='i said i was your supervisor and it got back on the train lmao'
WHERE id='scene-nanami-gojo' AND author='fandom-gojo' AND parent='scene-nanami'
  AND source='fixture' AND status='approved' AND revision=1
  AND body='you didn’t tell me we were clocking out at 5:58';

UPDATE posts SET body='who do you even cc on a curse complaint 😭'
WHERE id='scene-nanami-ambient-0' AND author='ambient-jjk-0' AND parent='scene-nanami'
  AND source='ambient' AND status='approved' AND revision=1
  AND body='i’m sat 👀';
