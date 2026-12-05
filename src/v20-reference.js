// Reviewed short reference cards based on V20 Core. The full rulebook is local-only.
const ChronicleReference = (() => {
  const aliases = {
    'vergesslicher geist':'forgetful mind','gedächtnis verändern':'forgetful mind','gedächtnis':'forgetful mind','beherrschung':'dominate',
    'verdunkelung':'obfuscate','unsichtbare präsenz':'unseen presence',
    'blutvorrat':'blood pool','blutpunkte':'blood','willenskraft':'willpower','raserei':'frenzy',
    'menschlichkeit':'humanity','patzer':'botch','ungeübt':'untrained','erfolgsgrade':'degree of success'
  };
  const clean = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const raw = [
  [
    "Dice pools and difficulty",
    "Checks",
    [
      254,
      255,
      257,
      258
    ],
    "A normal check uses d10s, usually Attribute + Ability. Difficulty normally starts at 6 and can range from 2 to 10. A die succeeds at or above difficulty. At least one net success normally achieves the action. Extra successes describe quality, not permission to resolve an unrelated objective.",
    [
      "roll",
      "attribute",
      "ability",
      "d10",
      "success",
      "difficulty"
    ]
  ],
  [
    "Failure, cancellation and botches",
    "Checks",
    [
      257,
      258
    ],
    "Each die showing 1 cancels one success on an ordinary check. If no die meets difficulty and at least one die shows 1, the roll botches. If 1s cancel all initial successes, the roll fails but does not botch. Use the declared stakes to interpret outcomes.",
    [
      "ones",
      "botch",
      "failure",
      "successes",
      "roll"
    ]
  ],
  [
    "Trait specialties",
    "Checks",
    [
      104
    ],
    "A character can choose a specialty for an Attribute or Ability rated 4 or more. If the specialty applies to the check, each die showing 10 counts as two successes. Do not apply an unrelated specialty.",
    [
      "specialty",
      "specialities",
      "ten",
      "10",
      "crafts"
    ]
  ],
  [
    "Automatic success and retrying",
    "Checks",
    [
      258,
      259
    ],
    "For eligible mundane tasks, a pool at least equal to difficulty can skip the roll for a marginal success. Never use this shortcut in combat or other stress. When the retry rule applies, raise the base difficulty by one for the second attempt, two for the third, and so on. The Storyteller can waive it.",
    [
      "automatic success",
      "retry",
      "trying it again",
      "mundane"
    ]
  ],
  [
    "Multiple actions",
    "Checks",
    [
      256
    ],
    "Declare the actions before rolling. Use the smallest of their normal pools as the single pool to divide among the actions. Apply applicable defensive and Celerity exceptions separately. ChronicleDesk does not automate that split.",
    [
      "multiple actions",
      "split pool",
      "actions"
    ]
  ],
  [
    "Extended actions",
    "Checks",
    [
      259,
      260,
      261
    ],
    "Set the total needed and the interval in advance. Add successes from the repeated rolls. A botch often wipes out progress and may end the attempt. The interval can be a turn, a night, or another period suited to the task. Record only the interval actually played.",
    [
      "extended",
      "accumulated successes",
      "interval"
    ]
  ],
  [
    "Resisted actions",
    "Checks",
    [
      260,
      261
    ],
    "Compare both parties’ successes and subtract the loser’s total from the winner’s. A tie yields no winning margin. In an extended opposed contest, the party ahead that interval adds only its margin toward the agreed target.",
    [
      "resisted",
      "opposed",
      "contest",
      "tie",
      "resisted extended"
    ]
  ],
  [
    "Willpower",
    "Resources",
    [
      128,
      129,
      274,
      275
    ],
    "Current Willpower is not the permanent rating. Declare one point before an eligible roll for one success that neither ones nor a botch can cancel, at most once per turn for this use. The Storyteller may bar this expenditure. Full recovery is normally at story end, not at every session. Recovery on rising and for goals or Nature are optional rulings.",
    [
      "willpower",
      "wp",
      "automatic success",
      "nature",
      "recovery"
    ]
  ],
  [
    "Blood pool and nightly upkeep",
    "Resources",
    [
      129,
      276,
      277,
      278
    ],
    "A vampire normally pays one blood point each night, even if they stay in the haven. Track current supply and generation-based capacity separately. The generation table limits normal spending per turn. Loading a save is not an in-world awakening.",
    [
      "blood pool",
      "bp",
      "vitae",
      "awakening",
      "blood spending",
      "generation"
    ]
  ],
  [
    "Generation and limits",
    "Resources",
    [
      122,
      278
    ],
    "Generation measures descent from Caine. The generation table sets permanent Trait limits, maximum BP and BP per turn. Table rows (generation: Trait max, BP max, BP per turn): 4: 9,50,10 / 5: 8,40,8 / 6: 7,30,6 / 7: 6,20,4 / 8: 5,15,3 / 9: 5,14,2 / 10: 5,13,1 / 11: 5,12,1 / 12: 5,11,1 / 13+: 5,10,1. Third generation has Trait max 10 and unknown BP limits. Humanity and Willpower have separate limits. Check ledger discrepancies before changing limits.",
    [
      "generation",
      "blood maximum",
      "trait maximum",
      "blood per turn",
      "blood pool",
      "blood cap",
      "generation table"
    ]
  ],
  [
    "Feeding and hunting",
    "Resources",
    [
      267,
      268,
      276,
      278
    ],
    "Use the hunting subsystem when the outcome is uncertain. A successful hunt establishes an opportunity, not an automatic BP award. Record only the established blood acquisition. Respect maximum BP. Apply relevant campaign rulings and morality separately.",
    [
      "hunting",
      "feeding",
      "blood",
      "vessel",
      "hunger"
    ]
  ],
  [
    "Health and wound penalties",
    "Health and morality",
    [
      290,
      291,
      292,
      293,
      294
    ],
    "The seven wound boxes progress from Bruised (0) through Hurt and Injured (−1), Wounded and Mauled (−2), Crippled (−5), then Incapacitated. Track bashing, lethal and aggravated separately, with the most severe damage marked first. Reflexive soak ignores wound penalties. Torpor and Final Death are distinct states.",
    [
      "health",
      "wound penalties",
      "damage",
      "healing",
      "soak"
    ]
  ],
  [
    "Blood bond",
    "Resources",
    [
      294,
      295,
      296
    ],
    "The usual full blood bond requires drinking the same vampire’s blood on three separate nights. Track the drinks separately and check exceptions. A bond is not proof of trust, affection or consent.",
    [
      "bond",
      "regnant",
      "thrall",
      "vitae",
      "ghoul"
    ]
  ],
  [
    "Humanity and degeneration",
    "Health and morality",
    [
      317,
      318,
      319,
      320
    ],
    "Warn before an act that could cause degeneration. For Humanity, the usual roll is Conscience at difficulty 8 with no Willpower expenditure. A success preserves Humanity. Failure loses one Humanity. A botch also loses one Conscience and incurs a Storyteller-chosen derangement. A Path may use different rules.",
    [
      "humanity",
      "conscience",
      "degeneration",
      "sin",
      "morality"
    ]
  ],
  [
    "Paths of Enlightenment",
    "Health and morality",
    [
      321,
      322,
      323
    ],
    "A Path has its own moral hierarchy and may use different Virtues. Use the character's established moral framework. Do not assume a Path or change it without an established choice and applicable rules.",
    [
      "path",
      "humanity",
      "virtues",
      "morality",
      "conviction",
      "instinct"
    ]
  ],
  [
    "The Beast",
    "Setting",
    [
      24,
      306,
      307,
      317
    ],
    "The Beast creates involuntary impulses. Apply only established mechanical effects. The player controls voluntary actions, dialogue and interpretations. Do not predetermine moral descent.",
    [
      "beast",
      "frenzy",
      "fear",
      "humanity",
      "hunger",
      "personal horror"
    ]
  ],
  [
    "Frenzy and Rötschreck",
    "Health and morality",
    [
      128,
      276,
      305,
      306,
      307
    ],
    "For frenzy resistance, roll Self-Control, capped by current blood, at the trigger’s difficulty. Five accumulated successes resist it. Fewer successes postpone it, while failure triggers frenzy. Instinct works differently. Rötschreck uses Courage and a separate set of triggers. One Willpower can buy one turn of control during frenzy, not end it.",
    [
      "frenzy",
      "rotschreck",
      "rötschreck",
      "self-control",
      "courage",
      "beast",
      "red fear",
      "beast resistance"
    ]
  ],
  [
    "Discipline powers",
    "Disciplines",
    [
      135,
      142,
      150,
      159,
      166,
      200,
      201
    ],
    "A Discipline rating is not a generic dice bonus. Identify the exact power and established rating. Check its cost, pool, difficulty, target, resistance and duration. Do not invent effects or prerequisites. Use the exact power source for active Discipline adjudication.",
    [
      "discipline",
      "power",
      "auspex",
      "celerity",
      "dominate",
      "presence",
      "fortitude",
      "potence"
    ]
  ],
  [
    "Auspex",
    "Disciplines",
    [
      142,
      143,
      144,
      145,
      146,
      147,
      148,
      149,
      150
    ],
    "Auspex provides supernatural perception through distinct powers. Identify the known power before use. Apply its stated range and conditions. Perception does not automatically reveal every fact or thought.",
    [
      "auspex",
      "heightened senses",
      "aura perception",
      "telepathy"
    ]
  ],
  [
    "Presence",
    "Disciplines",
    [
      201,
      202,
      203,
      204,
      205
    ],
    "Presence influences attention and emotion through distinct powers. Identify the known power and check resistance, duration and cost. Do not treat influence as universal obedience or genuine consent. Keep supernatural effects separate from ordinary relationships.",
    [
      "presence",
      "awe",
      "entrancement",
      "summon",
      "majesty"
    ]
  ],
  [
    "Dominate",
    "Disciplines",
    [
      159,
      160,
      161,
      162,
      163,
      164,
      165,
      166
    ],
    "Check the specific power and the subject’s ability to receive it. Typical use requires the subject’s attention and eye contact. A vampire cannot Dominate a vampire of lower numerical Generation. Current Willpower is the difficulty for some powers, not all. Use the exact power rather than replacing it with a social check.",
    [
      "dominate",
      "command",
      "mesmerize",
      "forgetful mind",
      "generation"
    ]
  ],
  [
    "Celerity",
    "Disciplines",
    [
      150,
      151,
      279
    ],
    "Each unused Celerity dot adds one die to applicable Dexterity checks. Unused dots also add to initiative. Declare extra actions at turn start. Spend 1 BP per extra action, up to the Celerity rating. This expenditure can exceed the normal generation cap. Remove the allocated dots from Dexterity bonuses that turn. Extra actions are physical and occur at turn end. They use full pools and cannot split further. The desk automates passive dice only.",
    [
      "celerity",
      "dexterity",
      "initiative",
      "extra actions"
    ]
  ],
  [
    "Kindred, kine and the Embrace",
    "Setting",
    [
      24,
      25,
      26,
      40,
      41
    ],
    "Kindred are vampires. Kine are mortals. The Embrace creates a childe from a sire. Keep clan, sect, generation, age and individual morality distinct.",
    [
      "kindred",
      "kine",
      "embrace",
      "sire",
      "childe",
      "vitae",
      "vampire"
    ]
  ],
  [
    "Domain and hospitality",
    "Setting",
    [
      30,
      31,
      32,
      46,
      47
    ],
    "Domains are territories claimed by local authorities. Access, hospitality and hunting rights depend on local rules and arrangements. Retrieve the established chronicle's permissions. Do not infer Glasgow authority from general setting guidance.",
    [
      "domain",
      "territory",
      "haven",
      "city",
      "hunting rights"
    ]
  ],
  [
    "The Six Traditions",
    "Setting",
    [
      30,
      31,
      32,
      47
    ],
    "The Traditions cover the Masquerade, Domain, Progeny, Accounting, Hospitality and Destruction. Local authorities interpret and enforce them. Check the applicable local policy before applying consequences.",
    [
      "traditions",
      "masquerade",
      "domain",
      "progeny",
      "accounting",
      "hospitality",
      "destruction"
    ]
  ],
  [
    "Camarilla and court",
    "Setting",
    [
      46,
      47,
      32,
      33,
      34
    ],
    "The Camarilla prioritizes the Masquerade and the Traditions. Local Princes, Primogen and other offices have distinct authority and obligations. Favors and debts affect influence. Verify local officeholders and political conditions.",
    [
      "camarilla",
      "ivory tower",
      "prince",
      "primogen",
      "court",
      "harpy",
      "boon",
      "prestation"
    ]
  ],
  [
    "Anarch Movement",
    "Setting",
    [
      52,
      53
    ],
    "Anarchs challenge elder hierarchy. Groups differ in their methods, goals and local authority. Do not assume a particular city's political arrangement applies elsewhere.",
    [
      "anarch",
      "baron",
      "sect",
      "elder",
      "egalitarian"
    ]
  ],
  [
    "Sabbat",
    "Setting",
    [
      48,
      49,
      50,
      51
    ],
    "The Sabbat rejects Camarilla authority and maintains its own rites and beliefs. Members and packs differ. Its existence does not establish a local Sabbat plot.",
    [
      "sabbat",
      "sword of caine",
      "sect",
      "pack",
      "path"
    ]
  ],
  [
    "Clans and character identity",
    "Setting",
    [
      45,
      54,
      55,
      56,
      57
    ],
    "Clans have customary Disciplines, weaknesses and cultural tendencies. These do not determine an individual's personality or abilities. Verify actual traits, relationships and goals from campaign records.",
    [
      "clan",
      "toreador",
      "ventrue",
      "brujah",
      "nosferatu",
      "tremere",
      "gangrel",
      "malkavian"
    ]
  ],
  [
    "Storytelling expectations",
    "Setting",
    [
      353,
      354,
      355,
      356
    ],
    "Prepare situations and portray independent NPCs. Apply consequences to established choices and events. Preserve quiet scenes and player agency. Setting conventions do not determine compulsory outcomes.",
    [
      "storytelling",
      "mood",
      "theme",
      "agency",
      "chronicle",
      "scene",
      "personal horror"
    ]
  ],
  [
    "Court offices and Elysium",
    "Setting",
    [
      32,
      33,
      34,
      35,
      41
    ],
    "Court offices have distinct duties and competing interests. Elysium provides an institution for Kindred society. It does not guarantee universal safety or trust. Check local rules and officeholders.",
    [
      "prince",
      "primogen",
      "harpy",
      "sheriff",
      "keeper",
      "elysium",
      "court"
    ]
  ],
  [
    "Ghouls and vitae",
    "Setting",
    [
      504,
      505,
      506,
      507
    ],
    "Ghouls are living beings sustained by vampiric vitae. Ghouldom is not the Embrace. Apply the specific benefits, dependency and blood-bond rules. Verify actual exposures and individual agency.",
    [
      "ghoul",
      "ghouling",
      "mortal",
      "vitae",
      "blood bond"
    ]
  ],
  [
    "Torpor and final death",
    "Health and morality",
    [
      290,
      291,
      292,
      293,
      294
    ],
    "Torpor is a state of dormancy distinct from final death. Wound overflow and blood state determine applicable consequences. Use the precise damage and recovery rules. The desk requires separate review for these outcomes.",
    [
      "torpor",
      "final death",
      "health",
      "incapacitated"
    ]
  ],
  [
    "Experience and advancement",
    "Resources",
    [
      130,
      131,
      132,
      133,
      134
    ],
    "New Ability 3 XP, new Discipline 10, new Necromancy or Thaumaturgy path 7. Existing costs use the current rating: Attribute ×4, Ability ×2, clan Discipline ×5, out-of-clan ×7, Caitiff Discipline ×6, secondary path ×4, Virtue and Humanity/Path ×2, Willpower ×1. Raising a Virtue with XP does not retroactively raise derived traits.",
    [
      "xp",
      "experience",
      "trait purchase",
      "advancement",
      "experience costs",
      "training"
    ]
  ],
  [
    "Assamite clan reference",
    "Clans",
    [
      56,
      57
    ],
    "Clan Disciplines: Celerity, Obfuscate, Quietus. Under the core blood curse, each BP of Kindred vitae causes one unsoakable lethal health level. Diablerie has separate curse rules. The core profile also includes a tithe. Check variant bloodlines and applicable curse status.",
    [
      "assamite",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Brujah clan reference",
    "Clans",
    [
      58,
      59
    ],
    "Clan Disciplines: Celerity, Potence, Presence. Frenzy resistance or guidance difficulty increases by 2. The clan weakness restricts WP use to avoid frenzy. Check the exact exception for ending frenzy.",
    [
      "brujah",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Followers of Set clan reference",
    "Clans",
    [
      60,
      61
    ],
    "Clan Disciplines: Obfuscate, Presence, Serpentis. Add two health levels to sunlight damage. Subtract one die from action pools in bright light. Verify actual light conditions.",
    [
      "followers of set",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Gangrel clan reference",
    "Clans",
    [
      62,
      63
    ],
    "Clan Disciplines: Animalism, Fortitude, Protean. Frenzy produces an animal feature or behavior. Features can become permanent. Review the actual result with the player.",
    [
      "gangrel",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Giovanni clan reference",
    "Clans",
    [
      64,
      65
    ],
    "Clan Disciplines: Dominate, Necromancy, Potence. The core clan weakness makes the Kiss painful for mortal vessels. The game applies twice the ordinary Kiss damage. Verify the applicable feeding rule and outcome.",
    [
      "giovanni",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Lasombra clan reference",
    "Clans",
    [
      66,
      67
    ],
    "Clan Disciplines: Dominate, Obtenebration, Potence. Lasombra have no reflection. Verify the individual character's known powers and curse.",
    [
      "lasombra",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Malkavian clan reference",
    "Clans",
    [
      68,
      69
    ],
    "Clan Disciplines: Auspex, Dementation, Obfuscate. The core clan weakness imposes a permanent derangement. Do not infer an individual's symptoms or actions.",
    [
      "malkavian",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Nosferatu clan reference",
    "Clans",
    [
      70,
      71
    ],
    "Clan Disciplines: Animalism, Obfuscate, Potence. Core clan weakness sets Appearance to zero. Verify applicable exceptions and actual character traits.",
    [
      "nosferatu",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Ravnos clan reference",
    "Clans",
    [
      72,
      73
    ],
    "Clan Disciplines: Animalism, Chimerstry, Fortitude. The clan weakness requires a difficulty 6 Self-Control or Instincts check when the established vice becomes relevant. Check the individual's established vice.",
    [
      "ravnos",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Toreador clan reference",
    "Clans",
    [
      74,
      75
    ],
    "Clan Disciplines: Auspex, Celerity, Presence. A truly remarkable experience can trigger a difficulty 6 Self-Control or Instincts check. Failure causes captivation for the scene while the stimulus remains. The vampire can continue to engage with or comment on the stimulus. Check the exact consequences. Do not apply the weakness to every attractive object.",
    [
      "toreador",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Tremere clan reference",
    "Clans",
    [
      76,
      77
    ],
    "Clan Disciplines: Auspex, Dominate, Thaumaturgy. The core clan weakness accelerates blood bonding. The first drink counts as two. Two separate drinks can establish a full bond. Check actual exposures.",
    [
      "tremere",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Tzimisce clan reference",
    "Clans",
    [
      78,
      79
    ],
    "Clan Disciplines: Animalism, Auspex, Vicissitude. Rest near at least two handfuls of established native soil. Each night without it halves dice pools cumulatively to a minimum of one die. A full day of proper rest removes the penalty.",
    [
      "tzimisce",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Ventrue clan reference",
    "Clans",
    [
      80,
      81
    ],
    "Clan Disciplines: Dominate, Fortitude, Presence. The clan weakness restricts which mortal blood provides BP. Establish the individual preference. Kindred blood is exempt from this restriction.",
    [
      "ventrue",
      "clan",
      "weakness",
      "disciplines",
      "culture"
    ]
  ],
  [
    "Physical attribute blood enhancement",
    "Resources",
    [
      276,
      277,
      278
    ],
    "Spend 1 BP per additional physical Attribute dot. Declare the boost at turn start. Respect the total BP turn limit. Scene-duration increases are limited to one dot above the generation maximum. Extra dots last three turns after blood spending stops. Absolute maximum is 10. No WP or Potence activation is required. The desk supports scene-duration boosts only.",
    [
      "blood",
      "boost",
      "strength",
      "dexterity",
      "stamina",
      "physical attribute",
      "blood enhancement"
    ]
  ],
  [
    "Initiative",
    "Combat",
    [
      279,
      280
    ],
    "Roll one d10 per actor. Add Dexterity + Wits + unused Celerity. Subtract wound penalties. Higher total acts first. Higher rating breaks a tied total. Equal totals and ratings act simultaneously. Declare actions in reverse order. The desk records initiative, not complete combat action economy.",
    [
      "initiative",
      "combat",
      "dexterity",
      "wits",
      "celerity"
    ]
  ],
  [
    "Potence",
    "Disciplines",
    [
      200
    ],
    "Every Potence dot normally adds one die to applicable Strength rolls. Spending one blood point turns those dice into automatic successes for the turn. In melee and brawling, apply Potence successes to damage, not the attack check. A blood boost to an Attribute is a separate mechanic.",
    [
      "potence",
      "strength",
      "automatic successes",
      "physical discipline"
    ]
  ],
  [
    "Fortitude and soak",
    "Disciplines",
    [
      166,
      167,
      281,
      282,
      293,
      294
    ],
    "Normal vampire soak uses Stamina plus Fortitude. Aggravated damage uses Fortitude alone, subject to the source of the damage. Typical soak is difficulty 6. Wound penalties do not reduce reflexive soak. After soak, halve vampire bashing damage and round down.",
    [
      "fortitude",
      "soak",
      "stamina",
      "bashing",
      "aggravated"
    ]
  ],
  [
    "Blood healing and recovery",
    "Health and morality",
    [
      276,
      277,
      293,
      294
    ],
    "Bashing and lethal heal at one blood point per level. Rest or remain relatively inactive for ordinary healing. Respect the per-turn spending cap. Aggravated healing requires a full day of rest and five blood for one level. Additional levels that day cost five blood plus one Willpower each.",
    [
      "healing",
      "recover wounds",
      "blood healing",
      "heal"
    ]
  ],
  [
    "Auspex 1: Heightened Senses",
    "Disciplines",
    [
      142,
      143
    ],
    "Reflexive activation needs no roll or resource. When applicable, broad heightened senses can reduce the difficulty by the Auspex rating. Selectively heightening one sense instead gives a one-point difficulty reduction for it and makes distraction easier. Heightened Senses does not grant sight in total darkness.",
    [
      "auspex-heightened-senses",
      "Auspex 1: Heightened Senses",
      "heightened",
      "senses"
    ]
  ],
  [
    "Auspex 2: Aura Perception",
    "Disciplines",
    [
      143,
      144
    ],
    "Observe the subject for a few seconds. Roll Perception + Empathy at difficulty 8. Successes determine the detail of the aura reading. Failure gives no clear impression. A botch gives an erroneous interpretation. This power does not reliably detect lies. Read the aura table for exact detail and color meanings.",
    [
      "auspex-aura-perception",
      "Auspex 2: Aura Perception",
      "aura",
      "perception"
    ]
  ],
  [
    "Presence 1: Awe",
    "Disciplines",
    [
      201,
      202
    ],
    "Spend one blood and roll Charisma + Performance at difficulty 7. By successes, it reaches 1, 2, 6, 20, or everyone nearby at 5+. Lower-Willpower people are affected first if capped. Affected characters can spend Willpower to resist for each scene in the area. Spending in total as much Willpower as the caster rolled successes ends the effect for that character for the night.",
    [
      "presence-awe",
      "Presence 1: Awe",
      "awe"
    ]
  ],
  [
    "Presence 2: Dread Gaze",
    "Disciplines",
    [
      202,
      203
    ],
    "Roll Charisma + Intimidation at difficulty target Wits + Courage. Three or more successes prompt flight, and each success removes one action die next turn. Extended use can accumulate successes but a failure resets that attempt. On a botch the target is immune to this vampire’s Presence for the rest of the story.",
    [
      "presence-dread-gaze",
      "Presence 2: Dread Gaze",
      "dread",
      "gaze"
    ]
  ],
  [
    "Dominate 1: Command",
    "Disciplines",
    [
      160,
      161
    ],
    "Use Manipulation + Intimidation against the subject’s current Willpower. The single-word order must be understood and cannot demand direct harm. More successes can improve the vigor or duration. Check eye contact and the target’s Generation.",
    [
      "dominate-command",
      "Dominate 1: Command",
      "command"
    ]
  ],
  [
    "Dominate 2: Mesmerize",
    "Disciplines",
    [
      160,
      161
    ],
    "Check eye contact, comprehension, concentration and generation eligibility. Roll Manipulation + Leadership. Difficulty equals target current WP. One or two successes support familiar directives. Three or four allow more demanding directives within the rule's limits. Five or more allow broader fictional directives. No order can directly harm the subject or violate innate Nature. Read the rule for existing suggestions and activation conditions.",
    [
      "dominate-mesmerize",
      "Dominate 2: Mesmerize",
      "mesmerize"
    ]
  ],
  [
    "Dominate 3: The Forgetful Mind",
    "Disciplines",
    [
      161,
      162
    ],
    "With attention, valid eye contact and verbal interaction, roll Wits + Subterfuge against the target’s current Willpower. The base power lists no resource cost. One success removes one memory for a day, two erase without rewriting, three allow minor edits, four affect a scene, and five allow rewriting whole periods. Detecting or restoring an edit requires at least the original user’s Dominate rating and more successes on Wits + Empathy against that user’s permanent Willpower.",
    [
      "dominate-forgetful-mind",
      "forgetful mind",
      "dominate 3",
      "memory alteration"
    ]
  ],
  [
    "Untrained Abilities",
    "Checks",
    [
      108,
      112,
      115
    ],
    "With no Talent, roll the Attribute without an extra penalty. With no Skill, raise difficulty by one. A normally required Knowledge cannot simply be attempted without the relevant training. Apply specific rules that explicitly allow a different default.",
    [
      "untrained",
      "talent",
      "skill",
      "knowledge",
      "zero dots",
      "ungeübt"
    ]
  ],
  [
    "Obfuscate",
    "Disciplines",
    [
      192,
      193
    ],
    "Obfuscate alters observers’ awareness rather than physically erasing the vampire. Cameras still record the vampire. An observer watching live may be affected. Use the chosen power’s visibility and breaking conditions, plus the Auspex interaction when applicable.",
    [
      "obfuscate",
      "verdunkelung",
      "camera",
      "auspex"
    ]
  ],
  [
    "Obfuscate 1: Cloak of Shadows",
    "Disciplines",
    [
      192,
      193
    ],
    "No roll under the normal conditions: stay still, silent, under cover and out of direct light. Movement, attacking, direct lighting or persistent scrutiny can expose the vampire. Check heightened supernatural perception separately.",
    [
      "cloak of shadows",
      "obfuscate 1",
      "cover"
    ]
  ],
  [
    "Obfuscate 2: Unseen Presence",
    "Disciplines",
    [
      193
    ],
    "Ordinary concealed movement needs no roll. A revealing action can require Wits + Stealth at a situation-dependent difficulty and sometimes a minimum success count. A blatant reveal breaks the effect. Do not substitute Dexterity + Stealth solely because the Discipline was named.",
    [
      "unseen presence",
      "unsichtbare präsenz",
      "obfuscate 2",
      "wits stealth"
    ]
  ],
  [
    "Obfuscate 4: Vanish from the Mind’s Eye",
    "Disciplines",
    [
      194,
      195
    ],
    "Roll Charisma + Stealth at the highest observer Wits + Alertness. One to three successes only blur the vampire, while four or more conceal them fully. Resolve witness memory and reactions using the separate conditions in the power.",
    [
      "vanish from the mind",
      "obfuscate 4"
    ]
  ],
  [
    "Character creation and freebie points",
    "Character creation",
    [
      86,
      87,
      88,
      89,
      90,
      91,
      92,
      93,
      94
    ],
    "Core neonate allocations are Attributes 7/5/3 above the baseline, Abilities 13/9/5 (no Ability above 3 before freebies), Disciplines 3, Backgrounds 5 and Virtues 7 above their baseline. Start with 15 freebie points. Default Willpower is Courage, Humanity is Conscience plus Self-Control. Alternate paths and campaign starts may differ.",
    [
      "character creation",
      "charaktererschaffung",
      "freebies",
      "starting dots"
    ]
  ],
  [
    "Success quality by number of successes",
    "Checks",
    [
      257,
      258
    ],
    "The general V20 scale treats one success as marginal, two as moderate, three as complete, four as exceptional, and five or more as phenomenal. A power or subsystem may define its own thresholds. ChronicleDesk’s scenario bands for narration do not replace those thresholds.",
    [
      "sliding scale",
      "successes",
      "degree of success",
      "erfolgsgrade"
    ]
  ]
];
  const asRange = pages => {
    const ordered = [...new Set(pages)].sort((a,b)=>a-b);
    const out=[];
    let first=ordered[0],last=first;
    for(const n of ordered.slice(1)) {
      if(n===last+1)last=n;
      else {out.push(first===last?String(first):first+'–'+last);first=last=n;}
    }
    out.push(first===last?String(first):first+'–'+last);
    return out.join(', ');
  };
  const cards = raw.map(([title,group,pages,summary,tags])=>Object.freeze([group,title,asRange(pages.map(n=>n-8)),summary,tags.join(' '),asRange(pages)]));
  const stop = new Set('v20 der die das mit und in was wie kann the what how can does of for a'.split(' '));
  function search(query) {
    let source=' '+clean(String(query??''))+' ';
    for(const [from,to] of Object.entries(aliases)) source=source.replaceAll(' '+clean(from)+' ',' '+to+' ');
    const words=source.trim().split(/\s+/).filter(w=>w&&!stop.has(w));
    if(!words.length)return cards;
    const phrase=words.join(' ');
    return cards.map(c=>{
      const title=clean(c[1]),tags=clean(c[4]),all=clean(c.join(' '));
      const tokens=new Set(all.split(' '));
      const matched=words.filter(w=>tokens.has(w));
      return {c,matched:matched.length,rank:(title.includes(phrase)?25:0)+(tags.includes(phrase)?15:0)+matched.reduce((n,w)=>n+1+(title.includes(w)?5:0)+(tags.includes(w)?3:0),0)};
    }).filter(row=>row.matched===words.length).sort((a,b)=>b.rank-a.rank).map(x=>x.c);
  }
  return Object.freeze({ search });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleReference;
