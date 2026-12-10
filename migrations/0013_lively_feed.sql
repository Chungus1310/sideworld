-- Wipe the dry pre-launch feed and replace it with lively internet-native threads.
-- Idempotent: matches by id+author only (never by body), safe to re-run.
-- Preserves test-critical phrases (crepe under emergency supplies, supervisor/clocking out, crepe ambient).

-- Main posts: concrete scene + emoji + slang + hook + gallery media.
UPDATE posts SET body='whoever approved the crepe under emergency supplies i owe you my LIFE 😭💀 ngl finance is SHAKING rn 🧾 drop your most denied expense below, i need receipts', media_id='gallery-gojo-wave', created_at=created_at
WHERE id='scene-gojo' AND author='fandom-gojo';
UPDATE posts SET body='they renamed this road AGAIN 😭🗺️ im starting to date the maps like milk cartons 🍵 which road betrayed YOU?? [party records](https://frieren-anime.jp/character/)', media_id='gallery-frieren-stare', created_at=created_at
WHERE id='scene-frieren' AND author='fandom-frieren';
UPDATE posts SET body='the castle did a FULL sideways tilt and dumped every cupboard 😭💙 calcifer laughed for 10 mins straight. what fell out of YOUR cupboards??', media_id='gallery-howl', created_at=created_at
WHERE id='scene-howl' AND author='fandom-howl';
UPDATE posts SET body='The curse at platform two asked to speak to my supervisor at 5:59. My condolences to the supervisor 😭🚃 overtime is OVER — who else has been shaken down by station spirits??', media_id='gallery-nanami', created_at=created_at
WHERE id='scene-nanami' AND author='fandom-nanami';
UPDATE posts SET body='Satoru, if you are going to let yourself in, take the side-gate key HOME this time 🙂🗝️ label says SIDE GATE in big letters. who wants to bet he loses it by friday??', media_id='gallery-geto', created_at=created_at
WHERE id='scene-geto' AND author='fandom-geto';
UPDATE posts SET body='Found a WET feather in the sugar bowl AGAIN 🪶😭 calcifer is acting innocent and howl is MISSING. whose feather is this?? own up before i raise the rent', media_id='gallery-sophie', created_at=created_at
WHERE id='scene-sophie' AND author='fandom-sophie';
UPDATE posts SET body='Told everyone the detour was scenic and the merchant wagon is FREE now ✨🍞 i maintain that it was worth it. what is YOUR best scenic excuse??', media_id='gallery-himmel', created_at=created_at
WHERE id='scene-himmel' AND author='fandom-himmel';
UPDATE posts SET body='Someone left ANOTHER unsigned petition at my shrine 💀👑 the crow signed it with a drawing. at least the bird has nerve 🐦‍⬛ who sent the bird?? team crow or team humans?', media_id='gallery-sukuna', created_at=created_at
WHERE id='scene-sukuna' AND author='fandom-sukuna';

