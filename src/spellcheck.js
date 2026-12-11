/*
 * Write_On Offline Spellcheck Engine
 * Provides fast, deterministic spelling verification, typo suggestions,
 * and case-matched replacements across both browser and Electron builds.
 */
(function () {
  'use strict';

  var COMMON_TYPOS = {
    teh: ['the'],
    hte: ['the'],
    adn: ['and'],
    nad: ['and'],
    taht: ['that'],
    thta: ['that'],
    thsi: ['this'],
    htis: ['this'],
    wiht: ['with'],
    wtih: ['with'],
    fo: ['of', 'to'],
    ot: ['to'],
    yuor: ['your'],
    yuo: ['you'],
    ouy: ['you'],
    tihs: ['this'],
    waht: ['what'],
    whta: ['what'],
    hwat: ['what'],
    wen: ['when'],
    whne: ['when'],
    wher: ['where'],
    whre: ['where'],
    wihch: ['which'],
    whcih: ['which'],
    becuase: ['because'],
    beacuse: ['because'],
    becasue: ['because'],
    recieve: ['receive'],
    recieved: ['received'],
    recieving: ['receiving'],
    recepient: ['recipient'],
    beleive: ['believe'],
    beleived: ['believed'],
    beleiving: ['believing'],
    acheive: ['achieve'],
    acheived: ['achieved'],
    seperate: ['separate'],
    seperated: ['separated'],
    seperately: ['separately'],
    seperation: ['separation'],
    definately: ['definitely'],
    definatly: ['definitely'],
    definitly: ['definitely'],
    occuring: ['occurring'],
    occured: ['occurred'],
    occurence: ['occurrence'],
    occurance: ['occurrence'],
    accomodate: ['accommodate'],
    acommodate: ['accommodate'],
    accomodation: ['accommodation'],
    neccessary: ['necessary'],
    necesary: ['necessary'],
    unneccessary: ['unnecessary'],
    embarass: ['embarrass'],
    embarassing: ['embarrassing'],
    embarassment: ['embarrassment'],
    goverment: ['government'],
    governemnt: ['government'],
    enviroment: ['environment'],
    enviromental: ['environmental'],
    arguement: ['argument'],
    arguements: ['arguments'],
    concious: ['conscious'],
    unconcious: ['unconscious'],
    conciousness: ['consciousness'],
    existance: ['existence'],
    foriegn: ['foreign'],
    foriegner: ['foreigner'],
    freind: ['friend'],
    freinds: ['friends'],
    freindly: ['friendly'],
    independant: ['independent'],
    independance: ['independence'],
    dependance: ['dependence'],
    maintainance: ['maintenance'],
    maintenence: ['maintenance'],
    noticable: ['noticeable'],
    occassion: ['occasion'],
    occassional: ['occasional'],
    occassionally: ['occasionally'],
    perseverence: ['perseverance'],
    posession: ['possession'],
    posess: ['possess'],
    priviledge: ['privilege'],
    privilage: ['privilege'],
    recomend: ['recommend'],
    reccomend: ['recommend'],
    recomendation: ['recommendation'],
    refered: ['referred'],
    refering: ['referring'],
    transfered: ['transferred'],
    prefered: ['preferred'],
    relevent: ['relevant'],
    irrelevent: ['irrelevant'],
    rythm: ['rhythm'],
    rythmic: ['rhythmic'],
    speling: ['spelling'],
    mispell: ['misspell'],
    mispelled: ['misspelled'],
    grammer: ['grammar'],
    gramatical: ['grammatical'],
    succesful: ['successful'],
    succesfully: ['successfully'],
    sucessful: ['successful'],
    sucess: ['success'],
    tommorow: ['tomorrow'],
    tomorow: ['tomorrow'],
    truely: ['truly'],
    untill: ['until'],
    unfortunatly: ['unfortunately'],
    fortunatly: ['fortunately'],
    immediatly: ['immediately'],
    imediately: ['immediately'],
    completly: ['completely'],
    absolutly: ['absolutely'],
    absolutley: ['absolutely'],
    absoultely: ['absolutely'],
    actualy: ['actually'],
    basicaly: ['basically'],
    realy: ['really'],
    relly: ['really'],
    probaly: ['probably'],
    probly: ['probably'],
    apparantly: ['apparently'],
    aparently: ['apparently'],
    wierd: ['weird'],
    paragrpah: ['paragraph'],
    paragaph: ['paragraph'],
    paragrah: ['paragraph'],
    sentance: ['sentence'],
    sentances: ['sentences'],
    writting: ['writing'],
    writen: ['written'],
    worte: ['wrote'],
    becaming: ['becoming'],
    begining: ['beginning'],
    comming: ['coming'],
    runing: ['running'],
    stoped: ['stopped'],
    planed: ['planned'],
    droped: ['dropped'],
    shiped: ['shipped'],
    thier: ['their'],
    theri: ['their'],
    theyr: ['their', 'they'],
    jsut: ['just'],
    ahve: ['have'],
    hvae: ['have'],
    fro: ['for', 'from'],
    nad: ['and'],
    togehter: ['together'],
    togther: ['together'],
    knowlege: ['knowledge'],
    knowedge: ['knowledge'],
    langauge: ['language'],
    languge: ['language'],
    litrature: ['literature'],
    manuscipt: ['manuscript'],
    manuscritp: ['manuscript'],
    pubilsh: ['publish'],
    publsh: ['publish'],
    artilce: ['article'],
    articel: ['article'],
    alternatve: ['alternative'],
    alternatves: ['alternatives'],
    alternitive: ['alternative'],
    alternitives: ['alternatives'],
    editting: ['editing'],
    editer: ['editor'],
    revison: ['revision'],
    stucture: ['structure'],
    structre: ['structure'],
    charachter: ['character'],
    charcter: ['character'],
    differant: ['different'],
    diffrent: ['different'],
    importnat: ['important'],
    improtant: ['important'],
    intresting: ['interesting'],
    intersting: ['interesting'],
    similiar: ['similar'],
    simmilar: ['similar'],
    familier: ['familiar'],
    persistant: ['persistent'],
    consistant: ['consistent'],
    resistent: ['resistant'],
    excellant: ['excellent'],
    excelent: ['excellent'],
    inteligent: ['intelligent'],
    intelligant: ['intelligent'],
    buisness: ['business'],
    busness: ['business'],
    calender: ['calendar'],
    catagory: ['category'],
    cemetary: ['cemetery'],
    changable: ['changeable'],
    collegue: ['colleague'],
    commitee: ['committee'],
    comittee: ['committee'],
    compair: ['compare'],
    concensus: ['consensus'],
    definate: ['definite'],
    desparate: ['desperate'],
    develope: ['develop'],
    dilemna: ['dilemma'],
    dissapoint: ['disappoint'],
    disapoint: ['disappoint'],
    dissapear: ['disappear'],
    disapear: ['disappear'],
    equiptment: ['equipment'],
    exagerate: ['exaggerate'],
    exagerrate: ['exaggerate'],
    excede: ['exceed'],
    facinate: ['fascinate'],
    farenheit: ['fahrenheit'],
    flourescent: ['fluorescent'],
    fourty: ['forty'],
    guage: ['gauge'],
    gaurd: ['guard'],
    harrass: ['harass'],
    heirarchy: ['hierarchy'],
    humourous: ['humorous'],
    hygene: ['hygiene'],
    ignorence: ['ignorance'],
    inadvertant: ['inadvertent'],
    innoculate: ['inoculate'],
    insistant: ['insistent'],
    irresistable: ['irresistible'],
    knowledege: ['knowledge'],
    leasure: ['leisure'],
    liason: ['liaison'],
    libary: ['library'],
    lisence: ['license'],
    lightening: ['lightning'],
    lonley: ['lonely'],
    millenium: ['millennium'],
    milennium: ['millennium'],
    minature: ['miniature'],
    miniscule: ['minuscule'],
    mischevious: ['mischievous'],
    mischievious: ['mischievous'],
    naturaly: ['naturally'],
    neice: ['niece'],
    nieghbor: ['neighbor'],
    nothern: ['northern'],
    ninty: ['ninety'],
    omision: ['omission'],
    oppertunity: ['opportunity'],
    outragous: ['outrageous'],
    parliment: ['parliament'],
    passtime: ['pastime'],
    percieve: ['perceive'],
    personel: ['personnel', 'personal'],
    pharoah: ['pharaoh'],
    peice: ['piece'],
    plagarize: ['plagiarize'],
    playright: ['playwright'],
    posess: ['possess'],
    potatoe: ['potato'],
    preceed: ['precede'],
    presance: ['presence'],
    principel: ['principal', 'principle'],
    proffessor: ['professor'],
    promiss: ['promise'],
    pronounciation: ['pronunciation'],
    publically: ['publicly'],
    questionaire: ['questionnaire'],
    readible: ['readable'],
    rebelion: ['rebellion'],
    religous: ['religious'],
    rember: ['remember'],
    remeber: ['remember'],
    repitition: ['repetition'],
    restaraunt: ['restaurant'],
    restuarant: ['restaurant'],
    rediculous: ['ridiculous'],
    sacreligious: ['sacrilegious'],
    scedule: ['schedule'],
    schedual: ['schedule'],
    sissors: ['scissors'],
    secratary: ['secretary'],
    seige: ['siege'],
    sentance: ['sentence'],
    sargent: ['sergeant'],
    supercede: ['supersede'],
    suprise: ['surprise'],
    surprize: ['surprise'],
    tatoo: ['tattoo'],
    tendancy: ['tendency'],
    therefor: ['therefore'],
    threshhold: ['threshold'],
    tounge: ['tongue'],
    truley: ['truly'],
    twelth: ['twelfth'],
    tyrany: ['tyranny'],
    underate: ['underrate'],
    unfortunatley: ['unfortunately'],
    usefull: ['useful'],
    vacum: ['vacuum'],
    vaccuum: ['vacuum'],
    vegtable: ['vegetable'],
    vehical: ['vehicle'],
    visious: ['vicious'],
    wether: ['whether', 'weather'],
    wheather: ['whether', 'weather'],
    whereever: ['wherever'],
    wich: ['which'],
    antidisestablishentarianism: ['antidisestablishmentarianism'],
    disestablishent: ['disestablishment']
  };

  var SUBSTRING_FIXES = [
    ['establishent', 'establishment'],
    ['goverment', 'government'],
    ['enviroment', 'environment'],
    ['succesful', 'successful'],
    ['independant', 'independent'],
    ['dependance', 'dependence'],
    ['concious', 'conscious'],
    ['completly', 'completely'],
    ['immediatly', 'immediately'],
    ['unfortunatly', 'unfortunately'],
    ['definately', 'definitely'],
    ['definitly', 'definitely'],
    ['seperat', 'separat'],
    ['accomodat', 'accommodat'],
    ['embarass', 'embarrass'],
    ['occuring', 'occurring'],
    ['occured', 'occurred'],
    ['occurence', 'occurrence'],
    ['reciev', 'receiv'],
    ['beleiv', 'believ'],
    ['acheiv', 'achiev'],
    ['perciev', 'perceiv'],
    ['arguement', 'argument'],
    ['neccessar', 'necessar'],
    ['privilige', 'privilege'],
    ['priviledg', 'privileg'],
    ['mispell', 'misspell']
  ];

  // Ranked high-frequency + editorial vocabulary so single-edit suggestions stay relevant and noise stays near zero
  var CORE_WORDS_STR =
    'a an and the is are was were be been being have has had do does did will would could should may might must shall can ' +
    'i me my mine myself you your yours yourself he him his himself she her hers herself it its itself we us our ours ourselves they them their theirs themselves ' +
    'this that these those who whom whose which what where when why how all any both each few more most other some such no nor not only own same so than too very just ' +
    'in on at by for with about against between into through during before after above below to from up down out off over under again further then once here there ' +
    'if or as of because while until unless although though since whether however therefore meanwhile furthermore moreover instead indeed perhaps already still yet even ever never always often sometimes usually rarely ' +
    'one two three four five six seven eight nine ten zero first second third fourth fifth next last previous another many much little less least enough several half quarter ' +
    'good well better best bad worse worst new old young long short high low big small large great little own right left early late hard easy clear plain real true false full empty dark light warm cool cold hot fast slow quick loud quiet calm sharp crisp clean fresh vivid bright soft heavy simple complex single double ' +
    'man men woman women child children person people family friend friends team group company world country city town home house room office desk page book story essay draft blog post letter note line word words phrase sentence paragraph chapter title heading section margin quote text prose voice tone style rhythm cadence clarity truth idea thought mind heart hand eye voice sound noise picture image sketch line ink pen paper fountain nib shadow ' +
    'make makes made making say says said saying go goes went gone going get gets got gotten getting see sees saw seen seeing know knows knew known knowing think thinks thought thinking take takes took taken taking come comes came coming give gives gave given giving find finds found finding tell tells told telling ask asks asked asking work works worked working seem seems seemed seeming feel feels felt feeling try tries tried trying leave leaves left leaving call calls called calling keep keeps kept keeping let lets letting begin begins began begun beginning show shows showed shown showing hear hears heard hearing play plays played playing run runs ran running move moves moved moving live lives lived living believe believes believed believing bring brings brought bringing happen happens happened happening write writes wrote written writing sit sits sat sitting stand stands stood standing lose loses lost losing pay pays paid paying meet meets met meeting include includes included including continue continues continued continuing set sets setting learn learns learned learning change changes changed changing lead leads led leading understand understands understood understanding watch watches watched watching follow follows followed following stop stops stopped stopping create creates created creating speak speaks spoke spoken speaking read reads reading allow allows allowed allowing add adds added adding spend spends spent spending grow grows grew grown growing open opens opened opening walk walks walked walking win wins won winning offer offers offered offering remember remembers remembered remembering love loves loved loving consider considers considered considering appear appears appeared appearing buy buys bought buying wait waits waited waiting serve serves served serving die dies died dying send sends sent sending expect expects expected expecting build builds built building stay stays stayed staying fall falls fell fallen falling cut cuts cutting reach reaches reached reaching kill kills killed killing remain remains remained remaining suggest suggests suggested suggesting raise raises raised raising pass passes passed passing sell sells sold selling require requires required requiring report reports reported reporting decide decides decided deciding pull pulls pulled pulling ' +
    'able about above absolutely abstract abstraction accept access accommodate accomplish account achieve across act action active actively activity actual actually adapt adaptation add addition additional address adequate adjust admire admit adopt advance advantage advice advise affair affect afford afraid after afternoon again against age agency agenda agent ago agree agreement ahead aid aim air albeit alive allow almost alone along already also alter alternate alternative alternatively although altogether always amaze amazing among amongst amount analysis analyze ancestor ancient anger angle angry animal announce annual another answer anticipate anxious any anybody anyone anything anyway anywhere apart apologize apparent apparently appeal appear appearance apple apply appoint approach appropriate approve approximate architect architecture area argue argument arise arm army around arrange arrangement array arrive art article artist artistic as aside ask aspect assemble assess asset assign assist associate assume assure astonish attach attack attempt attend attention attitude attract attribute audience author authority auto automatic autumn available average avoid awake award aware away awful awkward ' +
    'baby back background backward balance ball ban band bank bar bare barely bargain barrel base basic basically basis basket bath battle beach beam bear beat beautiful beauty became because become bed bedroom beer before began begin beginning behavior behaviour behind being belief believe bell belong below belt bench bend beneath benefit beside besides best bet better between beyond bias bicycle big bike bill billion bind bird birth bit bite bitter black blade blame blank blanket blast blend bless blind block blond blood blow blue board boat body boil bold bomb bond bone bonus book boom boot border bore born borrow boss both bother bottle bottom bought bounce bound boundary bow bowl box boy brain branch brand brave bread break breakfast breath breathe breed brick bridge brief briefly bright brilliant bring broad broke broken brother brought brown brush bubble budget buffer build building bulk bullet bunch burden burn burst bury bus bush business busy but butter button buy buyer by ' +
    'cabin cabinet cable cafe cage cake calculate calendar calm came camera camp campaign can canal cancel candidate candle candy cap capable capacity capital captain capture car carbon card care career careful carefully careless carry cart case cash cast castle casual cat catalog catch category cause caution cease ceiling celebrate celebration cell cement center centre central century certain certainly chain chair chairman challenge chamber champion chance change channel chaos chapter character characteristic characterize charge charity charm chart chase cheap cheat check cheek cheer cheese chef chemical chest chew chicken chief child childhood children chill chin chip chocolate choice choose chose chosen church cigarette circle circuit circumstance cite citizen city civil claim clap clarify clarity clash class classic classical classroom clean clear clearly clerk clever click client cliff climate climb cling clinic clip clock close closely closer closet cloth clothe clothes clothing cloud club clue cluster coach coal coast coat code coffee coin cold collapse collar colleague collect collection college color colour column combine come comfort comfortable command comment commercial commission commit committee common commonly communicate communication community compact companion company compare comparison compel compete competition competitive complain complaint complete completely complex complicate component compose composition compound comprehensive compromise computer conceal concede conceive concentrate concept concern concerned concerning concert conclude conclusion concrete condition conduct confer conference confess confidence confident confirm conflict conform confront confuse confusion congress connect connection conscious consciousness consensus consent consequence consider considerable considerably consist consistent consistently console constant constantly constitute construct construction consult consume consumer contact contain container contemporary content contest context continue continued continuous contract contrast contribute contribution control controversial convention conventional conversation convert convey convince cook cookie cool cooperate coordinate copy core corn corner corporate corporation correct correctly cost cottage cotton could council count counter country countryside county couple courage course court cousin cover cow crack craft crash crawl crazy cream create creation creative creature credit creek crew crime criminal crisis crisp critic critical criticism criticize crop cross crowd crown crucial cruel cruise crush cry crystal cue culture cup cure curious curl current currently curtain curve custom customer cut cycle ' +
    'dad daily damage damp dance danger dangerous dare dark darkness data date daughter dawn day dead deal dealer dear death debate debt decade decay decide decision deck declare decline decorate decrease dedicate deep deeply defeat defend defense defence define definite definitely definition degree delay delete deliberate deliberately delicate delight deliver delivery demand democracy democratic demonstrate demonstration deny depart department depend dependent dependence depending deposit depress depth derive describe description desert deserve design designer desire desk desperate despite destroy destruction detail detailed detect determine develop development device devil devote dialogue diamond diary dictate dictionary did die diet differ difference different differently difficult difficulty dig digest digital dignity dilemma dimension diminish dine dinner dip direct direction directly director dirt dirty disappear disappoint disappointment disaster disc discipline disclose discount discover discovery discuss discussion disease dish disk dismiss display dispute distance distant distinct distinction distinguish distribute distribution district disturb divide division divorce do doctor document does dog doll domain domestic dominant dominate donate done door dose dot double doubt doubtful down downtown dozen draft drag drama dramatic drastically draw drawer drawing dream dress drift drill drink drive driver drop drove drown drug drum dry duck due dull dumb dump duplicate during dust duty dying dynamic ' +
    'each eager ear early earn earth ease easily east eastern easy eat echo economic economics economy edge edit edition editor editorial educate education educational effect effective effectively efficiency efficient effort egg eight either elaborate elbow elder elect election electric electrical electronic element elementary eliminate elite else elsewhere email embarrass embarrassment embrace emerge emergency emotion emotional emphasis emphasize employ employee employer employment empty enable enclose encounter encourage end endless endorse endure enemy energy enforce engage engine engineer engineering enhance enjoy enormous enough ensure enter enterprise entertain entertainment entire entirely entitle entrance entry envelope environment environmental envy episode equal equally equation equip equipment equivalent era erase error escape especially essay essential essentially establish establishment estate estimate eternal ethic ethical ethnic evaluate evaluation even evening event eventually ever every everybody everyday everyone everything everywhere evidence evident evidently evil evoke evolution evolve exact exactly exam examine example exceed excellent except exception exchange excite excited excitement exciting exclude excuse execute execution executive exercise exhaust exhibit exist existence existing exit expand expansion expect expectation expense expensive experience experiment expert explain explanation explicit explode explore explosion expose exposure express expression extend extension extensive extent external extra extraordinary extreme extremely eye eyebrow fabric face facilitate facility fact factor factory fade fail failure faint fair fairly faith fall false fame familiar family famous fan fancy fantastic far fare farm farmer fashion fast fasten fat fatal fate father fault favor favour favorite favourite fear feather feature federal fee feed feel feeling feet fellow female fence festival fetch few fiber fibre fiction field fierce fifteen fifth fifty fight figure file fill film filter final finally finance financial find finding fine finger finish fire firm firmly first fish fist fit five fix flag flame flash flat flavor flavour flaw flee fleet flesh flew flex flexible flight fling float flock flood floor flourish flow flower fluid flush fly foam focus fog fold folk follow following fond food fool foot football for forbid force forecast foreign foreigner forest forever forget forgive fork form formal format formation former formerly formula forsooth fort forth fortune forty forward fought found foundation founder fountain four fourth fraction fragile frame framework frank frankly free freedom freely freeze french frequency frequent frequently fresh friction friday friend friendly friendship frighten frog from front frost frown froze frozen fruit frustrate fuel full fully fun function fund fundamental funding funeral funny fur furious furnace furnish furniture further furthermore fury fuse future ' +
    'gain galaxy gallery gallon gamble game gang gap garage garbage garden garlic gas gasp gate gather gauge gaze gear gender general generally generate generation generous genius gentle gently genuine gesture get ghost giant gift gifted giggle ginger girl girlfriend give given glad glance glare glass gleam glide glimpse glitter globe gloom gloomy glory glove glow glue go goal goat god gold golden golf gone good goodbye goods goose gorgeous got gotten govern government governor grab grace graceful grade gradual gradually grain grammar grammatical grand grandfather grandmother grant grape graph grasp grass grateful grave gravel gravity gray great greatly greed greedy green greet grew grid grief grieve grim grin grind grip groan grocery groom groove ground group grow growing growth guarantee guard guess guest guide guideline guilt guilty guitar gulf gulp gun gut guy gym habit habitat had hair half hall halt hammer hand handful handle handsome hang happen happily happiness happy harbor harbour hard hardly hardware harm harmony harsh harvest haste hasty hat hatch hate haul have haven having hawk hazard he head headline headquarters heal health healthy heap hear heard hearing heart heat heaven heavy heel height heir held helicopter hell hello helmet help helpful helpless hence her herb herd here heritage hero heroic hesitate hesitation hi hidden hide high highlight highly highway hill him himself hint hip hire his historian historic historical history hit hitch hold hole holiday hollow holy home honest honestly honesty honey honor honour hood hook hop hope hopeful hopefully horizon horn horror horse hospital host hostile hot hotel hour house household housing hover how however huge human humanity humble humor humour hundred hung hunger hungry hunt hurry hurt husband hut hybrid hypothesis ' +
    'i ice icon idea ideal ideally identical identify identity ideology ie if ignore ill illegal illness illustrate illustration image imagery imagine immediate immediately immense immune impact impair impatient implement implication imply import importance important importantly impose impossible impress impression impressive improve improvement impulse in inch incident include including income incorporate increase increasingly incredible indeed independence independent index indicate indication individual indoor induce industrial industry inevitable inevitably infant infect infection infer influence inform information ingredient inhabit inherent initial initially initiate initiative inject injure injury ink inline inner innocent input inquire inquiry insect insert inside insist inspect inspection inspire install instance instant instead instinct institute institution instruct instruction instrument insult insure intact integrate intellectual intelligence intelligent intend intense intensity intent intention interact interaction interest interesting interfere interior internal international interpret interpretation interrupt interval intervene intervention interview intimate into introduce introduction invade invasion invent invention invest investigate investigation investment investor invite involve involvement inward iron irony irrelevant island isolate isolated issue it item its itself ' +
    'jacket jail jam jar jaw jazz jealous jeans jelly jerk jet jewel job join joint joke jolly journal journalist journey joy judge judgment juice jump junction june jungle junior junk jury just justice justify justify ' +
    'keen keep kept kernel kettle key keyboard kick kid kill killer kind kindly kindness king kingdom kiss kit kitchen kite knee kneel knew knife knit knock knot know knowledge known ' +
    'label labor labour lace lack ladder lady laid lake lamb lame lamp land landing landlord landmark landscape lane language lap laptop large largely laser last late lately later latest latter laugh laughter launch laundry law lawn lawsuit lawyer lay layer lazy lead leader leadership leading leaf league leak lean leap learn learned learning least leather leave lecture led ledge left leg legacy legal legend legitimate leisure lemon lend length lens less lesson let letter level liberal liberty library license lid lie life lift light lighten lightning like likely likewise limb limit limitation line linear linen linger link lion lip liquid list listen listener literally literary literature little live lively liver living load loaf loan lobby local locate location lock lodge log logic logical lone lonely long look loop loose loosen lord lose loss lost lot loud lounge love lovely lover low lower loyal luck lucky luggage lump lunch lung luxury lyric ' +
    'machine machinery mad made magazine magic magical magnet magnificent magnitude maid mail main mainly maintain maintenance major majority make maker makeup male mall mama manage management manager mandate manipulate manner mansion manual manufacture manufacturer many map marble march margin marine mark market marketing marriage married marry marvelous mask mass massive master match mate material math mathematical matter mature maximum may maybe mayor me meal mean meaning meaningful meantime meanwhile measure measurement meat mechanic mechanical mechanism medal media medical medicine medium meet meeting melt member membership memory mental mention menu merchant mercy mere merely merge merit merry mess message messy metal metaphor meter method metric metropolitan mice middle midnight might mighty migrate mild mile military milk mill million mimic mind mine mineral minimal minimize minimum minister minor minority minus minute miracle mirror misery miss misspell mist mistake mix mixture mobile mock mode model moderate modern modest modify module moist mold moment monday money monitor monk monkey monster month monthly mood moon moral more moreover morning mortal most mostly mother motion motivate motivation motive motor mount mountain mouse mouth move movement movie much mud mug multiple multiply murder muscle museum mushroom music musical musician must mutual my myself mystery myth ' +
    'nail naive naked name namely nap napkin narrative narrow nasty nation national native natural naturally nature naval navigate near nearby nearly neat neatly necessary necessity neck need needle negative neglect negotiate neighbor neighbour neighborhood neighbourhood neither nerve nervous nest net network neutral never nevertheless new newly news newspaper next nice nicely niche nickel niece night nightmare nine ninety ninth no noble nobody nod noise noisy nominal nominate none nonetheless noon nor norm normal normally north northern nose not notable notably note notebook nothing notice noticeable notify notion noun novel novelist now nowadays nowhere nuclear nude nuisance number numerous nurse nut nutrition ' +
    'oak oar oath obey object objection objective obligation oblige observe observer obsession obstacle obtain obvious obviously occasion occasional occasionally occupy occur occurred occurrence ocean odd odds odor of off offend offense offensive offer office officer official often oh oil okay old olympic omit on once one onion online only onto open openly operate operation operator opinion opponent opportunity oppose opposite opposition option optional or oral orange orbit orchard order ordinary organ organic organism organize organise organization organisation origin original originally ornament orphan other others otherwise ought our ours ourselves out outcome outdoor outer outfit outlet outline output outrage outside outstanding oven over overall overcome overflow overhead overlook overnight oversee owe owl own owner ownership oxygen ' +
    'pace pack package packet pad page paid pain painful paint painter painting pair palace pale palm pan panel panic pant paper parade paragraph parallel parcel pardon parent park parliament part partial partially participant participate participation particle particular particularly partly partner partnership party pass passage passenger passion passive passport past paste pat patch patent path patience patient patrol pattern pause pave paw pay payment peace peaceful peak peanut pear peasant peculiar pedal peel peer pen penalty pencil pending penetrate penny people pepper per perceive percent percentage perception perfect perfectly perform performance perhaps period permanent permanently permission permit persist persistent person personal personality personally personnel perspective persuade pet petition petrol petticoat phase phenomenon philosophy phone photo photograph photographer photography phrase physical physically physician piano pick picture pie piece pier pierce pig pigeon pile pill pillow pilot pin pinch pine pink pint pioneer pipe pistol pit pitch pity place plain plainly plan plane planet plank plant plastic plate platform play player playground pleasant please pleasure pledge plenty plot plow plough plug plunge plural plus pocket poem poet poetic poetry point poison poke pole police policeman policy polish polite political politician politics poll pollute pollution pond pony pool poor pop popular popularity population porch pore pork port portable porter portion portrait pose position positive possess possession possibility possible possibly post postal poster pot potato potential potentially pottery pouch pound pour poverty powder power powerful practical practically practice practise praise pray prayer preach precede precedent precious precise precisely predict prefer preference pregnant prejudice preliminary premier premise premium prepare prescribe presence present presentation preserve president press pressure presumably presume pretend pretty prevail prevent previous previously prey price pride priest primarily primary prime primitive prince princess principal principle print prior priority prison prisoner privacy private privilege prize pro probable probably probe problem procedure proceed process proclaim produce producer product production profession professional professor profile profit program programme progress prohibit project prominent promise promote prompt prone pronounce pronunciation proof proper properly property proportion proposal propose prospect protect protection protein protest proud proudly prove provide provider province provision provoke proximity psychology pub public publication publicity publicly publish publisher pull pulse pump punch punish punishment pupil purchase pure purely purple purpose purse pursue pursuit push put puzzle pyramid ' +
    'qualify quality quantity quarter queen queer query quest question questionnaire quick quickly quiet quietly quilt quit quite quiz quote ' +
    'rabbit race racial racism rack radar radiant radiation radical radio radius rage raid rail railroad railway rain rainbow raise rake rally ram ranch random range rank rapid rapidly rare rarely rash rat rate rather ratio rational raw ray razor reach react reaction read reader readily reading ready real realistic reality realize realise really realm rear reason reasonable reasonably rebel rebellion rebuild recall receipt receive receiver recent recently reception recipe recipient recognize recognise recommend recommendation record recover recovery recruit rectangle red reduce reduction refer reference reflect reflection reform refrain refrigerator refuge refuse regard regarding regardless regime region regional register regret regular regularly regulate regulation reinforce reject relate relation relationship relative relatively relax release relevant reliable relief relieve religion religious rely remain remainder remark remarkable remember remind remote remove render renew rent repair repeat repeated repeatedly replace reply report reporter represent representative reproduce republic reputation request require requirement rescue research researcher resemble resent reserve reside resident resign resist resistance resolve resort resource respect respective respectively respond response responsibility responsible rest restaurant restore restrain restrict restriction result resume retail retain retire retirement retreat return reveal revenge revenue reverse review revise revision revive reward rhetoric rhythm rhythmic rib ribbon rice rich rid riddle ride rider ridge ridiculous rifle right rigid rim ring riot rip ripe rise risk ritual rival river road roar roast rob robbery robe robot robust rock rocket rod rode role roll roman romantic roof rook room root rope rose rot rotate rotation rotten rough roughly round route routine row royal rub rubber rubbish rude rug ruin rule ruler rumor rumour run runner rural rush rust ruthless ' +
    'sacred sad sadly safe safely safety said sail sailor saint sake salad salary sale salt salute same sample sand sandwich sane sang sank satellite satisfy Saturday sauce saucer savage save saving savings saw say saying scale scan scandal scar scarce scarcely scare scared scarf scatter scene scent schedule scheme scholar scholarship school science scientific scientist scissors scoop scope score scorn scout scramble scrap scrape scratch scream screen screw script scroll scrub sculpture sea seal seam search season seat second secondary secret secretary section sector secure security see seed seek seem seemed seems seen segment seize seldom select selection self sell seller senate senator send senior sense sensible sensitive sentence separate separately separation sequence series serious seriously servant serve server service session set setting settle settlement seven seventeen seventy several severe severely sew sex sexual shade shadow shaft shake shall shallow shame shape share sharp sharply shatter shave she shed sheep sheer sheet shelf shell shelter shepherd shield shift shine shiny ship shirt shiver shock shoe shook shoot shop shore short shortly shot should shoulder shout shove show shower shrank shrink shrug shut shutter shy sibling sick side sidewalk sigh sight sign signal signature significance significant significantly silence silent silk silly silver similar similarly simple simply simulate sin since sincere sincerely sing singer single sink sip sir sister sit site situation six sixteen sixty size skate skeleton sketch ski skill skilled skin skip skirt skull sky slam slap slash slate slave sleep sleeve slender slice slide slight slightly slim slip slipper slope slot slow slowly slug slum slump slung small smart smash smell smile smoke smooth snap snatch sneak sniff snow soak soap soar sober soccer social society sock soda sofa soft softly software soil solar sold soldier sole solely solemn solid solitary solution solve some somebody somehow someone something sometimes somewhat somewhere son song soon soothe sophisticated sore sorrow sorry sort sought soul sound soup sour source south southern sovereign space spade span spare spark sparkle speak speaker spear special specialist specialize species specific specifically specify specimen spectacle spectacular spectrum speech speed spell spelling spend spent sphere spice spider spike spill spin spine spiral spirit spiritual spite splash split spoil spoke spoken spokesman sponge sponsor spontaneous spoon sport spot spouse spray spread spring sprinkle spy squad square squeeze stable stack stadium staff stage stagger stain stair stake stale stalk stall stamp stand standard standing star stare stark start startle starve state statement static station statistic statistical statistics statue status stay steady steak steal steam steel steep steer stem step stereo stern stew stick sticky stiff still stimulate sting stink stir stitch stock stocking stomach stone stood stool stoop stop storage store storm story stove straight strain strand strange stranger strap strategy straw strawberry stray streak stream street strength strengthen stress stretch strict strictly stride strike striking string strip stripe strive stroke strong strongly struck structure struggle stuck student studio study stuff stumble stump stun stunt stupid sturdy style stylish subject submarine submit subsequent subsequently subscribe subscription substance substantial substantially substitute subtle succeed success successful successfully such suck sudden suddenly suffer sufficient sufficiently sugar suggest suggestion suicide suit suitable suite sum summarize summary summer summit sun Sunday sunlight sunny sunrise sunset sunshine super superb superior supermarket supersede supervise supper supply support suppose supposed supposedly supreme sure surely surface surge surgeon surgery surname surpass surplus surprise surprising surprisingly surrender surround survey survive survivor suspect suspend suspicion sustain swallow swamp swan swap swarm sway swear sweat sweater sweep sweet swell swept swift swim swing switch sword swore sworn symbol sympathetic sympathy symptom syndrome synonym system systematic ' +
    'table tablet tackle tag tail tailor take taken tale talent talk tall tame tan tangle tank tap tape target tariff task taste taught tax taxi tea teach teacher team tear tease technical technique technology tedious teen teenager teeth telephone telescope television tell temper temperature temple temporary tempt ten tenant tend tendency tender tennis tense tension tent tenth term terminal terminate terrible terribly terrace terrain terrible territory terror test testify testimony text textile texture than thank thankful thanks Thanksgiving that the theater theatre thee their theirs them theme themselves then theology theory therapy there thereby therefore therein thereof thereinunder thereon thereto these they thick thief thigh thin thing think third thirst thirsty thirteen thirty this thorn thorough thoroughly those though thought thoughtful thousand thread threat threaten three threshold threw thrive throat throne throng through throughout throw thrown thrust thumb thunder Thursday thus tick ticket tide tidy tie tiger tight tightly tile till tilt timber time timeline timely timer timid tin tiny tip tire tired tissue title to toast tobacco today toe together toil toilet token told tolerate toll tomato tomb tomorrow ton tone tongue tonight too took tool tooth top topic torch tore torn torrent tortoise toss total totally touch tough tour tournament toward towards towel tower town toy trace track tract trade tradition traditional traffic tragedy tragic trail train trainer training trait traitor tram trample tranquil transact transaction transfer transform transit translate translation transmit transparent transport trap trash travel traveler traveller tray tread treasure treat treatment treaty tree tremble tremendous trend trial triangle tribe trick trickle tried tries trigger trim trio trip triple triumph trivial troop trophy tropical trouble trough trouser trousers trout truck true truly trump trumpet trunk trust truth try tube tuck Tuesday tuft tug tulip tumble tune tunnel turban turbine turf turkey turmoil turn turtle tutor twelve twenty twice twig twilight twin twine twinkle twist two type typical typically tyranny tyrant ' +
    'ugly ultimate ultimately umbrella unable unanimous uncle unconscious uncover under undergo undergraduate underground underline underlying undermine underneath understand understanding undertake undertook undo undoubtedly uneasy unequal unexpected unfortunately unhappy uniform unify union unique unit unite united unity universal universe university unjust unknown unless unlike unlikely unlimited unload unlock unlucky unnecessary unpleasant unrest unsafe unsung until unto unusual unwanted up update upgrade uphold upon upper upright uproar upset upside upstairs upward urban urge urgent us usage use used useful useless user usual usually utensil utility utilize utilise utmost utter utterly ' +
    'vacant vacation vaccine vacuum vague vain valid validity valley valuable value valve van vanish vanity vapor vapour variable variance variant variation variety various vary vast vat vault vector vegetable vehicle veil vein velocity velvet vendor vent venture venue verb verbal verdict verge verify verse version versus vertical very vessel vest veteran veto via viable vibrant vice vicinity vicious victim victory video view viewer vigor vigour vile village villain vine vinegar violate violation violent violently violet violin virgin virtual virtually virtue virus visible visibly vision visit visitor visual vital vitamin vivid vividly vocabulary vocal vocation vogue voice void volatile volcano volley volume voluntary volunteer vomit vote voter vouch vow vowel voyage vulgar vulnerable ' +
    'wad wade wafer wag wage wagon waist wait waiter waitress waive wake walk walker wall wallet wallow walnut wander wane want war ward warden warehouse warfare warm warmly warmth warn warning warrant warrior wary was wash wasp waste watch water waterfall waterproof wave waver wax way we weak weaken weakness wealth wealthy weapon wear weary weather weave web wed wedding wedge Wednesday weed week weekend weekly weep weigh weight weird welcome welfare well went were west western wet whale wharf what whatever wheat wheel when whenever where whereas whereby wherein wherever whether which whichever while whilst whim whine whip whirl whisk whisker whisper whistle white whither who whoever whole wholly whom whose why wicked wide widely widen widespread widow width wield wife wild wilderness wildlife will willing willingness willow win wind window windy wine wing wink winner winter wipe wire wisdom wise wisely wish wit witch with withdraw wither withhold within without witness witty wizard wobble woe woke wolf wolves woman women won wonder wonderful wonky wood wooden wool word work worker workforce workload workplace workshop world worldwide worm worn worry worse worship worst worth worthless worthy would wound wove woven wrap wrath wreak wreath wreck wrench wrest wrestle wretch wriggle wring wrinkle wrist write writer writing written wrong wrote wrung wry ' +
    'yacht yard yarn yawn year yearly yearn yeast yell yellow yes yesterday yet yield yoga yogurt yoke yonder you young younger youngest your yours yourself yourselves youth youthful zealous zebra zero zest zigzag zinc zip zone zoo zoom ' +
    'antidisestablishmentarianism ghost ghosted ghosting squiggle squiggles toolbar popover modal drawers markdown latex katex docx blog gwilym linkedin sidecar';

  var EXTRA_FORMS =
    'ok okays okayed okaying okay judgement dependant ' +
    'write_on javascript html css api url urls json xml pdf png jpg svg http https ' +
    'gmail linkedin whatsapp iphone ipad macos windows linux chrome safari firefox';

  var CONTRACTIONS =
    "i'm i've i'll i'd you're you've you'll you'd he's he'll he'd she's she'll she'd " +
    "it's it'll it'd we're we've we'll we'd they're they've they'll they'd " +
    "don't doesn't didn't won't wouldn't can't couldn't shouldn't isn't aren't wasn't weren't " +
    "hasn't haven't hadn't mustn't mightn't needn't shan't let's that's there's here's what's who's where's when's why's how's o'clock";

  var CORE_SET = Object.create(null);
  var CORE_LIST = [];
  var CORE_RANK = Object.create(null);

  (function initVocab() {
    var words = CORE_WORDS_STR.split(/\s+/);
    var i;
    for (i = 0; i < words.length; i += 1) {
      var w = words[i].toLowerCase();
      if (!w) continue;
      if (!CORE_SET[w]) {
        CORE_SET[w] = true;
        CORE_RANK[w] = CORE_LIST.length;
        CORE_LIST.push(w);
      }
    }
    var extras = EXTRA_FORMS.split(/\s+/);
    for (i = 0; i < extras.length; i += 1) {
      var ew = extras[i].toLowerCase();
      if (ew && !CORE_SET[ew]) {
        CORE_SET[ew] = true;
        CORE_RANK[ew] = CORE_LIST.length + 10000;
      }
    }
    var cont = CONTRACTIONS.split(/\s+/);
    for (i = 0; i < cont.length; i += 1) {
      var cw = cont[i].toLowerCase();
      if (cw) {
        CORE_SET[cw] = true;
        CORE_RANK[cw] = CORE_LIST.length + 10000;
      }
    }
  })();

  function normalizeApostrophe(str) {
    return String(str == null ? '' : str).replace(/\u2019/g, "'");
  }

  function cleanSurfaceWord(raw) {
    return normalizeApostrophe(raw)
      .trim()
      .replace(/^["'\u201C\u2018([{<\u2014\u2013.,;:!?…]+/, '')
      .replace(/["'\u201D\u2019)\]}>\u2014\u2013.,;:!?…]+$/, '');
  }

  function matchCase(original, suggestion) {
    var orig = String(original || '');
    var sug = String(suggestion || '');
    if (!orig || !sug) return sug;
    var lettersOnly = orig.replace(/[^A-Za-z]/g, '');
    if (lettersOnly.length >= 2 && lettersOnly === lettersOnly.toUpperCase()) {
      return sug.toUpperCase();
    }
    if (/^[A-Z]/.test(orig) && /^[a-z]/.test(sug)) {
      return sug.charAt(0).toUpperCase() + sug.slice(1);
    }
    return sug;
  }

  function hasBaseOrStem(low) {
    if (CORE_SET[low]) return true;
    // Possessive 's or s'
    if (/'s$/.test(low) && low.length > 2) {
      if (CORE_SET[low.slice(0, -2)]) return true;
    }
    // Simple inflections (-s, -es, -ies, -ed, -ied, -ing, -er, -est, -ly, -ment, -ness)
    if (low.length > 4 && /ies$/.test(low) && CORE_SET[low.slice(0, -3) + 'y']) return true;
    if (low.length > 4 && /ied$/.test(low) && CORE_SET[low.slice(0, -3) + 'y']) return true;
    if (low.length > 3 && /es$/.test(low) && CORE_SET[low.slice(0, -2)]) return true;
    if (low.length > 2 && /s$/.test(low) && CORE_SET[low.slice(0, -1)]) return true;
    if (low.length > 4 && /ed$/.test(low)) {
      var stemEd = low.slice(0, -2);
      if (CORE_SET[stemEd] || CORE_SET[stemEd + 'e']) return true;
      if (stemEd.length >= 3 && stemEd[stemEd.length - 1] === stemEd[stemEd.length - 2] && CORE_SET[stemEd.slice(0, -1)]) {
        return true;
      }
    }
    if (low.length > 5 && /ing$/.test(low)) {
      var stemIng = low.slice(0, -3);
      if (CORE_SET[stemIng] || CORE_SET[stemIng + 'e']) return true;
      if (stemIng.length >= 3 && stemIng[stemIng.length - 1] === stemIng[stemIng.length - 2] && CORE_SET[stemIng.slice(0, -1)]) {
        return true;
      }
    }
    if (low.length > 4 && /er$/.test(low)) {
      var stemEr = low.slice(0, -2);
      if (CORE_SET[stemEr] || CORE_SET[stemEr + 'e']) return true;
      if (stemEr.length > 3 && /i$/.test(stemEr) && CORE_SET[stemEr.slice(0, -1) + 'y']) return true;
    }
    if (low.length > 5 && /est$/.test(low)) {
      var stemEst = low.slice(0, -3);
      if (CORE_SET[stemEst] || CORE_SET[stemEst + 'e']) return true;
    }
    if (low.length > 4 && /ly$/.test(low)) {
      var stemLy = low.slice(0, -2);
      if (CORE_SET[stemLy] || CORE_SET[stemLy + 'e'] || CORE_SET[stemLy + 'le']) return true;
      if (/i$/.test(stemLy) && CORE_SET[stemLy.slice(0, -1) + 'y']) return true;
    }
    if (low.length > 5 && /ment$/.test(low) && CORE_SET[low.slice(0, -4)]) return true;
    if (low.length > 5 && /ness$/.test(low)) {
      var stemNess = low.slice(0, -4);
      if (CORE_SET[stemNess] || (/i$/.test(stemNess) && CORE_SET[stemNess.slice(0, -1) + 'y'])) return true;
    }
    if (low.length > 5 && /(able|ible)$/.test(low)) {
      var stemAb = low.slice(0, -4);
      if (CORE_SET[stemAb] || CORE_SET[stemAb + 'e']) return true;
    }
    // Common British <-> American spelling equivalents
    if (/ise$/.test(low) && CORE_SET[low.slice(0, -3) + 'ize']) return true;
    if (/ised$/.test(low) && CORE_SET[low.slice(0, -4) + 'ize']) return true;
    if (/ising$/.test(low) && CORE_SET[low.slice(0, -5) + 'ize']) return true;
    if (/our$/.test(low) && CORE_SET[low.slice(0, -3) + 'or']) return true;
    if (/ours$/.test(low) && CORE_SET[low.slice(0, -4) + 'or']) return true;
    if (/isation$/.test(low) && CORE_SET[low.slice(0, -7) + 'ization']) return true;
    return false;
  }

  function buildLookupSet(listOrMap) {
    var out = Object.create(null);
    if (!listOrMap) return out;
    if (Array.isArray(listOrMap)) {
      for (var i = 0; i < listOrMap.length; i += 1) {
        var item = cleanSurfaceWord(listOrMap[i]).toLowerCase();
        if (item) out[item] = true;
      }
    } else if (typeof listOrMap === 'object') {
      Object.keys(listOrMap).forEach(function (k) {
        if (listOrMap[k]) {
          var itemKey = cleanSurfaceWord(k).toLowerCase();
          if (itemKey) out[itemKey] = true;
        }
      });
    }
    return out;
  }

  function isKnownWord(word, opts) {
    var clean = cleanSurfaceWord(word);
    if (!clean || clean.length < 2) return true;
    if (/[^A-Za-z'\-]/.test(clean)) return true;

    var low = clean.toLowerCase();
    var o = opts || {};
    var customMap = buildLookupSet(o.customWords);
    var ignoredMap = buildLookupSet(o.ignoredWords);
    if (customMap[low] || ignoredMap[low]) return true;
    if (hasBaseOrStem(low)) return true;

    if (low.indexOf('-') !== -1) {
      var parts = low.split('-').filter(Boolean);
      if (parts.length >= 2 && parts.every(function (p) { return p.length >= 1 && (customMap[p] || ignoredMap[p] || hasBaseOrStem(p) || p.length === 1); })) {
        return true;
      }
    }
    return false;
  }

  function findSubstringFixSuggestions(low) {
    var results = [];
    for (var i = 0; i < SUBSTRING_FIXES.length; i += 1) {
      var bad = SUBSTRING_FIXES[i][0];
      var good = SUBSTRING_FIXES[i][1];
      if (low.indexOf(bad) !== -1) {
        var candidate = low.split(bad).join(good);
        if (candidate && candidate !== low && results.indexOf(candidate) === -1) {
          results.push(candidate);
        }
      }
    }
    return results;
  }

  function findEdit1Candidates(low, customMap) {
    var hits = Object.create(null);
    var letters = 'abcdefghijklmnopqrstuvwxyz';
    var n = low.length;
    var i;
    var j;

    function maybeAdd(cand, weight) {
      if (!cand || cand === low) return;
      if (CORE_SET[cand] || customMap[cand]) {
        var rank = customMap[cand] ? 0 : (CORE_RANK[cand] != null ? CORE_RANK[cand] : 9999);
        var score = weight + rank * 0.001;
        if (hits[cand] == null || score < hits[cand]) {
          hits[cand] = score;
        }
      }
    }

    // 1. Adjacent transpositions (highest intuitive priority)
    for (i = 0; i < n - 1; i += 1) {
      if (low[i] !== low[i + 1]) {
        maybeAdd(low.slice(0, i) + low[i + 1] + low[i] + low.slice(i + 2), 0.1);
      }
    }
    // 2. Single deletion (accidental double letter / extra char)
    for (i = 0; i < n; i += 1) {
      maybeAdd(low.slice(0, i) + low.slice(i + 1), 0.25);
    }
    // 3. Single insertion (dropped letter, e.g. missing double letter or omitted char)
    for (i = 0; i <= n; i += 1) {
      for (j = 0; j < letters.length; j += 1) {
        maybeAdd(low.slice(0, i) + letters[j] + low.slice(i), 0.35);
      }
    }
    // 4. Single substitution
    for (i = 0; i < n; i += 1) {
      for (j = 0; j < letters.length; j += 1) {
        if (letters[j] !== low[i]) {
          maybeAdd(low.slice(0, i) + letters[j] + low.slice(i + 1), 0.45);
        }
      }
    }

    return Object.keys(hits).sort(function (a, b) {
      return hits[a] - hits[b];
    });
  }

  function checkWord(word, opts) {
    var clean = cleanSurfaceWord(word);
    if (!clean || clean.length < 2) {
      return { word: clean, misspelled: false, suggestions: [] };
    }
    // Ignore numbers, underscores, URLs, emails, non-Latin tokens
    if (/[^A-Za-z'\-]/.test(clean)) {
      return { word: clean, misspelled: false, suggestions: [] };
    }
    // Ignore short uppercase acronyms (HTML, API, CORS, PDF, etc.)
    var lettersOnly = clean.replace(/[^A-Za-z]/g, '');
    if (lettersOnly.length <= 5 && lettersOnly === lettersOnly.toUpperCase()) {
      return { word: clean, misspelled: false, suggestions: [] };
    }

    var o = opts || {};
    var low = clean.toLowerCase();
    var customMap = buildLookupSet(o.customWords);
    var ignoredMap = buildLookupSet(o.ignoredWords);

    if (customMap[low] || ignoredMap[low]) {
      return { word: clean, misspelled: false, suggestions: [] };
    }

    var maxSugs = Math.max(1, Math.min(8, Number(o.maxSuggestions) || 5));
    var rawSugs = [];
    var seenSug = Object.create(null);

    function pushSuggestion(s) {
      var trimmed = String(s || '').trim();
      var key = trimmed.toLowerCase();
      if (!trimmed || key === low || seenSug[key]) return;
      seenSug[key] = true;
      rawSugs.push(matchCase(clean, trimmed));
    }

    if (Object.prototype.hasOwnProperty.call(COMMON_TYPOS, low)) {
      COMMON_TYPOS[low].forEach(pushSuggestion);
    }

    var subFixes = findSubstringFixSuggestions(low);
    subFixes.forEach(pushSuggestion);

    var hadExplicitRule = rawSugs.length > 0;
    if (hadExplicitRule) {
      return {
        word: clean,
        misspelled: true,
        suggestions: rawSugs.slice(0, maxSugs)
      };
    }

    if (isKnownWord(clean, o)) {
      return { word: clean, misspelled: false, suggestions: [] };
    }

    // Document recurring proper/domain term guard when not an explicit typo
    if (o.docWords && o.docWords[low] >= 2) {
      return { word: clean, misspelled: false, suggestions: [] };
    }

    // Skip capitalized proper nouns unless explicit typo rule matched or sentence-start flag allows
    var looksProperNoun = /^[A-Z][a-z]/.test(clean);
    if (looksProperNoun && !o.sentenceStart && !o.allowCapitalized) {
      return { word: clean, misspelled: false, suggestions: [] };
    }

    if (clean.length >= 3 && clean.length <= 28 && rawSugs.length < maxSugs) {
      var edit1 = findEdit1Candidates(low, customMap);
      for (var e = 0; e < edit1.length && rawSugs.length < maxSugs; e += 1) {
        pushSuggestion(edit1[e]);
      }
    }

    if (!rawSugs.length) {
      return { word: clean, misspelled: false, suggestions: [] };
    }

    return {
      word: clean,
      misspelled: true,
      suggestions: rawSugs.slice(0, maxSugs)
    };
  }

  function getSuggestions(word, opts) {
    return checkWord(word, opts).suggestions;
  }

  var api = {
    checkWord: checkWord,
    getSuggestions: getSuggestions,
    matchCase: matchCase,
    isKnownWord: isKnownWord
  };

  globalThis.WriteOnSpellcheck = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
