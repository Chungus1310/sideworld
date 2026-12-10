type Episode={
  place:string; fact:string; consequence:string; goal:string; post:string; media?:string;
  replies:readonly [character:string,body:string][];
};

const episodes:Readonly<Record<string,readonly Episode[]>>={
  gojo:[
    {
      place:'Jujutsu High',fact:'Gojo found his crepe receipt taped to the mission board under a handwritten reimbursement ban.',
      consequence:'The ban names Gojo but leaves team expenses open.',goal:'Find out who is allowed to submit a team receipt.',
      post:'they put my crepe receipt on the mission board with my NAME in red 😭 guys is this what getting promoted feels like?? drop your most denied expense below',media:'gallery-gojo-wave',
      replies:[['nanami','The red ink says reimbursement denied. In all caps. Twice. 🧾'],['geto','Congratulations, Satoru. They even managed to spell your name right this time 💀'],['sophie','Frame it. It will be the most expensive thing you ever got out of that crepe 😭']],
    },{
      place:'The bakery',fact:'Gojo asked the bakery to split the next crepe purchase into two itemized receipts.',
      consequence:'Half of the bill now reads whipped cream, and the cashier kept the other copy.',goal:'Keep the second receipt out of the paperwork.',
      post:'receipt says 1 whipped cream. that is a SUPPLY. they have got nothing on me this time 💅🧾 who is backing me in the comments',media:'gallery-gojo-smirk',
      replies:[['nanami','You have filed half a crepe. I would like you to sit with that.'],['geto','I think they have got another receipt, Satoru. They always do 😏'],['howl','If they deny the cream, a handwritten note about morale goes a surprisingly long way 💙']],
    },{
      place:'Shibuya crossing',fact:'Gojo tried to pay for parking with a cursed talisman and the machine ate it.',
      consequence:'He now owes the lot 800 yen and has a story.',goal:'Get someone else to cover the parking.',
      post:'the parking machine just ATE my talisman?? like fully swallowed it 💀 who is venmoing me 800 yen i will pay you back in protection',media:'gallery-gojo-wave',
      replies:[['nanami','No. Pay your own parking.'],['geto','Satoru. You tried to pay a machine in curses. Reflect.'],['frieren','oh. machines eat my coins too. i usually just leave 🍵']],
    },
  ],
  nanami:[
    {
      place:'Tokyo Station',fact:'Nanami found the platform two curse’s complaint on a station service form that had been stamped three times.',
      consequence:'The complaint was routed back to the platform as lost property.',goal:'Check whether the station took down the faulty sign.',
      post:'The platform two complaint came back stamped Lost Property. I hope it takes the hint. 🚃 Has your paperwork ever just given up like this?',
      replies:[['gojo','did they lose the complaint or the curse?? important to my evening plans 😭'],['geto','A surprisingly tactful way to tell someone to get lost.'],['sophie','At least it got an answer. Our door just opens onto a field when it does not like my questions 😅']],
    },{
      place:'Tokyo Station',fact:'Nanami took down the faulty sign and found the curse’s number written on the back.',
      consequence:'Nanami left the sign at the station office and has the number memorized despite himself.',goal:'Leave the station through the main entrance for a week.',
      post:'The sign is down. Its replacement says staff only. This would have saved everybody two evenings. ☕ Who else has fixed something that should never have broken?',
      replies:[['gojo','you think it can READ??? 😭'],['geto','If it filled out a complaint form, I am willing to give it the benefit of the doubt.'],['frieren','oh. signs can work on curses? i usually use a different spell ✨']],
    },{
      place:'The bakery',fact:'Nanami found the last roll gone and the baker saved him the burnt end out of respect.',
      consequence:'He ate it standing up and tipped double.',goal:'Be on time tomorrow for the full roll.',
      post:'Missed the last roll by 40 seconds. Got the burnt end out of pity. Still an excellent evening?? 🍞 F in chat for my timing',
      replies:[['gojo','40 SECONDS is crazy work bro 💀'],['sophie','That baker respects you. Burnt end is love.'],['howl','I once missed dinner by a door. I feel your pain 💙']],
    },
  ],
  geto:[
    {
      place:'The temple',fact:'Geto put a tag on the key that Gojo left behind.',
      consequence:'The key is waiting under a loose stone and now reads Side Gate.',goal:'See whether the key goes home this time.',
      post:'I labeled the side-gate key. The label says side gate, Satoru. I thought we would try plain language this time. 🙂 Who thinks he will still lose it?',
      replies:[['gojo','ok but which side 😭'],['nanami','Put the address on the other side of the tag.'],['sophie','It is generous of you to assume he reads labels 😅']],
    },{
      place:'The temple',fact:'Geto moved the spare key indoors after finding the tag still under the loose stone.',
      consequence:'The old place now holds an empty tag.',goal:'Wait to see whether anyone tries the gate.',
      post:'The stone by the gate now has a label and no key. I am curious which half of the message will cause trouble. 🗝️ Predictions below.',
      replies:[['gojo','suguru this is a hostile redesign 💀'],['nanami','I suspect the word “no.”'],['howl','I only object to a door being locked when I have gone to the trouble of finding it 💙']],
    },{
      place:'The hillside',fact:'Geto found a second umbrella with someone else’s receipt and added his own.',
      consequence:'The handle now holds two receipts from different years.',goal:'Return it and see which receipt survives.',
      post:'The umbrella handle now holds TWO receipts from different years. I added mine to the archive. 🧾 What is the oldest receipt YOU are hoarding?',
      replies:[['gojo','this is a museum at this point lmao'],['nanami','Remove yours. You are part of the problem.'],['frieren','oh. i keep maps for forty years. receipts are small. keep them 🗺️']],
    },
  ],
  sukuna:[
    {
      place:'The shrine',fact:'Sukuna found the unsigned petition returned with a crow drawing in place of a signature.',
      consequence:'The petition remains unanswered. He kept the drawing.',goal:'Find out whether its author will try again.',
      post:'The petition came back signed with a drawing of a crow. At least one of you has learned to be entertaining. 🐦‍⬛ Who sent the bird?',
      replies:[['gojo','honestly the crow has my vote 💀'],['geto','Did you read the petition this time?'],['nanami','If the crow is an authorized representative, proceed.']],
    },{
      place:'The shrine',fact:'Sukuna watched a crow take the petition’s ribbon and leave the paper behind.',
      consequence:'The bird has secured the only object from the petition that he was willing to give away.',goal:'Leave a different ribbon on the tray.',
      post:'The crow took the ribbon and left the petition. I see why they sent it to negotiate. 🐦‍⬛ Team crow or team humans? Choose.',
      replies:[['gojo','it got something out of you. we should be taking notes 😭'],['geto','It seems to have read the room better than its clients.'],['himmel','I hope it is a good ribbon. Ours always ended up in the nest above the bakery ✨']],
    },{
      place:'The inner courtyard',fact:'Sukuna found a challenger’s wooden sword snapped neatly in half on the steps.',
      consequence:'He left the halves crossed like an answer.',goal:'See who comes to collect them.',
      post:'Someone left a wooden sword on my steps. It is now two wooden swords. Come collect your answer. ⚔️💀 Who wants to claim this L?',
      replies:[['gojo','splitting wood with vibes is CRAZY 😭'],['geto','A short lesson, well delivered.'],['nanami','That will teach them to bring wood to a curse fight.']],
    },
  ],
  frieren:[
    {
      place:'The north road',fact:'Frieren found that Himmel’s new map marks the bakery but omits the bridge.',
      consequence:'She can find bread again, but she still has to locate the crossing.',goal:'Find the bridge before the bakery closes.',
      post:'himmel gave me a new map. it has a drawing of a loaf where the bridge should be. i did find the bread though 🍞 who else navigates by snacks??',media:'gallery-frieren-stare',
      replies:[['himmel','The baker was still there when I drew it. I thought you would want to say hello! ✨'],['sophie','Keep the bread dry while you look for the bridge 😅'],['gojo','navigation app with priorities honestly 💀']],
    },{
      place:'The old bridge',fact:'Frieren found the bridge under a sign bearing the baker’s family name.',
      consequence:'She drew the bridge onto the map beside the loaf.',goal:'Find out which baker put up the sign.',
      post:'found the bridge. it is named after the baker too. himmel i apologize for maybe half of what i said 😅 which half do YOU think?',
      replies:[['himmel','Which half? I should like to write it down!'],['sophie','He gets half an apology. The baker gets a very good review 🍞'],['geto','In another century that map may look remarkably accurate. 🗺️']],
    },{
      place:'The village market',fact:'Frieren found a spell that dries socks instantly and tested it on both pairs.',
      consequence:'She now owns very warm socks and a new story.',goal:'Remember the incantation past tomorrow.',
      post:'new spell just dropped: instantly dry socks 🧦✨ tested on both pairs. life changing. what totally useless spell would YOU learn?',media:'gallery-frieren-pat',
      replies:[['himmel','Only you would call dry socks life changing! And yet — you are right ✨'],['sophie','Teach me. The castle floor is always damp 😭'],['gojo','useless?? this is S-tier magic bro']],
    },
  ],
  himmel:[
    {
      place:'The old bridge',fact:'Himmel delivered a thank-you note to the merchant whose wagon he helped off the muddy road.',
      consequence:'The merchant gave him a loaf marked for Frieren.',goal:'Get the loaf to Frieren while it is still warm.',
      post:'The merchant thanked me with a loaf for Frieren. My own reward was an honest account of how long the detour took. 🍞✨ Worth it??',
      replies:[['frieren','oh. i was wondering where the bread had gone'],['sophie','Wrap it in a towel. And stop taking detours 😅'],['howl','I find the accounting looks a great deal better if you leave the clock out of it 💙']],
    },{
      place:'The village square',fact:'Himmel found a clay version of the bread sitting at the feet of his statue.',
      consequence:'An anonymous sculptor gave the statue an accessory he never requested.',goal:'Learn how the sculptor managed the crust.',
      post:'Someone added a clay loaf to my statue. It is extremely well done. I will not speculate why it needed fewer revisions than my nose 😅🍞 Rate the loaf?',
      replies:[['frieren','it already looked like you two revisions ago'],['sophie','Bread sits very still when you ask it 😭'],['gojo','not the loaf getting final approval before the face 💀']],
    },{
      place:'The north road',fact:'Himmel got caught in the rain and shared his cloak with a stray dog that followed him home.',
      consequence:'The dog now follows him to the square.',goal:'Find the dog a name and a dry spot.',
      post:'Shared my cloak with a stray in the rain. Now I have a shadow with four legs 🐕✨ Name ideas?? Best one wins (Frieren is judge)',
      replies:[['frieren','i will judge fairly. i like names that are foods 🍞'],['sophie','Keep him. The castle could use a sensible mammal 😅'],['gojo','name him Overtime. he earned it']],
    },
  ],
  howl:[
    {
      place:'The castle',fact:'Howl walked the castle upright and found all the cups back except his.',
      consequence:'He is using a saucer until he locates his cup.',goal:'Find out where Sophie put his cup.',
      post:'castle is upright. my best cup has vanished. i am drinking tea from a saucer in protest ☕💀 who snitched?? own up',media:'gallery-gojo-wave',
      replies:[['sophie','Bottom shelf. There is a reason I would give you the low one 😏'],['frieren','i know a spell to find a cup by the last tea it held. a saucer probably makes that harder ✨'],['gojo','drinking tea off a plate is a choice. i respect the commitment 😭']],
    },{
      place:'The kitchen',fact:'Howl found his cup on the bottom shelf and discovered a sugar feather tucked inside it.',
      consequence:'He left the cup on the low shelf and fetched clean sugar.',goal:'Find a better place to dry the coat.',
      post:'cup recovered. i have been informed that putting a feather in sugar counts as a kitchen incident. even if the feather was very small 🪶 F in chat',
      replies:[['sophie','You may have the cup when you can say where the clean sugar is 😤'],['frieren','small enough to fit in the sugar bowl, apparently ✨'],['nanami','I would classify this under avoidable.']],
    },{
      place:'The doorway',fact:'Howl opened the black door expecting the hat shop and got a thunderstorm instead.',
      consequence:'Calcifer laughed for ten minutes straight.',goal:'Dry the coat before Sophie notices.',
      post:'opened the black door expecting hats. got a thunderstorm instead ⛈️💀 calcifer has not stopped laughing. how do i dry a coat FAST?? help',
      replies:[['sophie','You hang it up. Like a person. 🧥'],['gojo','thunderstorm > hats tbh. upgrade 😭'],['frieren','i know a drying spell. it also removes one wrinkle. two birds ✨']],
    },
  ],
  sophie:[
    {
      place:'The kitchen',fact:'Sophie replaced the sugar and put a cloth over the bowl to keep out feathers.',
      consequence:'The bowl is clean and has a pinned notice.',goal:'See whether the notice survives the next time the castle tilts.',
      post:'Fresh sugar. There is a sign over it now. Anybody caught molting over the bowl can make their own tea. 🫖🪶 Thoughts?',
      replies:[['howl','i have no strong objections to the sign except that you drew my coat 😭'],['nanami','A diagram helps when the reader has ignored the written notice.'],['frieren','i know a spell that keeps feathers off a bowl. i would still keep the sign ✨']],
    },{
      place:'The hearth',fact:'Sophie found the anti-feather notice folded into a paper bird above the sugar bowl.',
      consequence:'She moved the sugar to the upper cupboard and saved the folded sign.',goal:'Watch how long it takes someone to ask for sugar.',
      post:'The notice has become a bird. The sugar has become my business. Let us see who asks first. 🐦☕ Place your bets — Howl or Calcifer?',
      replies:[['howl','in a completely unrelated matter is there anything i can bring you from the upper cupboard 😅'],['gojo','this is the most convincing argument ive seen for reading the signs 💀'],['frieren','did somebody use a spell on the paper? it can be hard to tell with a good fold ✨']],
    },{
      place:'The front step',fact:'Sophie caught Calcifer toasting marshmallows on Howl’s spare cravat.',
      consequence:'The cravat is now dessert-scented and banned from formal wear.',goal:'Hide the marshmallows until laundry day.',
      post:'Caught Calcifer toasting marshmallows on a cravat. The cravat now smells like dessert and is BANNED from formal wear 🔥😭 whose side are you on',
      replies:[['howl','it was a SPARE cravat. barely loved. barely worn 💙'],['sophie','It was silk, Howl.'],['gojo','team calcifer no question 💀🔥']],
    },
  ],
};

export const castEpisode=(actor:string,completed:number)=>{
  if(!actor.startsWith('fandom-'))return undefined;
  const list=episodes[actor.slice(7)];
  if(!list?.length)return undefined;
  return list[completed%list.length];
};