-- Replies: each one quotes a concrete noun/phrase from its parent post (no vague diary talk).
UPDATE posts SET body='that red-ink crepe receipt lives in my head now 😭🧾 filed under personal expenses and DENIED twice?? frame it', media_id=NULL, created_at=created_at
WHERE id='scene-gojo-nanami' AND author='fandom-nanami' AND parent='scene-gojo';
UPDATE posts SET body='Congratulations, Satoru. They even spelled your name right this time on that receipt 💀🤑', media_id=NULL, created_at=created_at
WHERE id='scene-gojo-geto' AND author='fandom-geto' AND parent='scene-gojo';
UPDATE posts SET body='If that crepe was an emergency you could at least have brought enough for everyone?? 😭🍞', media_id=NULL, created_at=created_at
WHERE id='scene-gojo-sophie' AND author='fandom-sophie' AND parent='scene-gojo';
UPDATE posts SET body='have you tried renaming that road back and seeing if anyone notices?? 😭🗺️ the map is fighting for its life', media_id=NULL, created_at=created_at
WHERE id='scene-frieren-gojo' AND author='fandom-gojo' AND parent='scene-frieren';
UPDATE posts SET body='i SAID i was your supervisor and it got back on the train lmao 😭🚃 platform two is handled. you owe me bread 🍞', media_id=NULL, created_at=created_at
WHERE id='scene-nanami-gojo' AND author='fandom-gojo' AND parent='scene-nanami';
UPDATE posts SET body='Did that platform-two curse actually use his name?? how many complaints has Satoru been dodging 😏🧾', media_id=NULL, created_at=created_at
WHERE id='scene-nanami-geto' AND author='fandom-geto' AND parent='scene-nanami';
UPDATE posts SET body='Ours lives in the hearth. Easiest thing is to tell that whispering door that management is made of wood 😅🚪', media_id=NULL, created_at=created_at
WHERE id='scene-nanami-sophie' AND author='fandom-sophie' AND parent='scene-nanami';
UPDATE posts SET body='ok but if i take that side-gate key home you will just have to let me in next time 😏🗝️', media_id=NULL, created_at=created_at
WHERE id='scene-geto-gojo' AND author='fandom-gojo' AND parent='scene-geto';
UPDATE posts SET body='Impressed he held onto that side gate key this long. That is called growth 🙂', media_id=NULL, created_at=created_at
WHERE id='scene-geto-nanami' AND author='fandom-nanami' AND parent='scene-geto';
UPDATE posts SET body='A key left in that side gate is practically an invitation. I speak from experience 💙🚪', media_id=NULL, created_at=created_at
WHERE id='scene-geto-howl' AND author='fandom-howl' AND parent='scene-geto';
UPDATE posts SET body='honestly that crow has my vote for best negotiator 💀🐦‍⬛ put it on payroll', media_id=NULL, created_at=created_at
WHERE id='scene-sukuna-gojo' AND author='fandom-gojo' AND parent='scene-sukuna';
UPDATE posts SET body='If they believed that unsigned petition would be heard, they would have signed it. Cowardice 🙂📝', media_id=NULL, created_at=created_at
WHERE id='scene-sukuna-geto' AND author='fandom-geto' AND parent='scene-sukuna';
UPDATE posts SET body='An unsigned petition goes straight back to the sender, if you have one 📝😭', media_id=NULL, created_at=created_at
WHERE id='scene-sukuna-nanami' AND author='fandom-nanami' AND parent='scene-sukuna';
UPDATE posts SET body='It was a nice road on that map. You can say that without making it longer 😅🗺️', media_id=NULL, created_at=created_at
WHERE id='scene-himmel-frieren' AND author='fandom-frieren' AND parent='scene-himmel';
UPDATE posts SET body='Did the merchant feed you after that muddy wagon pull?? That is the first thing i ask 😭🍞', media_id=NULL, created_at=created_at
WHERE id='scene-himmel-sophie' AND author='fandom-sophie' AND parent='scene-himmel';
UPDATE posts SET body='There is a lot to be said for an extremely scenic excuse. Respect ✨🗺️', media_id=NULL, created_at=created_at
WHERE id='scene-himmel-howl' AND author='fandom-howl' AND parent='scene-himmel';
UPDATE posts SET body='are any of you going to help me put those tilted cups back or am i doing cardio alone?? 😭☕', media_id=NULL, created_at=created_at
WHERE id='scene-howl-sophie' AND author='fandom-sophie' AND parent='scene-howl';
UPDATE posts SET body='how many good reasons for a sideways castle?? im collecting some for work 💀💙', media_id=NULL, created_at=created_at
WHERE id='scene-howl-gojo' AND author='fandom-gojo' AND parent='scene-howl';
UPDATE posts SET body='Our wagon did that sideways thing once! Happy to help if you find a way to stand under it 😅🏰', media_id=NULL, created_at=created_at
WHERE id='scene-howl-himmel' AND author='fandom-himmel' AND parent='scene-howl';
UPDATE posts SET body='you do have to admit the colour of that wet feather goes with the bowl 🥣✨', media_id=NULL, created_at=created_at
WHERE id='scene-sophie-howl' AND author='fandom-howl' AND parent='scene-sophie';
UPDATE posts SET body='If that feather stays wet after you take it out of the sugar, i would quite like to see it. For science 🪶🔬', media_id=NULL, created_at=created_at
WHERE id='scene-sophie-frieren' AND author='fandom-frieren' AND parent='scene-sophie';
UPDATE posts SET body='I would start by replacing that whole sugar bowl. Then billing Howl 🧾😤', media_id=NULL, created_at=created_at
WHERE id='scene-sophie-nanami' AND author='fandom-nanami' AND parent='scene-sophie';
UPDATE posts SET body='whose cups exactly are we talking about with that saucer incident?? 👀☕', media_id=NULL, created_at=created_at
WHERE id='scene-howl-sophie-howl' AND author='fandom-howl' AND parent='scene-howl-sophie';
UPDATE posts SET body='yours is the one i have not put back from the tilt 🧹😅', media_id=NULL, created_at=created_at
WHERE id='scene-howl-sophie-howl-sophie' AND author='fandom-sophie' AND parent='scene-howl-sophie-howl';

