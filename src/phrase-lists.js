/*
 * Write_On phrase lists (writing help, items 4a and 4c, issue #22)
 * Wordy phrases, clichés, hedges, weasel attributions, redundancies, zombie nouns, GOV.UK's words
 * to avoid and plainlanguage.gov's phrases, each list with a stable id and each entry with its
 * source, and a matcher over plain paragraphs that another lens may reuse with lists of its own
 * (issue #42). Every finding is asked as a question at the words ("“in the event of”: would “if”
 * do?"); nothing is changed for the author.
 *
 * Licence notes. The lists below are taken, in part and chosen by hand (entries that are usually
 * fine, such as "however" or "keep an eye on", were left out), from these sources, each under its
 * own licence, whose notice is kept in SOURCES and shown in the Lab:
 * - too-wordy 0.3.6 and no-cliches 0.3.6 (npm), the wordy and cliché lists of write-good 1.0.8,
 *   MIT, Copyright (c) 2014 and (c) 2021 Matt Blair;
 * - retext-simplify 8.0.0 (npm, lib/patterns.js), whose list comes from plainlanguage.gov, MIT,
 *   Copyright (c) 2016 Titus Wormer;
 * - proselint 0.16.0 (PyPI sdist), its Garner clichés and redundancies, Wallace's and Nordquist's
 *   redundancies, redundant acronyms and hedges, BSD 3-Clause, Copyright © 2014–2015 Jordan
 *   Suchow, Michael Pacer and Lara A. Ross. Its lists from GNU diction (GPL) and After the
 *   Deadline (LGPL) are not taken;
 * - GOV.UK's A to Z style guide, its "Words to avoid" (read 13 December 2026, and again for issue
 *   #42's buzzwords on 14 December 2026, when www.gov.uk/guidance/style-guide led to it), Crown copyright,
 *   Open Government Licence v3.0, as the page says ("All content is available under the Open
 *   Government Licence v3.0, except where otherwise stated"), credited with the licence's
 *   attribution line. Words whose ordinary sense is usually fine, many of them the guide's own
 *   exceptions ("agenda, unless it's for a meeting", "key, unless it unlocks something"), are
 *   left out: a phrase list can't tell the senses apart. BUZZWORDS keeps more of them, the
 *   buzzwords (deliver, drive, leverage, robust), for the clear writing and marketing checks, which
 *   the author turns on for a draft that wants them. Still left out there: agenda, focus, key, land,
 *   progress, advance, counter, combat, foster, promote, commit and strengthening, whose plain senses
 *   (a meeting's agenda, building land, strengthening a beam) are too common in a builder's copy;
 * - plainlanguage.gov's "say / instead of" phrases, now kept in digital.gov's plain language
 *   guide (www.plainlanguage.gov redirects there; read 13 December 2026), a work of the U.S.
 *   Government in the public domain ("Most material on Digital.gov is free of copyright and may be
 *   copied and distributed without permission", digital.gov/policies). Its full word table is
 *   only in the archived site's repository; retext-simplify above carries a version of it;
 * - lists written for Write_On (hedges, weasel attributions, zombie nouns, some redundancies).
 * weasel-words 0.1.1 (write-good's) ships no licence file, so nothing is taken from it.
 */
