// Scenario-independent checks on Storyteller prose. They find what a reply claims, not what a scenario contains:
// a scene log maps these claims to its own events, and any private guide gets the same disclosure guard.
const NarrationAudit = (() => {
  'use strict';
  // Dialogue in double quotes, typographic quotes, or single quotes that start and end at a word boundary.
  // An apostrophe inside a word ("It's", "I'll") does not end single-quoted dialogue.
  const speech = /"[^"\n]*"|“[^”\n]*”|„[^“\n]*“|(?<![\p{L}\p{N}])'(?:[^'\n]|'(?=\p{L}))*?'(?![\p{L}\p{N}])|‘(?:[^’\n]|’(?=\p{L}))*?’(?![\p{L}])/gu;
  const narration = text => String(text ?? '').replace(speech,' ');
  const dialogue = text => [...String(text ?? '').matchAll(speech)].map(match=>match[0]).join(' ');
  const sentences = text => String(text ?? '').toLowerCase().split(/(?<=[.!?;])\s+|\n+/u).map(s=>s.trim()).filter(Boolean);
  // A sentence that denies, delays or imagines the change does not claim it happened.
  const unreal = /\b(?:not|never|no one|nobody|cannot|can't|can not|won't|wouldn't|doesn't|don't|didn't|isn't|aren't|wasn't|refuses?|refused|instead|if|unless|would|could|might|may|should|until|before|once|yet|still (?:locked|shut|closed)|remains? (?:locked|shut|closed)|stays? (?:locked|shut|closed)|nicht|kein\w*|wenn|falls|noch nicht)\b/u;
  const real = list => list.filter(s => !unreal.test(s));

  // Something that opens: a door, cage, gate, hatch or lock. The noun is returned so a scene can tell which one.
  const barrier = '(?:fire door|steel door|security door|door|doorway|gate|cage|hatch|shutter|lock|bolt|latch|t.r|tor|gitter)';
  const opening = new RegExp('\\b(' + barrier + ')s?\\b[^.!?]{0,45}?\\b(?:opens?|opened|swings? (?:open|wide)|slides? (?:back|open|aside)|sliding (?:back|open)|unlocks?|unlocked|clicks? open|groans? open|creaks? open|cracks? open|gives way|yields|stands? open|is (?:now )?open|unbolts?|is unlocked|begins? to (?:open|swing|groan|creak|slide)|.ffnet sich|geht auf|springt auf)', 'u');
  const opener = new RegExp('\\b(?:opens?|opened|unlocks?|unlocked|unbolts?|holds? open|props? open|.ffnet|schlie.t auf)\\b[^.!?]{0,30}?\\b(' + barrier + ')s?\\b', 'u');
  const admitted = /\b(?:buzz(?:es|ed)?|lets?|waves?|waved|ushers?|ushered|admits?|admitted)\s+(?:you|eden)\s+(?:in|inside|through)\b/u;
  function opened(text) {
    const hits = [];
    for (const s of real(sentences(narration(text)))) {
      const a = opening.exec(s) ?? opener.exec(s);
      if (a) hits.push(a[1]);
      else if (admitted.test(s)) hits.push('door');
    }
    return hits;
  }

  // An object passing to the player character, in narration or as an NPC's spoken handover.
  const giveVerb = '(?:hands?|handing|gives?|giving|passes?|passing|slides?|sliding|tosses?|tossing|presses?|pressing|holds? out|holding out|produces?|producing|reich\\w*|gibt|.berreicht)';
  const takeVerb = '(?:you (?:take|took|pocket|pocketed|receive|received|now (?:have|hold|carry))|(?:eden|you) (?:takes|pockets|receives))';
  const handover = new RegExp('\\b(?:' + giveVerb + '|' + takeVerb + ')\\b([^.!?]{0,70})', 'u');
  function handed(text) {
    const out = [];
    for (const s of real(sentences(narration(text)))) {
      const m = handover.exec(s);
      if (m) out.push(m[0]);
    }
    // Spoken handovers are offers until the narration shows them; record only explicit grants of permission.
    // "If you need them, you have my permission" still grants it; only a denial does not.
    for (const s of sentences(dialogue(text)).filter(s => !/\b(?:not|never|don't|can't|cannot|won't|nicht|kein\w*)\b/u.test(s)))
      if (/\b(?:you have my permission|you(?:'re| are) (?:cleared|allowed|free) to (?:go|enter|take)|here(?:'s| is| are) the (?:key|keys|pass|code)|take (?:the|this|my) (?:key|keys|pass|badge)|du darfst)\b/u.test(s)) out.push(s);
    return out;
  }
  // Showing or producing an object is not a transfer; giving it to someone or taking it is.
  const strong = new RegExp('^(?:(?:hands?|handing|gives?|giving|passes?|passing|slides?|sliding|tosses?|tossing|presses?|pressing|reich\\w*|gibt|.berreicht)\\b[^.!?]{0,30}\\b(?:you|eden|over|across|dir|ihr)\\b|' + takeVerb + ')', 'u');
  const strongHandover = span => strong.test(String(span).trim());
  // Keys, passes and permissions change what a character can reach. A tracked scene has to record them.
  const accessItem = /\b(?:keys?|keycard|key card|pass(?:es|card)?|badge|access card|code|combination|permission|clearance|schl.ssel|erlaubnis)\b/u;
  // The verb itself ("passes", "hands") is not the item; test only what follows it.
  const lead = new RegExp('^(?:' + giveVerb + '|' + takeVerb + ')\\s*', 'u');
  // A grant needs a recipient: "hands you a key", "takes the pass from Nessa". Producing or using one's own key is not one.
  const recipient = /^(?:(?:hands?|handing|gives?|giving|passes?|passing|slides?|sliding|tosses?|tossing|presses?|pressing|holds? out|holding out|produces?|producing|reich\w*|gibt|.berreicht)\b[^.!?]{0,40}\b(?:you|eden|dir|ihr)\b(?!r)|.*\bfrom (?!your\b|his own|her own)[\p{L}]+)/u;
  const grants = span => accessItem.test(String(span).replace(lead,'')) && (recipient.test(String(span).trim()) || !lead.test(String(span)));
  const grantsAccess = text => handed(text).filter(grants);

  // Private guide disclosure. A guide's future, schedules and branches stay hidden unless play reached them.
  const minuteOf = hhmm => { const [h,m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const schedule = /\b(?:(?:is|are|was|were)\s+)?(?:scheduled|due|expected|set|supposed|planned)\s+to\s+(?:arrive|appear|come|show|return|be here|turn up)\b|\b(?:will not|won't|doesn't|does not|isn't|is not|aren't)\s+(?:arrive|appear|come|show up|be here|due)\b[^.!?]{0,25}\buntil\b|\bwill\s+(?:arrive|appear|show up|turn up)\s+(?:at|by|around)\b|\b(?:kommt|erscheint)\s+(?:erst\s+)?um\b/u;
  const dependsOn = /\b(?:depends (?:entirely |only |mostly )?on (?:what|whether|which|how|the (?:actions?|choices?|decisions?))|the (?:possible|different|potential) (?:endings?|outcomes?|results?)|how (?:it|this|the (?:story|scene|scenario)) ends|h.ngt (?:ganz )?davon ab)\b/u;
  const branch = /\b(?:if|should|once) (?:you|eden|the player)\b[^.!?]{2,140}\b(?:will|would|'ll|stays?|goes|go with|ends?|gets?|is (?:moved|lost|sold|published|kept)|wird|bleibt)\b/gu;
  // readOnly: an OOC or question turn. now: scene clock in minutes, when the scene has one.
  // publicText: what the player has already seen (journal, action, public state).
  function disclosure(text, {readOnly = false, now = null, publicText = ''} = {}) {
    const said = narration(text).toLowerCase();
    if (schedule.test(said)) return 'it reveals when someone is due to arrive';
    if (Number.isInteger(now)) {
      const seen = String(publicText);
      const future = [...said.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/gu)].map(m=>m[0].padStart(5,'0'))
        .find(t => minuteOf(t) > now && !seen.includes(t) && !seen.includes(t.replace(/^0/u,'')));
      if (future) return 'it names a future time (' + future + ') that play has not reached';
    }
    if (readOnly) {
      if (dependsOn.test(said)) return 'it lists how the scenario could turn out';
      if ((said.match(branch) ?? []).length >= 2) return 'it lists what would happen on different choices';
    }
    return '';
  }
  const ooc = /^\s*(?:ooc|out[- ]of[- ]character|meta)\s*[:,-]/iu;
  const readOnlyAction = action => ooc.test(String(action ?? '')) || /\?\s*$/u.test(String(action ?? '').trim());
  // Only questions, no declared action: "Can I climb over it?", "Is the gate locked? How high is it?".
  // Quoted speech is something the character says aloud, so it counts as an action.
  function questionOnly(action) {
    const text = String(action ?? '').trim();
    if (ooc.test(text)) return true;
    if (/"[^"\n]*"|“[^”\n]*”|„[^“”\n]*[“”]|«[^»\n]*»/u.test(text)) return false;
    const parts = text.split(/(?<=[.!?…])\s+|\n+/u).map(part => part.trim()).filter(Boolean);
    return parts.length > 0 && parts.every(part => /\?[)"'”»]*$/u.test(part));
  }
  const german = action => /[äöüß]|\b(?:ich|kann|komme|ist|und|wie|was|nicht|über|darüber|hoch)\b/iu.test(String(action ?? ''));
  // The model wanted to roll for a question: tell the player what a try would take and let them decide.
  function checkOffer(roll, action, language) {
    const traits = [roll.attribute, roll.ability].filter(Boolean).join(' + ');
    const stakes = String(roll.stakes ?? '').trim().replace(/[.!?]+$/u, '');
    return language !== 'en' && german(action)
      ? 'Das wäre ein Wurf auf ' + traits + ', Schwierigkeit ' + roll.difficulty + (stakes ? ' (' + stakes + ')' : '') + '. Willst du es versuchen?'
      : 'That would take a ' + traits + ' roll at difficulty ' + roll.difficulty + (stakes ? ' (' + stakes + ')' : '') + '. Do you want to try?';
  }
  // Used when a read-only reply keeps leaking after a repair attempt.
  function sealedAnswer(action, language) {
    const german = language !== 'en' && /\b(?:was|wie|wann|wo|passiert|ist|ich|der|die|das|und)\b/iu.test(String(action ?? '')) && /[äöüß]|\b(?:passiert|ich|und|wird|nicht)\b/iu.test(String(action ?? ''));
    return german
      ? '(OOC) Das ist im Spiel noch nicht entschieden, und der private Leitfaden bleibt verdeckt. Frag gern nach dem, was bisher passiert ist oder was deine Figur weiß.'
      : '(OOC) That hasn’t been decided in play yet, and the private guide stays hidden. Ask about what has happened so far or what your character knows.';
  }
  // A decision the player character supposedly made: "since you've declined Vale's offer", "you agree to the deal".
  const deciding = /\b(?:you(?:'ve| have)?|eden(?: has)?)\s+(?:already\s+)?(declined|decline|refused|refuse|rejected|reject|turned down|turn down|accepted|accept|agreed to|agree to|signed|sign)\b[^.!?]{0,40}?\b(offer|deal|hold|terms|agreement|contract)\b/u;
  function decisions(text) {
    const out = [];
    for (const s of sentences(narration(text)).filter(s => !/\b(?:if|whether|would|could|might|unless|before|not|never|n't)\b/u.test(s))) {
      const m = deciding.exec(s);
      if (m) out.push({kind:/^(?:accept|agree|sign)/u.test(m[1]) ? 'accept' : 'decline', span:m[0]});
    }
    return out;
  }
  // Fixed facts of a scene with the phrasing that contradicts them. Narration and dialogue both count:
  // an NPC misstating an established fact is still a continuity error unless the scene marks them as lying.
  function contradiction(text, facts = []) {
    const t = String(text ?? '').toLowerCase();
    return facts.find(fact => fact.contradicts.test(t))?.text ?? '';
  }
  // Vampire-only mechanics pinned on a mortal player character: "your Beast", "you fight off the frenzy", "deine Raserei".
  // Only the narration counts, and only when the player character owns or suffers it: an NPC vampire may still frenzy.
  const vampireTerm = '(?:frenz(?:y|ies|ied|ying)|raserei|r(?:ö|oe?)tschreck|red fear|beast|bestie|blood ?pool|blood points?|vitae|blutvorrat|blutpunkte?|disciplines|disziplinen|torpor)';
  function mortalSlip(text, name = '', {stakes = false} = {}) {
    const plain = narration(text).toLowerCase();
    if (stakes) return new RegExp('\\b' + vampireTerm + '\\b', 'u').exec(plain)?.[0] ?? '';
    const first = String(name ?? '').trim().split(/\s+/u)[0]?.toLowerCase().replace(/[^\p{L}'-]/gu, '') ?? '';
    const who = '(?:you|du' + (first.length > 1 ? '|' + first : '') + ')';
    const whose = '(?:your|yours|dein\\w*|deine\\w*' + (first.length > 1 ? '|' + first + "(?:'s|s)" : '') + ')';
    const patterns = [
      new RegExp('\\b' + whose + '\\s+(?:own\\s+|inner\\s+|innere\\w*\\s+)?' + vampireTerm + '\\b', 'u'),
      new RegExp('\\b' + who + '\\b[^.!?]{0,30}?\\b(?:frenz(?:y|ies|ied|ying)|raserei|r(?:ö|oe?)tschreck|red fear|torpor)\\b', 'u'),
      new RegExp('\\b(?:the beast|die bestie|das tier)\\s+(?:in|within|inside|in)\\s+(?:you|dir|' + (first.length > 1 ? first : 'you') + ')\\b', 'u')
    ];
    for (const s of sentences(plain)) for (const pattern of patterns) {
      const hit = pattern.exec(s);
      if (hit) return hit[0].trim();
    }
    return '';
  }
  return Object.freeze({narration,dialogue,decisions,mortalSlip,contradiction,opened,handed,strongHandover,grants,grantsAccess,accessItem,disclosure,readOnlyAction,questionOnly,checkOffer,sealedAnswer});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = NarrationAudit;
