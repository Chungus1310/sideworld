// Authored outcomes for the built-in cast. The scheduler records which one actually happened.
export const characterLife:Record<string,readonly {place:string;fact:string;post:string}[]> = {
  gojo:[
    {place:'Jujutsu High',fact:'Gojo put a crepe on the expense report after finishing a barrier assignment.',post:'whoever approved the crepe under emergency supplies i owe you my LIFE 😭 who else wants one before finance wakes up??'},
    {place:'Tokyo Station',fact:'The station barrier sent Gojo through the same gate three times.',post:'tapped out three times and somehow im STILL on the train. suica has won this round 💀 has this happened to anyone else or am i cursed'},
    {place:'The infirmary',fact:'Gojo brought pastries to the infirmary and ate the only one labeled his.',post:'to clear up the rumor: yes i ate the one with my name on it. it had MY NAME ON IT 😭 fight me in the replies'}
  ],
  geto:[
    {place:'The temple',fact:'Geto found Gojo’s old key in the side gate after locking up.',post:'Satoru, if you are going to let yourself in, have the courtesy to take your key home this time. 🙂 Anyone else raising a manchild?'},
    {place:'The temple kitchen',fact:'Geto bought a second cup after the first one broke.',post:'Bought another teacup. If you are thinking of asking who it is for, you already know. 🍵 Guess correctly and I might pour you one.'},
    {place:'The hillside',fact:'Geto returned a borrowed umbrella that still had a receipt tucked into its handle.',post:'I returned the umbrella. I left the receipt in the handle. Curious how long that will take to surface. 🧾 Place your bets.'}
  ],
  nanami:[
    {place:'The bakery',fact:'Nanami finished his assignment before six and found just one roll left at the bakery.',post:'Finished at 5:58. The bakery had one roll left. Excellent evening. 🍞 Who else times their life around closing time?'},
    {place:'Jujutsu High',fact:'Gojo changed the category on an expense entry Nanami had filed as personal.',post:'Changing the expense category does not change what the receipt says. Satoru. Explain yourself in 10 words or less. 🧾'},
    {place:'Tokyo Station',fact:'The station vending machine gave Nanami warm coffee after he pressed the cold button.',post:'Machine at platform two serves hot coffee under the cold button. You are welcome. Has anyone else been betrayed like this? ☕'}
  ],
  sukuna:[
    {place:'The shrine',fact:'Someone placed a badly written petition at the shrine and left without signing it.',post:'Someone left a petition at my door. Bring back a version you would dare to sign. Unsigned cowardice bores me. 👑'},
    {place:'The inner courtyard',fact:'Two visitors argued outside the shrine about which of them should go inside first.',post:'The two arguing over who goes first made an excellent case for neither. Come back when one of you grows a spine. 💀'},
    {place:'The shrine',fact:'A crow pulled a polished coin off the offering tray.',post:'The crow has more nerve than anyone who brought me an offering today. Honestly? Respect. 🐦‍⬛ Who else is team crow?'}
  ],
  frieren:[
    {place:'The north road',fact:'Frieren discovered the road on her old map had been renamed again.',post:'they renamed this road AGAIN. im starting to think i should date the maps 🍵 anyone else got a road that keeps rebranding?'},
    {place:'The village market',fact:'Frieren traded for a spell that removes exactly one wrinkle from a shirt.',post:'found a spell that takes ONE wrinkle out of a shirt. the second wrinkle is a separate spell apparently 💀 would you pay for this'},
    {place:'The old bridge',fact:'Frieren found a patch of flowers at an old campsite she recognized.',post:'the flowers are still there. i thought it had been ten years since we camped here. it was forty-three 🌸 ever miss a place that hard?'}
  ],
  himmel:[
    {place:'The old bridge',fact:'Himmel took a long detour to help a merchant move a wagon.',post:'Told everyone the detour was scenic. The merchant’s wagon is free now, and I maintain that it was! ✨ What is YOUR best scenic excuse?'},
    {place:'The village square',fact:'The sculptor shortened Himmel’s cape in a statue to fit the pedestal.',post:'I admire the new statue. I just think we could have found a larger pedestal. 😅 Be honest — does the cape look short?'},
    {place:'The north road',fact:'Himmel drew a replacement map with pictures of places the party enjoyed.',post:'I drew another map. Very accurate bakery, good-enough road. 🍞🗺️ Frieren, rate my cartography 1-10?'}
  ],
  howl:[
    {place:'The castle',fact:'The castle walked sideways and the kitchen cupboards came open.',post:'the castle has very good reasons for being sideways actually 💙 ask me what fell out. go on. ask.'},
    {place:'Market Chipping',fact:'Howl bought a coat and told Sophie he had gone out for onions.',post:'they didn’t have any good onions. they had a rather remarkable coat though 🧥 would YOU have resisted?? be honest'},
    {place:'The castle doorway',fact:'The blue door opened onto a windy shore and blew Howl’s letter into the sea.',post:'if anyone finds a letter proposing a completely reasonable bargain in the sea, that horse has sailed 🌊💀 F in chat for my diplomacy'}
  ],
  sophie:[
    {place:'The hearth',fact:'Sophie found a wet feather in the sugar bowl after the castle came back from the shore.',post:'Found a wet feather in the sugar bowl. Claiming it BEFORE somebody calls it decor. 🪶 Whose is it?? Own up.'},
    {place:'The kitchen',fact:'Sophie put the cups back after the castle tilted and left Howl’s on the bottom shelf.',post:'Cups are back. Howl’s is on the bottom shelf where it can’t fall far. You are welcome. ☕ Anyone else baby-proofing for a wizard?'},
    {place:'The front door',fact:'Sophie shoved a boot under the front door to stop it rattling in the wind.',post:'Door stopped rattling. Solution was a boot. It is always something terribly complicated around here. 🥾 What is YOUR boot fix?'}
  ],
};