(function (root) {
  'use strict';

  var Phrase = root.WriteOnPhrasePattern || (typeof require === 'function' ? require('./phrase-pattern.js') : null);

  var MIT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and ' +
    'associated documentation files (the "Software"), to deal in the Software without restriction, including ' +
    'without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell ' +
    'copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the ' +
    'following conditions:\n\nThe above copyright notice and this permission notice shall be included in all ' +
    'copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ' +
    'ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A ' +
    'PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY ' +
    'CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF ' +
    'OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

  var BSD3 = 'All rights reserved.\n\nRedistribution and use in source and binary forms, with or without ' +
    'modification, are permitted provided that the following conditions are met:\n\n1. Redistributions of source ' +
    'code must retain the above copyright notice, this list of conditions and the following disclaimer.\n\n2. ' +
    'Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the ' +
    'following disclaimer in the documentation and/or other materials provided with the distribution.\n\n3. ' +
    'Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote ' +
    'products derived from this software without specific prior written permission.\n\nTHIS SOFTWARE IS PROVIDED ' +
    'BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT ' +
    'LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN ' +
    'NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, ' +
    'EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR ' +
    'SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF ' +
    'LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY ' +
    'WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.';

  /** Where the lists come from: each source's version, licence and notice, as its licence asks. */
  var SOURCES = [
    {
      id: 'too-wordy', name: 'too-wordy (write-good’s wordy phrases)', version: '0.3.6', licence: 'MIT',
      url: 'https://www.npmjs.com/package/too-wordy', notice: 'Copyright (c) 2014 Matt Blair\n\n' + MIT
    },
    {
      id: 'no-cliches', name: 'no-cliches (write-good’s clichés)', version: '0.3.6', licence: 'MIT',
      url: 'https://www.npmjs.com/package/no-cliches', notice: 'Copyright (c) 2021 Matt Blair\n\n' + MIT
    },
    {
      id: 'retext-simplify', name: 'retext-simplify (from plainlanguage.gov)', version: '8.0.0', licence: 'MIT',
      url: 'https://www.npmjs.com/package/retext-simplify', notice: 'Copyright (c) 2016 Titus Wormer <tituswormer@gmail.com>\n\n' + MIT
    },
    {
      id: 'proselint', name: 'proselint', version: '0.16.0', licence: 'BSD-3-Clause',
      url: 'https://pypi.org/project/proselint/0.16.0/',
      notice: 'Copyright © 2014–2015, Jordan Suchow, Michael Pacer, and Lara A. Ross\n' + BSD3
    },
    {
      id: 'govuk', name: 'GOV.UK style guide, “Words to avoid”', version: 'read 14 December 2026', licence: 'OGL-UK-3.0',
      url: 'https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/',
      notice: 'Contains public sector information licensed under the Open Government Licence v3.0.\n' +
        'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/\n\n' +
        '© Crown copyright. Words chosen by hand from the list, with GOV.UK’s plainer words; ' +
        'GOV.UK does not endorse drafti.ng. The licence: licences/open-government-licence-v3.md.'
    },
    {
      id: 'plainlanguage', name: 'plainlanguage.gov (digital.gov’s plain language guide)', version: 'read 13 December 2026',
      licence: 'Public domain', url: 'https://digital.gov/guides/plain-language/writing/style',
      notice: 'A work of the U.S. Government, not subject to copyright in the United States: “Most material on ' +
        'Digital.gov is free of copyright and may be copied and distributed without permission.” ' +
        'Its “say / instead of” phrases, carried forward from plainlanguage.gov.'
    },
    {
      id: 'write-on', name: 'drafti.ng', version: 'this build', licence: 'All rights reserved',
      url: 'https://github.com/amawbsau/write_on',
      notice: 'Hedges, weasel attributions, zombie nouns and some redundancies, written for drafti.ng. No licence is granted for reuse; all rights reserved.'
    }
  ];

  /*
   * The lists. Each entry is "phrase" or "phrase=plainer" (alternatives split by "/"), entries
   * split by "|", grouped by source. Matching ignores case, takes either apostrophe and any run of
   * spaces, and only whole words.
   */
  var DATA = {
    RS: 'a number of=many/some|accede to=agree to/allow|accentuate=stress|accorded=given|acquiesce=agree|' +
        'addressees are requested=please|adjacent to=next to|adversely impact=hurt|' +
        'adversely impact on=hurt/set back|afford an opportunity=allow/let|aforementioned|' +
        'along the lines of=as in/like|already existing=existing|ameliorate=help/improve|as a means of=to|' +
        'as of yet=yet|as prescribed by=in|as yet=yet|ascertain=find out/learn|' +
        'at the present time=at present|at this time=now|attributable to=because|be advised|' +
        'because of the fact that=because|bestow=award/give|by means of=by/with|by virtue of=by/under|' +
        'cease=stop|close proximity=near|commence=begin/start|comply with=follow|' +
        'deem=believe/consider/think|disseminate=give/issue/pass/send|' +
        'due to the fact that=because/due to/since|during the period=during|each and every=each|' +
        'effect modifications=make changes|elucidate=explain|endeavor=try|enumerate=count|' +
        'expedite=hasten/hurry/speed up|expeditious=fast/quick|expend=spend|facilitate=ease/help|' +
        'factual evidence=evidence/facts|finalise=complete/finish|finalize=complete/finish|' +
        'first and foremost=first|for a period of=for|for the purpose of=to|has a requirement for=needs|' +
        'herein=here|heretofore=until now|herewith=here/below|honest truth=truth|if and when=if/when|' +
        'in a timely manner=on time/promptly|in accordance with=by/under/following/per|' +
        'in all likelihood=probably|in an effort to=to|in excess of=more than|in lieu of=instead|' +
        'in light of the fact that=because|in order that=for/so|in order to=to|in order for=for|' +
        'in regard to=about/concerning/on|in relation to=about/with/to|in the amount of=for|' +
        'in the event of=if|in the near future=soon/shortly|in the process of|in view of=since|' +
        'in view of the above=so|inasmuch as=since|inception=start|incumbent upon=must|initiate=start|' +
        'inter alia|interpose no objection=don’t object|is applicable to=applies to|is authorised to=may|' +
        'is authorized to=may|is in consonance with=agrees with/follows|it is essential=must/need to|' +
        'it is requested=please|methodology=method|necessitate=cause/need|not unless=only if|' +
        'not unlike=alike/similar|not later than=by/before|notwithstanding=despite/in spite of/still|' +
        'null and void=null/void|obligate=bind/compel|one particular=one|optimum=best/greatest/most|' +
        'owing to the fact that=because/since|particulars=details|pertaining to=about/of/on|' +
        'point in time=moment/now/point/time|practicable=practical|preclude=prevent|prior to=before|' +
        'procure=buy/get|proficiency=skill|promulgate=issue/publish|provided that=if|' +
        'pursuant to=by/following/per/under|readily apparent=clear|refer back=refer|' +
        'remuneration=pay/payment|reside=live|set forth in=in|should you wish=if you want|' +
        'solicit=ask for/request|span across=cross/span|strategise=plan|strategize=plan|' +
        'successfully complete=complete/pass|take action to|terminate=end/stop|the undersigned=I|' +
        'thereof=its/their|therein=there|this day and age=today|time period=period/time|transpire=happen|' +
        'under the provisions of=under|until such time as=until|utilise=use|utilisation=use|' +
        'utilization=use|utilize=use|various different=different/various|whether or not=whether|' +
        'with reference to=about|with respect to=about/on|with the exception of=except for',
    TW: 'all things considered|as a matter of fact|as far as i\'m concerned|as per|' +
        'by virtue of the fact that|do damage to|do harm to|during the course of|' +
        'for all intents and purposes|for the duration of|for the most part|have a tendency to|' +
        'in a manner of speaking|in a very real sense|in my opinion|in the affirmative|in the case of|' +
        'in the course of|in the event that|in the final analysis|in the midst of|in the nature of|' +
        'in the negative|it seems that|make an effort|myriad of|of late|of the fact that|off of|' +
        'outside of|previous to|sooner rather than later|that which|the point i am trying to make|' +
        'what i mean to say is',
    NC: 'a chip off the old block|a clean slate|a dark and stormy night|a far cry|a fine kettle of fish|' +
        'a loose cannon|a penny saved is a penny earned|a tough row to hoe|a word to the wise|' +
        'ace in the hole|acid test|add insult to injury|against all odds|air your dirty laundry|' +
        'all fun and games|all in a day\'s work|all talk, no action|all thumbs|all your eggs in one basket|' +
        'all\'s fair in love and war|all\'s well that ends well|almighty dollar|american as apple pie|' +
        'an axe to grind|another day, another dollar|armed to the teeth|as luck would have it|' +
        'as old as time|as the crow flies|at loose ends|at my wits end|avoid like the plague|' +
        'babe in the woods|back against the wall|back in the saddle|back to square one|' +
        'back to the drawing board|bad to the bone|badge of honor|bald faced liar|ballpark figure|' +
        'banging your head against a brick wall|baptism by fire|barking up the wrong tree|bat out of hell|' +
        'be all and end all|beat a dead horse|beat around the bush|been there, done that|' +
        'beggars can\'t be choosers|behind the eight ball|bend over backwards|benefit of the doubt|' +
        'bent out of shape|best thing since sliced bread|bet your bottom dollar|better half|' +
        'better late than never|better mousetrap|better safe than sorry|between a rock and a hard place|' +
        'beyond the pale|bide your time|big as life|big cheese|big fish in a small pond|big man on campus|' +
        'bigger they are the harder they fall|bird in the hand|bird\'s eye view|birds and the bees|' +
        'birds of a feather flock together|bit the hand that feeds you|bite the bullet|bite the dust|' +
        'bitten off more than he can chew|black as coal|black as pitch|blast from the past|bleeding heart|' +
        'blessing in disguise|blind ambition|blind as a bat|blind leading the blind|' +
        'blood is thicker than water|blood sweat and tears|blow off steam|blow your own horn|' +
        'boils down to|bolt from the blue|bone to pick|bored stiff|bored to tears|bottomless pit|' +
        'boys will be boys|bright and early|brings home the bacon|broad across the beam|broken record|' +
        'brought back to reality|bull by the horns|bull in a china shop|burn the midnight oil|' +
        'burning question|burning the candle at both ends|burst your bubble|bury the hatchet|' +
        'busy as a bee|by hook or by crook|call a spade a spade|called onto the carpet|' +
        'calm before the storm|can of worms|can\'t cut the mustard|can\'t hold a candle to|' +
        'case of mistaken identity|cat got your tongue|cat\'s meow|caught in the crossfire|' +
        'caught red-handed|checkered past|chomping at the bit|cleanliness is next to godliness|' +
        'clear as a bell|clear as mud|close to the vest|cock and bull story|cold shoulder|' +
        'come hell or high water|cool as a cucumber|cool, calm, and collected|cost a king\'s ransom|' +
        'count your blessings|crack of dawn|creature comforts|cross that bridge when you come to it|' +
        'crushing blow|cry like a baby|cry me a river|cry over spilt milk|crystal clear|' +
        'curiosity killed the cat|cut and dried|cut through the red tape|cut to the chase|' +
        'cute as a button|cute as a puppy|cuts to the quick|dark before the dawn|day in, day out|' +
        'dead as a doornail|devil is in the details|dime a dozen|divide and conquer|dog and pony show|' +
        'dog eat dog|dog tired|don\'t burn your bridges|don\'t count your chickens|' +
        'don\'t look a gift horse in the mouth|don\'t rock the boat|don\'t step on anyone\'s toes|' +
        'don\'t take any wooden nickels|down and out|down at the heels|down in the dumps|down the hatch|' +
        'dressed to kill|dressed to the nines|drives me up the wall|dull as dishwater|dyed in the wool|' +
        'eagle eye|ear to the ground|early bird catches the worm|easier said than done|easy as pie|' +
        'eat your heart out|eat your words|eleventh hour|even the playing field|every dog has its day|' +
        'every fiber of my being|everything but the kitchen sink|eye for an eye|face the music|' +
        'facts of life|fair weather friend|fall by the wayside|fan the flames|feast or famine|' +
        'feather your nest|feathered friends|few and far between|fifteen minutes of fame|' +
        'fine kettle of fish|fish out of water|fishing for a compliment|fit as a fiddle|fit the bill|' +
        'fit to be tied|flash in the pan|flat as a pancake|flip your lid|flog a dead horse|fly by night|' +
        'fly the coop|for the birds|for what it\'s worth|force of nature|force to be reckoned with|' +
        'forgive and forget|fox in the henhouse|free and easy|free as a bird|fresh as a daisy|' +
        'full steam ahead|garbage in, garbage out|gentle as a lamb|get a kick out of|get a leg up|' +
        'get down and dirty|get the lead out|get to the bottom of|get your feet wet|gets my goat|' +
        'gilding the lily|go against the grain|go at it tooth and nail|go for broke|go him one better|' +
        'go the extra mile|go with the flow|good as gold|good things come to those who wait|' +
        'good time was had by all|good times were had by all|greased lightning|greek to me|green thumb|' +
        'green-eyed monster|grist for the mill|growing like a weed|hair of the dog|hand to mouth|' +
        'happy as a clam|happy as a lark|hasn\'t a clue|have high hopes|have the last laugh|' +
        'haven\'t got a row to hoe|head honcho|head over heels|hear a pin drop|' +
        'heard it through the grapevine|heart\'s content|heavy as lead|hem and haw|high and dry|' +
        'high and mighty|high as a kite|hit paydirt|hold your head up high|hold your horses|hold your own|' +
        'hold your tongue|honest as the day is long|horns of a dilemma|horse of a different color|' +
        'hot under the collar|i beg to differ|icing on the cake|if the shoe fits|' +
        'if the shoe were on the other foot|in a jam|in a jiffy|in a nutshell|in a pig\'s eye|in hot water|' +
        'in the nick of time|in the thick of it|it ain\'t over till the fat lady sings|it takes all kinds|' +
        'it takes one to know one|it\'s a small world|it\'s only a matter of time|ivory tower|' +
        'jack of all trades|jockey for position|jog your memory|joined at the hip|' +
        'judge a book by its cover|jump down your throat|jump in with both feet|jump on the bandwagon|' +
        'jump the gun|jump to conclusions|just a hop, skip, and a jump|just the ticket|justice is blind|' +
        'keep a stiff upper lip|keep it simple, stupid|keep the home fires burning|' +
        'keep up with the joneses|keep your chin up|keep your fingers crossed|kick the bucket|' +
        'kick up your heels|kick your feet up|kid in a candy store|kill two birds with one stone|' +
        'kiss of death|knock it out of the park|knock on wood|knock your socks off|know him from adam|' +
        'know the ropes|know the score|knuckle down|knuckle under|labor of love|ladder of success|' +
        'land on your feet|lap of luxury|last but not least|last hurrah|last-ditch effort|' +
        'law of the jungle|law of the land|lay down the law|leaps and bounds|let sleeping dogs lie|' +
        'let the cat out of the bag|let the good times roll|let your hair down|let\'s talk turkey|' +
        'lick your wounds|life\'s a grind|light at the end of the tunnel|lighter than a feather|' +
        'lighter than air|like clockwork|like father like son|like taking candy from a baby|' +
        'like the plague|like there\'s no tomorrow|lion\'s share|live and learn|live and let live|' +
        'long and short of it|look before you leap|look down your nose|look what the cat dragged in|' +
        'looking a gift horse in the mouth|looks like death warmed over|loose cannon|lose your head|' +
        'loud as a horn|lounge lizard|low man on the totem pole|luck of the draw|luck of the irish|' +
        'make hay while the sun shines|make money hand over fist|make the best of a bad situation|' +
        'make your blood boil|man of few words|man\'s best friend|mark my words|meaningful dialogue|' +
        'missed the boat on that one|moment in the sun|moment of glory|moment of truth|money to burn|' +
        'more power to you|more than one way to skin a cat|movers and shakers|naked as a jaybird|' +
        'naked truth|neat as a pin|needle in a haystack|neither here nor there|never say never|' +
        'nip and tuck|nip it in the bud|no guts, no glory|no love lost|no pain, no gain|' +
        'no skin off my back|no stone unturned|no time like the present|no use crying over spilled milk|' +
        'nose to the grindstone|not a hope in hell|not a minute\'s peace|not in my backyard|' +
        'not playing with a full deck|not the end of the world|not written in stone|nothing to sneeze at|' +
        'nothing ventured nothing gained|now we\'re cooking|off the top of my head|off the wagon|' +
        'off the wall|old hat|older than dirt|older than methuselah|on a roll|on cloud nine|' +
        'on pins and needles|on the bandwagon|on the nose|on the tip of my tongue|on the wagon|' +
        'on thin ice|once bitten, twice shy|one bad apple doesn\'t spoil the bushel|one born every minute|' +
        'one brick short|one foot in the grave|one in a million|one red cent|only game in town|' +
        'open a can of worms|open and shut case|open the flood gates|opportunity doesn\'t knock twice|' +
        'out of sight, out of mind|out of the frying pan into the fire|out of the woods|out on a limb|' +
        'over a barrel|over the hump|panic button|par for the course|part and parcel|party pooper|' +
        'pass the buck|patience is a virtue|pay through the nose|penny pincher|perfect storm|' +
        'pig in a poke|pile it on|pillar of the community|pin your hopes on|pitter patter of little feet|' +
        'plain as day|plain as the nose on your face|play by the rules|play your cards right|' +
        'playing the field|playing with fire|pleased as punch|plenty of fish in the sea|' +
        'poor as a church mouse|pot calling the kettle black|pretty as a picture|pull a fast one|' +
        'pull your punches|pulling your leg|pure as the driven snow|put it in a nutshell|' +
        'put one over on you|put the cart before the horse|put the pedal to the metal|' +
        'put your best foot forward|put your foot down|quick as a bunny|quick as a lick|quick as a wink|' +
        'quick as lightning|quiet as a dormouse|rags to riches|raining buckets|raining cats and dogs|' +
        'rat race|reap what you sow|red as a beet|reinvent the wheel|rings a bell|ripe old age|' +
        'rise and shine|road to hell is paved with good intentions|rob peter to pay paul|' +
        'roll over in the grave|rub the wrong way|ruled the roost|running in circles|sadder but wiser|' +
        'salt of the earth|scared stiff|scared to death|sealed with a kiss|second to none|see eye to eye|' +
        'seize the day|set the record straight|set the world on fire|set your teeth on edge|' +
        'sharp as a tack|shoot for the moon|shoot the breeze|shot in the dark|shoulder to the wheel|' +
        'sick as a dog|sigh of relief|signed, sealed, and delivered|sink or swim|' +
        'six of one, half a dozen of another|skating on thin ice|slept like a log|slinging mud|' +
        'slippery as an eel|slow as molasses|smart as a whip|smooth as a baby\'s bottom|sneaking suspicion|' +
        'snug as a bug in a rug|sow wild oats|spare the rod, spoil the child|speak of the devil|' +
        'spilled the beans|spinning your wheels|spitting image of|spread like wildfire|spring to life|' +
        'squeaky wheel gets the grease|stands out like a sore thumb|start from scratch|stick in the mud|' +
        'still waters run deep|stitch in time|stop and smell the roses|straight as an arrow|' +
        'straw that broke the camel\'s back|strong as an ox|stubborn as a mule|' +
        'stuff that dreams are made of|stuffed shirt|sweating blood|sweating bullets|take a load off|' +
        'take one for the team|take the bait|take the bull by the horns|take the plunge|' +
        'takes one to know one|takes two to tango|the more the merrier|the real mccoy|' +
        'the red carpet treatment|the same old story|there is no accounting for taste|thick as a brick|' +
        'thick as thieves|thin as a rail|think outside of the box|third time\'s the charm|' +
        'this hurts me worse than it hurts you|three sheets to the wind|through thick and thin|' +
        'throw in the towel|tie one on|tighter than a drum|time and time again|time is of the essence|' +
        'tip of the iceberg|to coin a phrase|to each his own|to make a long story short|' +
        'to the best of my knowledge|toe the line|tongue in cheek|too good to be true|too hot to handle|' +
        'too numerous to mention|touch with a ten foot pole|tough as nails|trials and tribulations|' +
        'tried and true|trip down memory lane|twist of fate|two cents worth|two peas in a pod|ugly as sin|' +
        'under the gun|under the weather|until the cows come home|unvarnished truth|up the creek|' +
        'uphill battle|upper crust|upset the applecart|vain attempt|vain effort|' +
        'waiting for the other shoe to drop|wakeup call|watch your p\'s and q\'s|watch your tongue|' +
        'watching the clock|water under the bridge|weather the storm|week of sundays|went belly up|' +
        'wet behind the ears|what goes around comes around|what you see is what you get|' +
        'when it rains, it pours|when push comes to shove|when the cat\'s away|' +
        'when the going gets tough, the tough get going|white as a sheet|whole ball of wax|whole hog|' +
        'whole nine yards|wild goose chase|will wonders never cease?|wisdom of the ages|wise as an owl|' +
        'wolf at the door|words fail me|work like a dog|worst nightmare|worth its weight in gold|' +
        'wrong side of the bed|yanking your chain|you are what you eat|you can run but you can\'t hide|' +
        'you only live once|you\'re the boss',
    PC: 'a fate worse than death|alas and alack|bald-faced lie|between scylla and charybdis|' +
        'between the devil and the deep blue sea|betwixt and between|blissful ignorance|blow a fuse|' +
        'but that\'s another story|cast aspersions|chase a red herring|comparing apples and oranges|' +
        'conspicuous by its absence|cutting edge|dubious distinction|eyes peeled|far be it from me|' +
        'fast and loose|fills the bill|get with the program|have a short fuse|he\'s got his hands full|' +
        'his own worst enemy|his work cut out for him|hither and yon|hobson\'s choice|' +
        'if you catch my drift|in the last analysis|innocent bystander|' +
        'it\'s not what you know, it\'s who you know|make a mockery of|more in sorrow than in anger|' +
        'more sinned against than sinning|my better half|nip in the bud|olden days|on the same page|' +
        'pulled no punches|quantum jump|quantum leap|redound to one\'s credit|redound to the benefit of|' +
        'sea change|shirked his duties|stretched to the breaking point|than you can shake a stick at|' +
        'the cream of the crop|the cream rises to the top|thinking outside the box|thought leader|' +
        'throw the baby out with the bathwater|various and sundry|viable alternative|wax eloquent|' +
        'wax poetic|we\'ve got a situation here|wool pulled over our eyes|writ large',
    PR: 'adequate enough=adequate|self-admitted=admitted|sworn affidavit=affidavit|' +
        'mutual agreement=agreement|former alumnus=alumnus|directly antithetical=antithetical|' +
        'approximately about=approximately|blend together=blend|but nevertheless=but|' +
        'circumstances surrounding=circumstances of|surrounding circumstances=circumstances|' +
        'collaborate together=collaborate|fellow collaborator=collaborator|' +
        'fellow collaborators=collaborators|collocated together=collocated|fellow colleagues=colleagues|' +
        'combine together=combine|self-complacent=complacent|self-confessed=confessed|' +
        'connect together=connect|consolidate together=consolidate|still continues to=continues to|' +
        'mutually contradictory=contradictory|mutual cooperation=cooperation|couple together=couple|' +
        'serious crisis=crisis|entirely eliminate=eliminate|most especially=especially|actual fact=fact|' +
        'true facts=facts|future forecast=forecast|founding forefathers=founding fathers|' +
        'free and gratis=free|free gratis=free|completely full=full|basic fundamentals=fundamentals|' +
        'free gift=gift|new innovation=innovation|interact with each other=interact|meld together=meld|' +
        'merge together=merge|mingle together=mingle|mix together=mix|' +
        'mutual respect for each other=mutual respect|absolute necessity=necessity|' +
        'blatantly obvious=obvious|pause for a moment=pause|advance planning=planning|future plans=plans|' +
        'pooled together=pooled|potable drinking water=potable water|new recruit=recruit|' +
        'reelected for another term=reelected|regress back=regress|repay them back=repay them|' +
        'repay back=repay|repeat again=repeat|repeat back=repeat|repeat the same=repeat|' +
        'repeated the same=repeated|temporary reprieve=reprieve|brief respite=respite|' +
        'retreat back=retreat|return back=return|closely scrutinize=scrutinize|' +
        'surrounded on all sides=surrounded|throughout the entire=throughout the|timpani drum=timpani|' +
        'pair of twins=twins|unfilled vacancy=vacancy|former veteran=veteran|visible to the eye=visible|' +
        'professional vocation=vocation|while at the same time=while|rectangular in shape=rectangular|' +
        'audible to the ear=audible|absolutely essential=essential|absolutely necessary=necessary|' +
        'atm machine=ATM|gps system=GPS|hiv virus=HIV|isbn number=ISBN|lcd display=LCD|pdf format=PDF|' +
        'pin number=PIN|please rsvp=RSVP',
    PH: 'i would argue that|so to speak|to a certain degree',
    WH: 'it could be argued that|it would seem that|it appears that|it may be that|it is possible that|' +
        'there is a chance that|to some extent|to a certain extent|to some degree|in some ways|in a sense|' +
        'arguably|presumably|seemingly|i think that|i believe that|i feel that|i suspect that|' +
        'i would suggest that|one might say|if you will|as it were|up to a point|it is likely that|' +
        'it is probable that|could potentially|may possibly|might possibly|it is fair to say that|' +
        'in certain respects',
    WW: 'experts agree|experts say|experts believe|many experts say|some say|some people say|' +
        'many people say|many people believe|many believe|most people agree|it is said that|' +
        'it is believed that|it is widely believed|it is widely known|it is generally agreed|' +
        'it is often said|it is thought that|it has been suggested|it has been said|studies show|' +
        'studies have shown|research shows|research has shown|research suggests|scientists say|' +
        'critics say|critics claim|observers say|sources say|according to some|some would argue|' +
        'some argue|everyone knows|there is evidence that|they say that|commentators say|' +
        'it is commonly thought',
    WR: 'past history=history|end result=result|personal opinion=opinion|completely eliminate=eliminate|' +
        'unexpected surprise=surprise|added bonus=bonus|advance warning=warning|plan ahead=plan|' +
        'revert back=revert|join together=join|final outcome=outcome|still remains=remains|true fact=fact|' +
        'exact same=same|period of time=period/time|basic necessities=necessities|brief moment=moment|' +
        'sum total=total|over exaggerate=exaggerate|joint collaboration=collaboration|' +
        'totally unique=unique|very unique=unique|completely unanimous=unanimous|first began=began|' +
        'first started=started|gather together=gather|circle around=circle|empty space=space|' +
        'ask the question=ask|refer back=refer|close proximity=near|various different=various|' +
        'each and every=each',
    WZ: 'make a decision=decide|makes a decision=decides|made a decision=decided|' +
        'making a decision=deciding|come to a decision=decide|came to a decision=decided|' +
        'reach a decision=decide|reached a decision=decided|come to a conclusion=conclude|' +
        'came to a conclusion=concluded|reach a conclusion=conclude|reached a conclusion=concluded|' +
        'give consideration to=consider|gave consideration to=considered|' +
        'given consideration to=considered|take into consideration=consider|' +
        'took into consideration=considered|conduct an investigation=investigate|' +
        'conducted an investigation=investigated|carry out an investigation=investigate|' +
        'carried out an investigation=investigated|make an assessment of=assess|' +
        'made an assessment of=assessed|carry out an assessment of=assess|' +
        'perform an analysis of=analyse/analyze|performed an analysis of=analysed/analyzed|' +
        'conduct an analysis of=analyse/analyze|make an improvement to=improve|' +
        'made an improvement to=improved|make improvements to=improve|made improvements to=improved|' +
        'provide assistance to=help|provided assistance to=helped|give assistance to=help|' +
        'make a recommendation=recommend|made a recommendation=recommended|make a suggestion=suggest|' +
        'made a suggestion=suggested|reach an agreement=agree|reached an agreement=agreed|' +
        'come to an agreement=agree|came to an agreement=agreed|have a discussion=discuss/talk|' +
        'had a discussion=discussed/talked|hold a discussion=discuss|held a discussion=discussed|' +
        'make a payment=pay|made a payment=paid|make reference to=mention/refer to|' +
        'made reference to=mentioned/referred to|give a description of=describe|' +
        'gave a description of=described|provide a description of=describe|give an explanation of=explain|' +
        'gave an explanation of=explained|provide an explanation of=explain|make an attempt to=try to|' +
        'made an attempt to=tried to|make an application for=apply for|' +
        'made an application for=applied for|make an adjustment to=adjust|made an adjustment to=adjusted|' +
        'make a contribution to=contribute to|made a contribution to=contributed to|' +
        'is in agreement with=agrees with|are in agreement with=agree with|is dependent on=depends on|' +
        'are dependent on=depend on|is dependent upon=depends on|is indicative of=shows/suggests|' +
        'are indicative of=show/suggest|is supportive of=supports|are supportive of=support|' +
        'have a preference for=prefer|has a preference for=prefers|place emphasis on=stress|' +
        'placed emphasis on=stressed|put emphasis on=stress|make use of=use|made use of=used|' +
        'making use of=using|give rise to=cause|gave rise to=caused',
    GV: 'collaborate=work with|collaborates=works with|collaborated=worked with|collaborating=working with|' +
        'disincentivise=discourage/deter|disincentivize=discourage/deter|' +
        'disincentivises=discourages/deters|disincentivizes=discourages/deters|empower=allow/give permission|' +
        'empowers=allows/gives permission|empowered=allowed/gave permission|empowering=allowing|' +
        'facilitate|facilitates|facilitated|facilitating|' +
        'incentivise=encourage/motivate|incentivize=encourage/motivate|incentivises=encourages/motivates|' +
        'incentivizes=encourages/motivates|incentivised=encouraged/motivated|incentivized=encouraged/motivated|' +
        'initiate=start/begin|initiates=starts/begins|initiated=started/began|initiating=starting/beginning|' +
        'liaise=work with/work alongside|liaises=works with/works alongside|liaised=worked with/worked alongside|' +
        'liaising=working with/working alongside|overarching|streamline=simplify|streamlines=simplifies|' +
        'streamlined=simplified|streamlining=simplifying|utilise=use|utilize=use|utilises=uses|utilizes=uses|' +
        'utilised=used|utilized=used|utilising=using|utilizing=using|going forward=from now on/in the future|' +
        'moving forward=from now on/in the future|in order to|ring fencing=separate|ring-fencing=separate|' +
        'ring fenced=separate|ring-fenced=separate|one-stop shop=website/service',
    GB: 'deliver=make/create|delivers=makes/creates|delivered=made/created|delivering=making/creating|' +
        'deploy=use/put into place|deploys=uses/puts into place|deployed=used/put into place|deploying=using|' +
        'dialogue=discussion|' +
        'impact=effect/influence|impacts=effects/influences|impacted=affected/influenced|impacting=affecting|' +
        'leverage=use/influence|leverages=uses/influences|leveraged=used/influenced|leveraging=using|' +
        'pledge=plan to|pledges=plans to|pledged=planned to|robust=well thought out/comprehensive|' +
        'slim down=make smaller/reduce|slimming down=making smaller/reducing|' +
        'tackle=solve/deal with|tackles=solves/deals with|tackled=solved/dealt with|tackling=solving/dealing with|' +
        'transform|transforms|transformed|transforming|' +
        'drive=create/cause|drives=creates/causes|driving=creating/causing|drove=created/caused|' +
        'drive out=stop/prevent|drives out=stops/prevents|driving out=stopping/preventing|' +
        'hub=website/service|portal=website/service',
    PG: 'a number of=several/a few/many|a sufficient number of=enough|at this point in time=now|is able to=can|' +
        'are able to=can|on a monthly basis=monthly|on the ground that=because|on the grounds that=because|' +
        'in order to=to|no fewer than=at least|has not yet attained=is under|an amount of',
    // The Lab's filler and hedges and its over-formal words (src/lab.js, analyzeLab), written
    // for Write_On.
    LF: 'in order to|due to the fact that|for all intents and purposes|at the end of the day|' +
        'it is important to note that|needless to say|in the event that|as a matter of fact|' +
        'at this point in time|in my opinion|to be honest|kind of|sort of|more or less|just|really|very|' +
        'actually|basically|literally|simply|quite|perhaps|somewhat|totally|definitely|certainly|' +
        'honestly|clearly|obviously|essentially|virtually|extremely|incredible|rather|generally|' +
        'practically|seemingly|apparently|currently|probably|possibly|maybe|hopefully|various|arguably',
    LT: 'utilization=use|operationalize=run|synergy=fit|synergistic=joint|aforementioned=earlier|' +
        'heretofore=until now|paradigmatic=classic|stakeholders=readers|deliverables=results|' +
        'actionable=practical|incentivize=encourage|facilitate=help|ameliorate=improve'
  };

  function quote(words) {
    return '“' + words + '”';
  }

  var LISTS = [
    {
      id: 'wordy', label: 'Wordy phrases',
      ask: function (w) { return quote(w) + ': could it go?'; },
      entries: [{ source: 'retext-simplify', phrases: DATA.RS }, { source: 'too-wordy', phrases: DATA.TW }]
    },
    {
      id: 'cliches', label: 'Clichés',
      ask: function (w) { return quote(w) + ': a stock phrase. Can you say it your own way?'; },
      entries: [{ source: 'no-cliches', phrases: DATA.NC }, { source: 'proselint', phrases: DATA.PC }]
    },
    {
      id: 'hedges', label: 'Hedges',
      ask: function (w) { return quote(w) + ': a hedge. Do you need it?'; },
      entries: [{ source: 'proselint', phrases: DATA.PH }, { source: 'write-on', phrases: DATA.WH }]
    },
    {
      id: 'weasel', label: 'Weasel attributions',
      ask: function (w) { return quote(w) + ': who, exactly?'; },
      entries: [{ source: 'write-on', phrases: DATA.WW }]
    },
    {
      id: 'redundancies', label: 'Redundancies',
      ask: function (w) { return quote(w) + ': says it twice. Could part of it go?'; },
      entries: [{ source: 'proselint', phrases: DATA.PR }, { source: 'write-on', phrases: DATA.WR }]
    },
    {
      id: 'zombie-nouns', label: 'Zombie nouns',
      ask: function (w) { return quote(w) + ': a verb buried in a noun. Which verb?'; },
      entries: [{ source: 'write-on', phrases: DATA.WZ }]
    },
    {
      id: 'govuk', label: 'GOV.UK words to avoid',
      ask: function (w) { return quote(w) + ': GOV.UK asks for plain English here. What do you mean, exactly?'; },
      entries: [{ source: 'govuk', phrases: DATA.GV }]
    },
    {
      id: 'plainlanguage', label: 'plainlanguage.gov phrases',
      ask: function (w) { return quote(w) + ': could it be said in fewer words?'; },
      entries: [{ source: 'plainlanguage', phrases: DATA.PG }]
    }
  ];

  function normal(words) {
    return String(words).toLowerCase().replace(/’/g, '\'').replace(/\s+/g, ' ');
  }

  function parseEntry(raw, source) {
    var parts = raw.split('=');
    return { phrase: normal(parts[0]).trim(), plainer: parts[1] ? parts[1].split('/') : [], source: source };
  }

  function listEntries(list) {
    var out = [];
    list.entries.forEach(function (group) {
      group.phrases.split('|').forEach(function (raw) { out.push(parseEntry(raw, group.source)); });
    });
    return out;
  }

  function byId(id) {
    return LISTS.filter(function (l) { return l.id === id; })[0];
  }

  /** A list's entries ({ phrase, plainer, source }), by its id or the list itself; none for a list it doesn't know. */
  function entries(id) {
    var list = typeof id === 'string' ? byId(id) : id;
    return list ? listEntries(list) : [];
  }

  /** A list made ready to match: one expression, longest phrases first, and each entry by its phrase. */
  function compile(list) {
    var all = listEntries(list);
    var index = {};
    all.forEach(function (e) { index[e.phrase] = e; });
    var phrases = Object.keys(index).sort(function (a, b) { return b.length - a.length; });
    return { list: list, index: index, re: Phrase.wordPattern(phrases, { flags: 'giu', joiners: '-\'’_' }) };
  }

  var compiled = {};

  function ready(list) {
    if (typeof list !== 'string') return compile(list);
    if (!compiled[list]) compiled[list] = compile(byId(list));
    return compiled[list];
  }

  function question(list, words, plainer) {
    if (!plainer.length) return list.ask(words);
    return quote(words) + ': would ' + plainer.slice(0, 2).map(quote).join(' or ') + ' do?';
  }

  function matchesIn(c, p, skip, out) {
    var m;
    c.re.lastIndex = 0;
    while ((m = c.re.exec(p.words)) !== null) {
      var e = c.index[normal(m[0])];
      if (skip[e.phrase]) {
        c.re.lastIndex = m.index + 1;
        continue;
      }
      out.push({
        id: c.list.id, list: c.list.id, blockId: p.id, index: m.index, words: m[0], phrase: e.phrase,
        plainer: e.plainer, source: e.source, question: question(c.list, m[0], e.plainer)
      });
    }
  }

  /** Where phrases overlap, the one that starts first, or else the longer, is kept. */
  function apart(found) {
    var kept = [];
    found.sort(function (a, b) { return a.index - b.index || b.words.length - a.words.length; }).forEach(function (f) {
      var last = kept[kept.length - 1];
      if (!last || f.index >= last.index + last.words.length) kept.push(f);
    });
    return kept;
  }

  /**
   * The phrases found in paragraphs ({ id, text }, plain text, in the page's order). options:
   * lists, the lists to use (ids of LISTS, or lists of another lens's own shape; all of LISTS by
   * default); unquote, a function that blanks quotations out of a paragraph's text; skip, phrases
   * never to ask about. Each finding: { id and list (the list's id), blockId, index, words (as
   * written), phrase (the entry), plainer, source, question }, in the page's order.
   */
  function find(paragraphs, options) {
    var opts = options || {};
    var lists = (opts.lists || LISTS.map(function (l) { return l.id; })).map(ready);
    var blank = opts.unquote || function (t) { return t; };
    var skip = {};
    (opts.skip || []).forEach(function (s) { skip[normal(s)] = true; });
    var out = [];
    (paragraphs || []).forEach(function (para) {
      var p = { id: para.id, words: blank(para.text) };
      var found = [];
      lists.forEach(function (c) { matchesIn(c, p, skip, found); });
      out = out.concat(apart(found));
    });
    return out;
  }

  /**
   * GOV.UK's buzzwords (issue #42, CM13): the words to avoid the govuk list leaves out, not one of
   * LISTS, so only a lens that asks for it uses it.
   */
  var BUZZWORDS = {
    id: 'govuk-buzzwords', label: 'GOV.UK buzzwords',
    ask: function (w) { return quote(w) + ': GOV.UK asks for plain English here. What do you mean, exactly?'; },
    entries: [{ source: 'govuk', phrases: DATA.GB }]
  };

  /**
   * The Lab's lists (src/lab.js, analyzeLab; stream #187, lab-engine), not among LISTS: its filler
   * and hedges, the one filler list the Lab and its filler lens use, and its over-formal words, each
   * with a plainer word, for the tone lens. Read with entries(list).
   */
  var FILLER = { id: 'filler', label: 'Filler and hedges', entries: [{ source: 'write-on', phrases: DATA.LF }] };
  var OVER_FORMAL = { id: 'over-formal', label: 'Over-formal words', entries: [{ source: 'write-on', phrases: DATA.LT }] };

  var WriteOnPhraseLists = {
    SOURCES: SOURCES,
    LISTS: LISTS,
    BUZZWORDS: BUZZWORDS,
    FILLER: FILLER,
    OVER_FORMAL: OVER_FORMAL,
    entries: entries,
    find: find
  };

  root.WriteOnPhraseLists = WriteOnPhraseLists;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPhraseLists;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
