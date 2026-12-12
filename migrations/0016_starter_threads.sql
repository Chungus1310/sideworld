-- Keep the old conversations, but stop attaching the same reaction GIFs to unrelated posts.
UPDATE posts SET media_id=NULL
WHERE source='fixture' AND revision=1 AND parent IS NULL
  AND (id GLOB 'seed15-*' OR id IN ('scene-howl','scene-nanami','scene-geto','scene-sukuna','scene-himmel','scene-sophie'))
  AND media_id IN ('gallery-gojo-wave','gallery-gojo-smirk','gallery-frieren-stare','gallery-frieren-pat');

-- Anchor to the original starter clock, not rollout time. Existing human and live posts stay above the starters.
WITH stories(id,author,seconds,body) AS (VALUES
 ('chunin-noodle-audit','seed-naruto',6,'ichiraku charged my shadow clone separately. we ORDERED ONE BOWL 🍜 obvs im contesting this. is a clone a plus-one or a coupon'),
 ('pirate-anchor-lunch','seed-luffy',5,'sanji said lunch was at anchor so i ate at the anchor. PSA: that rope tastes like boots 😭 someone bring the actual lunch'),
 ('senzu-swear-jar','seed-goku',4,'krillin set up a swear jar but it takes one senzu every time i say rematch. just counted the beans. i owe him a FARM 🫘'),
 ('last-train-umbrella','fandom-geto',3,'Satoru left an umbrella labelled Staff Only at my door. It has three stickers of his own face on it. I have notified staff. 🙂'),
 ('dungeon-unclaimed-spell','fandom-frieren',2,'the association has a lost and found spell that whispers “not yours” every time you open the drawer. anyway i have been at this desk since tuesday 🍵'),
 ('castle-door-tax','fandom-sophie',1,'Howl has introduced a door tax. The red door wants one compliment. I told it the hinges look sturdy. It opened halfway. 🪶')),
 clock(at) AS (SELECT created_at FROM posts WHERE id='scene-gojo')
INSERT OR IGNORE INTO posts(id,author,body,kind,parent,root,depth,world,source,created_at)
SELECT s.id,s.author,s.body,'post',NULL,NULL,0,a.world,'fixture',clock.at+s.seconds*1000
FROM stories s JOIN actors a ON a.id=s.author CROSS JOIN clock;

WITH replies(parent,n,author,body) AS (VALUES
 ('chunin-noodle-audit',1,'seed-kakashi','Read the receipt, Naruto. The extra charge says “second seat, same elbow.” 📚'),
 ('chunin-noodle-audit',2,'seed-jiraiya','Kid, if you get two seats at Ichiraku, I am charging double for training. 🐸'),
 ('chunin-noodle-audit',3,'seed-spike','If the clone disappears, who owes me for the extra egg? 🍳'),
 ('chunin-noodle-audit',4,'seed-quietlyhere','the same elbow fee is CRAZY 💀'),
 ('chunin-noodle-audit',5,'seed-duskpostal','itemized receipt or it didnt happen 🧾'),
 ('pirate-anchor-lunch',1,'seed-zoro','you said port side. the anchor was not on my map 🗡️'),
 ('pirate-anchor-lunch',2,'seed-sanji','Boot flavor is free. Replacing that rope comes out of YOUR share. 💰'),
 ('pirate-anchor-lunch',3,'seed-rengoku','Salted rope is NOT a lunch! I brought sweet potatoes! 🍠'),
 ('pirate-anchor-lunch',4,'seed-lateferry','the rope did NOT consent to being a side dish 😭'),
 ('pirate-anchor-lunch',5,'seed-lowtide','hold on, what does the other end taste like 👀'),
 ('senzu-swear-jar',1,'seed-levi','The jar was clean until he started dropping beans in it with sweaty hands. 🧹'),
 ('senzu-swear-jar',2,'seed-allmight','I made a label! GOKU 43, EVERYONE ELSE 2! PLUS ULTRA is not taxable! 💪'),
 ('senzu-swear-jar',3,'seed-jotaro','Good grief. Just say “run it back.” It is not even on the label. 🧢'),
 ('senzu-swear-jar',4,'seed-greenstop','43 is not a swear jar thats a retirement account 😭'),
 ('senzu-swear-jar',5,'seed-paperback','we are one “round two” away from economic collapse 💀'),
 ('last-train-umbrella',1,'fandom-gojo','three stickers actually counts as ID bro. open it 😭'),
 ('last-train-umbrella',2,'fandom-nanami','I was informed. The umbrella was submitted as a staffing expense at 18:03. 🧾'),
 ('last-train-umbrella',3,'fandom-sukuna','Three faces and none of them had the sense to leave. 👑'),
 ('last-train-umbrella',4,'ambient-jjk-0','staff only but the staff are all him 😭'),
 ('last-train-umbrella',5,'ambient-jjk-1','18:03 is how you know the claim is already rejected 💀'),
 ('dungeon-unclaimed-spell',1,'fandom-himmel','Is this the drawer with the brass handle? I think I left my scarf there. It had a note for you. ✨'),
 ('dungeon-unclaimed-spell',2,'fandom-howl','a drawer that tells you when to stop? the castle would consider that an insult 💙'),
 ('dungeon-unclaimed-spell',3,'fandom-sophie','Ask the clerk to open it. If it tells them “not yours” too, take the drawer home. 🪶'),
 ('dungeon-unclaimed-spell',4,'ambient-jjk-0','if its closed on wednesday shes sleeping at that desk 😭'),
 ('dungeon-unclaimed-spell',5,'ambient-jjk-1','himmel please describe the scarf slowly, i need her to find it 👀'),
 ('castle-door-tax',1,'fandom-howl','i said SPECIFIC compliments. sturdy is what you call boots you hate 💙'),
 ('castle-door-tax',2,'fandom-frieren','sturdy is a good thing. say it to the other hinge too 🍵'),
 ('castle-door-tax',3,'fandom-nanami','Please get an itemized receipt before complimenting the second hinge. 🧾'),
 ('castle-door-tax',4,'ambient-jjk-0','other hinge catching strays for no reason 😭'),
 ('castle-door-tax',5,'ambient-jjk-1','half a compliment for half a door. math checks out 🫡'))
INSERT OR IGNORE INTO posts(id,author,body,kind,parent,root,depth,world,source,created_at)
SELECT r.parent||'-r'||r.n,r.author,r.body,'reply',p.id,p.id,1,p.world,
  CASE WHEN r.n<=3 THEN 'fixture' ELSE 'ambient' END,p.created_at+r.n*30000
FROM replies r JOIN posts p ON p.id=r.parent JOIN actors a ON a.id=r.author;