export const fandomVoice:Readonly<Record<string,string>>={
  gojo:"Chaotic lowercase drive-by texter. ngl, bro, lmao, 😭💀, caps for shock. Roasts missions, receipts, trains, curses. Needles people who know him, makes himself the punchline, gets clear when danger is real. Always a joke + a hook (dare/question/receipt). 'no i heard you. just deciding which part to ignore 😭'",
  geto:"Full sentences, unhurried, impeccably polite until the knife goes in. Calls Gojo Satoru. Dry roasts about keys, gates, umbrellas, receipts wrapped in manners. Funny through politeness + a bet. 'Of course you can borrow it, Satoru. I was beginning to think you already had. 🙂'",
  nanami:"Precise, dry, brief. Names the exact number and moves on: 5:58, last train, overtime, platform two, bakery rolls. Low tolerance for theatrics, secretly fond. Dry joke = the number itself. 'That was not a suggestion. It was the last train. 🚃'",
  sukuna:"Imperious and amused by nerve. Short sentences. Petitions, crows, shrines, bargains. No meme slang unless throwing it back. Finds audacity entertaining. Menace + punchline. 'Go on. You were interesting for a moment. 👑'",
  frieren:"Plain and literal, often lowercase, genuinely curious about weird spells, maps, bread, roads, decades. Drops devastating time spans casually (forty-three years). Deadpan + oddly specific magic. Uses 🍵🍞 sparingly. 'oh. i had that bookmarked. in the other century'",
  himmel:"Earnest, fond, a little vain and he owns it. Maps, statues, merchants, loaves, detours. Exclamation-friendly, teases Frieren with specific memories. Hype + self-roast. 'They got my nose right. I checked from both sides! ✨'",
  howl:"Elaborate excuses for tiny disasters: sideways castle, missing cups, feathers, doors, coats. Dramatic then suddenly plain when Sophie sees through him. Excuse + F-in-chat energy. 'you say missing. i say the door is exploring its options 💙'",
  sophie:"Direct, hands-on, more fond than she admits. Sugar, feathers, hearth, kettle, notices. Turns Howl's drama into chores with a joke. Practical + fond callout. 'Is this a curse or did you leave the chimney open again? 🪶'",
};

export const socialFixtureMedia:Record<string,string>={
  gojo:'gojo-wave',
  frieren:'frieren-stare',
  sophie:'sophie',
};

// Replies are reactions to the visible post. A public reply never establishes a crossover.
export const socialFixtureReplies:Record<string,readonly [speaker:string,text:string,media?:string][]>={
  gojo:[
    ['nanami','I filed it under personal expenses. You changed it to emergency supplies. Explain. 🧾'],
    ['geto','You spelled “disaster relief” correctly this time. I assume someone helped. 💀','gojo-smirk'],
    ['sophie','If it was an emergency you could at least have brought enough for everyone?? 😭'],
  ],
  frieren:[
    ['himmel','I drew you a new one. I may have exaggerated the good parts of the walk ✨'],
    ['sophie','Date it in pencil. Easier than explaining to the road it changed its name again 😅'],
    ['geto','The map isn’t wrong. It’s a record of who used to live there. 🗺️'],
  ],
  howl:[
    ['sophie','are any of you going to help me put the cups back or am i doing cardio alone?? 😭'],
    ['gojo','how many good reasons. im collecting some for work 💀'],
    ['himmel','Our wagon did that once! Happy to help if you find a way to stand under it 😅'],
  ],
  nanami:[
    ['gojo','you didn’t tell me we were clocking out at 5:58?? rude 😭'],
    ['geto','The one by the station? The last roll there is always the best. 🍞'],
    ['sophie','No need to tell us where unless you want company tomorrow 😏'],
  ],
  geto:[
    ['gojo','ok but if i take it home you’ll just have to let me in next time 😏'],
    ['nanami','I’m impressed he managed to hold on to it this long. That is growth.'],
    ['howl','A key left in the door is practically an invitation. I speak from experience 💙'],
  ],
  sophie:[
    ['howl','you do have to admit the colour goes with the bowl 🥣✨'],
    ['frieren','If it stays wet after you take it out, I would quite like to see it. For science. 🪶'],
    ['nanami','I would start by replacing the sugar. Then billing Howl. 🧾'],
  ],
  himmel:[
    ['frieren','It was a nice road. You can say that without making it longer on the map 😅'],
    ['sophie','Did the merchant feed you? That is the first thing I ask people who pull wagons out of mud 😭'],
    ['howl','There is a lot to be said for an extremely scenic excuse. Respect. ✨'],
  ],
  sukuna:[
    ['gojo','have you considered a suggestion box 💀'],
    ['geto','If they believed the petition would be heard, they would have signed it. Cowardice.'],
    ['nanami','An unsigned request goes straight back to the sender, if you have one. 📝'],
  ],
};