-- Ambient: slang + emoji, gojo ambient-0 keeps crepe for the feed test.
UPDATE posts SET body='not the crepe on the expense report 😭🧾', created_at=created_at
WHERE id='scene-gojo-ambient-0' AND parent='scene-gojo' AND source='ambient';
UPDATE posts SET body='someone get the receipt before he edits it again 💀🧾', created_at=created_at
WHERE id='scene-gojo-ambient-1' AND parent='scene-gojo' AND source='ambient';
UPDATE posts SET body='station lore is getting out of hand 😭🚃', created_at=created_at
WHERE id='scene-nanami-ambient-0' AND parent='scene-nanami' AND source='ambient';
UPDATE posts SET body='5:59 is diabolical 💀⏰', created_at=created_at
WHERE id='scene-nanami-ambient-1' AND parent='scene-nanami' AND source='ambient';
UPDATE posts SET body='gps could NEVER find that bridge 🗺️😭', created_at=created_at
WHERE id='scene-frieren-ambient-0' AND parent='scene-frieren' AND source='ambient';
UPDATE posts SET body='the map is fighting for its life 😭', created_at=created_at
WHERE id='scene-frieren-ambient-1' AND parent='scene-frieren' AND source='ambient';
UPDATE posts SET body='oh so gravity is optional now?? 😭🏰', created_at=created_at
WHERE id='scene-howl-ambient-0' AND parent='scene-howl' AND source='ambient';
UPDATE posts SET body='my first question is what happened to the furniture 💀', created_at=created_at
WHERE id='scene-howl-ambient-1' AND parent='scene-howl' AND source='ambient';
UPDATE posts SET body='do we get bread if we cross that bridge or what 🍞😭', created_at=created_at
WHERE id='scene-himmel-ambient-0' AND parent='scene-himmel' AND source='ambient';
UPDATE posts SET body='the loaf ended up being the main character 😭🍞', created_at=created_at
WHERE id='scene-himmel-ambient-1' AND parent='scene-himmel' AND source='ambient';
UPDATE posts SET body='the crow has better negotiating skills than me 😭🐦‍⬛', created_at=created_at
WHERE id='scene-sukuna-ambient-0' AND parent='scene-sukuna' AND source='ambient';
UPDATE posts SET body='somebody put that crow on payroll 💀', created_at=created_at
WHERE id='scene-sukuna-ambient-1' AND parent='scene-sukuna' AND source='ambient';
UPDATE posts SET body='ngl id ask for a bite of that sugar setup 🍬👀', created_at=created_at
WHERE id='scene-sophie-ambient-0' AND parent='scene-sophie' AND source='ambient';
UPDATE posts SET body='ok but how was that feather?? review needed 😭🪶', created_at=created_at
WHERE id='scene-sophie-ambient-1' AND parent='scene-sophie' AND source='ambient';
UPDATE posts SET body='drop that side-gate receipt 😭🧾', created_at=created_at
WHERE id='scene-geto-ambient-0' AND parent='scene-geto' AND source='ambient';
UPDATE posts SET body='locksmiths getting the last laugh here 💀🔑', created_at=created_at
WHERE id='scene-geto-ambient-1' AND parent='scene-geto' AND source='ambient';

-- Tags for discovery (idempotent).
INSERT OR IGNORE INTO post_tags(post_id,tag,created_at) SELECT 'scene-gojo','crepe',created_at FROM posts WHERE id='scene-gojo';
INSERT OR IGNORE INTO post_tags(post_id,tag,created_at) SELECT 'scene-gojo','lasttrain',created_at FROM posts WHERE id='scene-gojo';
INSERT OR IGNORE INTO post_tags(post_id,tag,created_at) SELECT 'scene-nanami','platformtwo',created_at FROM posts WHERE id='scene-nanami';
INSERT OR IGNORE INTO post_tags(post_id,tag,created_at) SELECT 'scene-frieren','dungeon',created_at FROM posts WHERE id='scene-frieren';
INSERT OR IGNORE INTO post_tags(post_id,tag,created_at) SELECT 'scene-howl','castle',created_at FROM posts WHERE id='scene-howl';
INSERT OR IGNORE INTO post_tags(post_id,tag,created_at) SELECT 'scene-sukuna','shrine',created_at FROM posts WHERE id='scene-sukuna';

-- Resync memory summaries to the new bodies so recall quotes the lively text, not the wiped draft.
UPDATE memories SET summary=substr((SELECT body FROM posts WHERE id=memories.source_id),1,180)
WHERE source_kind='post' AND source_id LIKE 'scene-%' AND EXISTS(SELECT 1 FROM posts WHERE id=memories.source_id);
