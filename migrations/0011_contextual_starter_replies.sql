UPDATE posts SET body='not the crepe on the expense report 😭'
WHERE id='scene-gojo-ambient-0' AND parent='scene-gojo' AND author='ambient-jjk-0'
  AND source='ambient' AND status='approved' AND revision=1 AND body IN ('the timing 😭','the timing ??');

UPDATE posts SET body='someone get the receipt before he edits it again'
WHERE id='scene-gojo-ambient-1' AND parent='scene-gojo' AND author='ambient-jjk-1'
  AND source='ambient' AND status='approved' AND revision=1 AND body IN ('i’m sat 👀','i''m sat ??');

UPDATE posts SET body='Personal expenses had two words, Satoru. How did you turn them into an emergency?'
WHERE id='scene-gojo-geto' AND parent='scene-gojo' AND author='fandom-geto'
  AND source='fixture' AND status='approved' AND revision=1
  AND body IN ('You spelled "disaster relief" correctly this time. I assume someone helped.',
    'You spelled “disaster relief” correctly this time. I assume someone helped.');

-- Recheck the paid route against the live catalog after a previous price-only rejection.
UPDATE model_health SET cooldown_until=0
WHERE model='grok-4.7' AND error='price_limit_exceeded';
