// Short offline reference cards, adapted from the Godot almanac; pages count the PDF cover as page 1.
const ChronicleReference = (() => {
  const cards = [
  [
    "Checks",
    "Dice pools and difficulty",
    "254-257",
    "Build the pool from the agreed traits. A die succeeds at or above the chosen difficulty. Roll only when the outcome matters and is uncertain.",
    "roll dice pool attribute ability d10"
  ],
  [
    "Checks",
    "Ones, failures and botches",
    "257-258",
    "On an ordinary roll, each one cancels a rolled success. If there are no rolled successes and at least one one, the roll botches. If ones cancel every rolled success, it is a failure, not a botch.",
    "ones botches cancellation"
  ],
  [
    "Checks",
    "Specialties",
    "104",
    "When a relevant specialty applies to a qualifying trait, each ten is worth two successes. The Storyteller decides whether the specialty applies; a high trait rating alone does not make it automatic.",
    "specialty 10 tens"
  ],
  [
    "Checks",
    "Repeated, opposed and extended checks",
    "258-260",
    "A failed retry can increase difficulty. In an ordinary opposed check, compare net successes and use the winning margin. Extended checks require an agreed interval and target; a botch can affect accumulated progress.",
    "retry resisted roll opposed contest interval"
  ],
  [
    "Resources",
    "Willpower",
    "128-129, 274-276",
    "Current and permanent Willpower are different values. On an eligible check, declare one point before rolling to gain one success that ones cannot cancel. Do not spend more than one point per turn for this option. Not all checks allow it.",
    "wp spend resistance recovery"
  ],
  [
    "Resources",
    "Blood, generation and rising",
    "129, 276-278",
    "Keep current blood and capacity separate. Rising for a new night normally costs one blood point. Generation determines capacity and per-turn spending. Opening or restoring a chronicle never implies rising.",
    "bp vitae awakening generation cap"
  ],
  [
    "Resources",
    "Physical enhancement",
    "276-278",
    "The normal cost is one blood point per physical trait dot gained. Use the generation-based per-turn limit and check the duration and ceiling. This is separate from Willpower and Potence.",
    "boost strength dexterity stamina bp"
  ],
  [
    "Resources",
    "Experience",
    "131-133",
    "Starting a new Ability normally costs three XP. Raising an existing Ability normally costs twice its current rating; raising an Attribute costs four times its current rating. Other traits have separate costs and may require review.",
    "xp training advancement cost"
  ],
  [
    "Health and morality",
    "Health, damage and soak",
    "290-294",
    "Distinguish bashing, lethal and aggravated damage. Check what the target may soak and apply the appropriate wound penalty. Healing costs and timing depend on the damage type.",
    "wounds injuries health armor combat"
  ],
  [
    "Health and morality",
    "Degeneration and Humanity",
    "317-320",
    "Determine whether an established act calls for a degeneration check under the character’s current Humanity or Path before changing the rating. Use the relevant Virtue and track consequences separately.",
    "morality conscience humanity path"
  ],
  [
    "Health and morality",
    "Frenzy and Red Fear",
    "128, 276, 306-307",
    "Check the specific trigger and ruling before calling a resistance roll. Frenzy and fear use different Virtues and have distinct effects. Do not infer either from ordinary dice failure.",
    "rotschreck self-control courage fear fire"
  ],
  [
    "Disciplines",
    "Dominate: Forgetful Mind",
    "161-162",
    "This power alters memories, not aging. Verify eye contact, verbal interaction and target eligibility. Use Wits + Subterfuge against the target’s current Willpower; check the rule’s success thresholds and restoration conditions.",
    "dominate 3 memory alteration"
  ],
  [
    "Disciplines",
    "Presence: Awe",
    "201-202",
    "Awe normally costs one blood point and uses Charisma + Performance at difficulty 7. Check the effect’s target limits and how an affected character can resist.",
    "presence 1 awe audience"
  ]
].map(Object.freeze);
  function search(query) {
    const words = String(query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    return cards.filter(card => {
      const text = card.join(' ').toLowerCase();
      return words.every(word => text.includes(word));
    });
  }
  return Object.freeze({ search });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleReference;
