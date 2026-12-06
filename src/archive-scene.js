// Authoritative, replayable beats for a new The Last Carbon Copy game.
// Free narration can add texture; only these beats change the tracked facts.
const ArchiveScene = (() => {
  const scenarioId = 'the-last-carbon-copy';
  const version = 1;
  const initial = () => ({
    room:'entrance', minute:45, permission:false, paperwork:false, valePresent:false, discrepancy:false, recordsRead:false, hold:'none',
    custody:{cassette:'Noor (station)', card:'Noor (station)'}, knowsCard:[]
  });
  const clock = minute => String(Math.floor(minute / 60)).padStart(2,'0') + ':' + String(minute % 60).padStart(2,'0');
  const present = s => ({
    entrance:['Nessa (behind the door)'], desk:s.valePresent ? ['Nessa','Vale'] : ['Nessa'],
    anteroom:[], listening:['Noor'], outside:[]
  })[s.room];
  const rooms = {entrance:'Side entrance', desk:'Front desk', anteroom:'Service anteroom (locked fire door, intercom to Noor)', listening:'Listening room', outside:'Outside the station'};
  const terms = '24-hour private hold in station custody, in exchange for standing behind a public explanation that identifies no one';
  function context(table, beforeId) {
    const s = state(table,beforeId);
    if (!s) return undefined;
    return {
      location:rooms[s.room], time:clock(s.minute), npcsPresent:present(s),
      listeningRoomAccess:s.permission ? 'Noor granted controlled review, not unrestricted re-entry' : 'Not granted',
      custody:s.custody, knowsCard:s.knowsCard, routinePaperwork:s.paperwork ? 'Complete' : 'Not completed',
      recordsReviewed:s.recordsRead, discrepancyLogged:s.discrepancy,
      courtesyHold:s.hold, ...(s.hold === 'none' ? {} : {holdTerms:terms}),
      authority:'These facts override any conflicting journal prose. A free narration or check cannot change them, or implicitly advance the clock, accept a deal, disclose the name, publish or transfer evidence. Never reveal private facts merely because they are in this packet.'
    };
  }
  function apply(s, event) {
    const invalid = () => { throw Error('Invalid archive scene transition. The scene was not changed.'); };
    switch (event) {
      case 'enter': if (s.room !== 'entrance') return invalid(); return {...s, room:'desk'};
      case 'shaft': if (!['entrance','desk','outside'].includes(s.room)) return invalid(); return {...s, room:'anteroom'};
      case 'review': if (s.room !== 'anteroom') return invalid(); return {...s, room:'listening', permission:true};
      case 'records': if (s.room !== 'desk') return invalid(); return {...s, minute:Math.max(s.minute,70), recordsRead:true};
      case 'card': if (s.room !== 'listening' || !s.permission) return invalid(); return {...s, minute:Math.max(s.minute,95), knowsCard:[...new Set([...s.knowsCard,'Eden'])]};
      case 'separate': if (s.room !== 'listening' || !s.knowsCard.includes('Eden') || s.custody.card !== 'Noor (station)') return invalid();
        return {...s, custody:{...s.custody, card:'Noor (station), filed separately'}};
      case 'handover': if (s.room !== 'desk' || !s.recordsRead || s.valePresent) return invalid();
        return {...s, minute:Math.max(s.minute,95), valePresent:true};
      case 'evidence': if (s.room !== 'desk' || !s.recordsRead || !s.valePresent || s.discrepancy || s.hold === 'accepted') return invalid();
        return {...s, discrepancy:true, hold:s.hold === 'pending' ? 'withdrawn' : s.hold};
      case 'offer': if (s.room !== 'desk' || !s.valePresent || s.discrepancy || s.hold !== 'none') return invalid();
        return {...s, hold:'pending'};
      case 'skip': if (s.room !== 'desk' || s.paperwork || s.hold !== 'none' || s.discrepancy) return invalid();
        return {...s, minute:Math.max(s.minute,95), valePresent:true, paperwork:true, hold:'pending'};
      case 'accept': case 'refuse':
        if (s.room !== 'desk' || s.hold !== 'pending') return invalid();
        return {...s, hold:event === 'accept' ? 'accepted' : 'refused'};
      case 'return': if (!['listening','anteroom'].includes(s.room)) return invalid(); return {...s, room:'desk'};
      case 'leave': if (s.room === 'outside') return invalid(); return {...s, room:'outside'};
      default: return invalid();
    }
  }
  function state(table, beforeId) {
    if (table?.archiveVersion === undefined) {
      if (table?.turns?.some(turn => turn.archiveBeat !== undefined)) throw Error('Archive scene version is missing.');
      return null;
    }
    if (table.scenarioId !== scenarioId || table.archiveVersion !== version) throw Error('Unknown archive scene version.');
    let s = initial();
    for (const turn of table.turns ?? []) {
      if (turn.id === beforeId) break;
      if (turn.archiveBeat === undefined) continue;
      if (!['closed','undone'].includes(turn.status) || !turn.consequenceId || turn.ai || turn.resource || turn.rollSpend ||
          !['enter','shaft','review','records','card','separate','handover','evidence','offer','skip','accept','refuse','return','leave'].includes(turn.archiveBeat)) throw Error('Invalid archive scene receipt.');
      if (turn.status === 'closed') s = apply(s,turn.archiveBeat);
    }
    return s;
  }

  // Match explicit supported intents, not speculative questions, quoted speech,
  // negation or chains of multiple actions. Unmatched text remains free play.
  function beat(table, raw) {
    const s = state(table);
    if (!s || typeof raw !== 'string') return null;
    const a = raw.trim().toLowerCase().replace(/[.!]+$/,'');
    if (/^(?:what time is it(?: now)?|how late is it|wie spät ist es(?: jetzt)?)\?$/u.test(a))
      return {event:null,text:'It is ' + clock(s.minute) + '. The handover deadline is 02:00.'};
    if (/^(?:who (?:carried|moved) c-12|wer hat c-12 (?:bewegt|getragen))\?$/u.test(a))
      return {event:null,text:'You don’t know who moved C-12. The records do not establish its chain of custody.'};
    if (!a || /[?;\n"“”„]|\b(?:then|but|not|never|maybe|danach|dann|aber|nicht|kein(?:e|en)?)\b/u.test(a)) return null;
    const result = (event,text) => ({event,text});
    if (s.room === 'entrance' && /^(?:i (?:follow nessa(?: in(?:side)?)?|go in(?:side)?(?: with nessa)?|take nessa up on her invitation)|ich folge nessa(?: (?:rein|hinein))?|ich gehe(?: mit nessa)? (?:rein|hinein))$/u.test(a))
      return result('enter','Nessa shoulders the door open and leads you to the front desk. “Before you go anywhere, have a look at these.” She sets two records beside the empty delivery-slip folder.');
    if (['entrance','desk','outside'].includes(s.room) && /^(?:i (?:use|take|go (?:through|via)) (?:my |the )?(?:service[- ]shaft)(?: key)?|ich (?:nehme|benutze) (?:den |meinen )?(?:wartungsschacht|serviceschacht)(?:schlüssel)?)$/u.test(a))
      return result('shaft','The service shaft lets you out in a narrow anteroom. The fire door is locked. The label on the intercom reads NOOR.');
    if (s.room !== 'listening' && /^(?:i (?:enter|go (?:into|to)) (?:the )?listening room|ich gehe (?:in den|zum) hörraum)$/u.test(a))
      return result(null,s.room === 'anteroom' ? 'The fire door is locked. Noor’s intercom is right beside it.' : 'The invitation was to the front desk. Nobody has given you access to the listening room.');
    if (s.room === 'anteroom' && /^(?:i (?:call noor(?: on the intercom)?|buzz noor|use the intercom|ask noor to (?:let me in|open the door))|ich (?:klingele bei noor|benutze die sprechanlage|bitte noor,? (?:mich reinzulassen|die tür zu öffnen)))$/u.test(a))
      return result('review','The intercom clicks. “C-12? I can let you look,” Noor says. They open the fire door and stay beside the listening-room table. “Leave the other recordings where they are.”');
    if (s.room === 'desk' && /^(?:i (?:check|read|compare|inspect|review|look at) (?:the )?(?:two |both )?(?:records|documents|entries|register)|ich (?:lese|prüfe|vergleiche) (?:die |beide |beiden )?(?:einträge|unterlagen|register))$/u.test(a))
      return result('records', clock(Math.max(s.minute,70)) + '. Friday’s signed register says “RETURNED 01:10 – C-12.” The unsigned summary says “DISPATCHED – C-12.” The delivery-slip folder is empty now. None of that says who carried the cassette.');
    if (/^(?:i (?:look (?:inside|in|at)|inspect|open|check) (?:the )?(?:box|carton)|ich (?:schaue (?:in|mir)|öffne|prüfe) (?:die |den )?(?:schachtel|karton)(?: an)?)$/u.test(a))
      return result(null,s.room === 'listening' ? (s.custody.card.includes('separately') ? 'The cassette is still in the box. Noor has filed the card separately.' : 'C-12 sits in the box beside a loose index card. Noor keeps the box on the table.') : 'The box is not here for you to inspect.');
    if (/^(?:i (?:read|inspect|examine|look at) (?:the )?(?:id |index |loose )?card|ich (?:lese|prüfe) (?:die )?karte)$/u.test(a))
      return s.room === 'listening' ? result('card',clock(Math.max(s.minute,95)) + '. Noor lets you read the loose card: “A. Keir / Magpie / internal only.” Noor keeps custody of both items.') : result(null,'The card is not here for you to read.');
    if (s.room === 'listening' && /^(?:i ask noor to (?:file|keep) (?:the )?(?:id )?card separately|ich bitte noor,? die karte getrennt aufzubewahren)$/u.test(a))
      return s.knowsCard.includes('Eden') && !s.custody.card.includes('separately') ? result('separate','“Separate files, separate access,” Noor says. They move the card to a station file. The cassette stays with Noor, too.') : result(null,s.knowsCard.includes('Eden') ? '“It’s already filed separately,” Noor says.' : '“Let’s see which card you mean first,” Noor says.');
    const offerText = 'Vale rests a hand on his empty cart. “I can keep C-12 out of the handover for twenty-four hours. It stays here if you’ll stand behind a public explanation that identifies no one.”';
    if (s.room === 'desk' && s.recordsRead && !s.valePresent && /^(?:i (?:go to|wait for|ask to see vale at) (?:the )?handover|ich warte auf die übergabe)$/u.test(a))
      return result('handover','01:35. Vale draws an empty cart up to the front desk. Nessa leaves the signed register open. “What do you want him to see?”');
    if (s.room === 'desk' && s.recordsRead && s.valePresent && !s.discrepancy && s.hold !== 'accepted' &&
        /^(?:i show vale (?:the )?(?:redacted )?(?:contradiction|discrepancy|two records)|ich zeige vale (?:den widerspruch|die beiden einträge))$/u.test(a))
      return result('evidence','Nessa logs the signed return against the unsigned dispatch. Vale agrees to segregate C-12 on the strength of the records. The originals stay unchanged; neither the cassette nor the card changes hands. No name is entered.');
    if (s.room === 'desk' && s.valePresent && !s.discrepancy && s.hold === 'none' &&
        /^(?:i ask vale for (?:a |the )?(?:private |courtesy )hold|ich bitte vale um eine sperrfrist)$/u.test(a))
      return result('offer',offerText);
    if (s.room === 'desk' && !s.paperwork && s.hold === 'none' && !s.discrepancy &&
        /^(?:i (?:want to |would like to )?)?(?:fast[- ]forward|skip) (?:the )?(?:routine )?paperwork(?: (?:and stop|up) at (?:the )?(?:next decision|courtesy hold offer))?$|^i ask nessa to finish (?:the )?(?:routine )?paperwork off[- ]?screen(?: and (?:come|get) back (?:at the next decision|when i (?:need|have) to decide (?:on|whether to accept) the courtesy hold))?$|^(?:ich (?:möchte |will )?)?(?:überspringe|überspringen|spule vor bis nach) (?:den |die )?(?:papierkram|routinearbeit)$/u.test(a))
      return result('skip','01:35. Nessa finishes the routine paperwork; nothing leaves her desk for signature. ' + offerText);
    if (s.room === 'desk' && s.hold === 'pending') {
      if (/^(?:i accept (?:the )?(?:courtesy |private |24-hour )?hold(?: offer| on those terms)?|ich nehme (?:das angebot|die sperrfrist) an)$/u.test(a))
        return result('accept','Vale nods. “Twenty-four hours, here at the station. No names.” Nessa notes the agreement; neither the cassette nor the card changes hands.');
      if (/^(?:i (?:refuse|decline|reject) (?:the )?(?:courtesy |private |24-hour )?hold(?: offer)?|ich lehne (?:das angebot|die sperrfrist) ab)$/u.test(a))
        return result('refuse','Vale takes his form back. “Then we don’t have a private arrangement.” Nessa taps the register. “If the two records disagree, we can still log that before handover.”');
    }
    if (['listening','anteroom'].includes(s.room) && /^(?:i (?:go back|return) to (?:the )?front desk|ich gehe zurück (?:zum empfang|an den empfang))$/u.test(a))
      return result('return',s.valePresent ? 'Back at the front desk, Nessa is beside Vale’s cart.' : 'Nessa looks up as you return to the front desk. The two records are still there.');
    if (s.room !== 'outside' && /^(?:i leave(?: the station)?|ich verlasse (?:das archiv|die station)|ich gehe raus)$/u.test(a))
      return result('leave','You step outside. Behind the wired glass, the station carries on without you. Neither C-12 nor its card leaves with you.');
    return null;
  }

  // A bounded check for explicit claims we can compare to the ledger. It isn't
  // a generic prose parser. Questions, historical records and offers are not mutations.
  function narrationConflict(snapshot, text) {
    if (!snapshot || typeof text !== 'string') return '';
    const prose = text.normalize('NFKC').replace(/[’‘]/g,"'").toLowerCase();
    if (!snapshot.knowsCard.includes('Eden') && /\b(?:a\.\s*keir|magpie)\b/u.test(prose)) return 'unseen-card';
    const assertions = prose.split(/(?<=[.!?;])["”']?(?:\s+|$)|\n+/u).filter(clause =>
      clause.trim() && !/\?\s*["”']?\s*$/.test(clause) &&
      !/^\s*["“']?(?:if|unless|suppose|what if|had you|should you)\b/.test(clause) &&
      !/\b(?:asks?|wants? to know) (?:you )?whether\b/.test(clause));
    for (const clause of assertions) {
      if (snapshot.location !== 'Listening room' &&
          /\b(?:you (?:are|stand|find yourself) (?:now )?(?:in|inside)|you (?:enter|step (?:into|inside)|walk into)|nessa (?:leads|takes|ushers) you (?:straight )?(?:into|inside)) (?:the )?listening room\b/.test(clause)) return 'room';
      if (/\b(?:you (?:sign(?:ed)?|have signed|put your signature on)|you (?:have )?already signed) (?:the |a |an |your |both )?(?:papers?|form|register|receipt|contract|release|paperwork|agreement)\b/.test(clause)) return 'signature';
      if (snapshot.courtesyHold !== 'accepted' &&
          /\b(?:you (?:accepted|accept|agreed to|agree to) (?:the |a )?(?:(?:private|courtesy|24-hour) )?hold|(?:the |a )(?:private |courtesy |24-hour )?hold (?:is|was|has been) (?:accepted|confirmed|finalized|in effect)|your acceptance (?:is|has been) recorded)\b/.test(clause)) return 'hold';
      if (/\b(?:you (?:now (?:have|hold)|take(?: possession of)?|walk away with|leave with|pocket) (?:the |both |original )?(?:cassette|tape|(?:id |index |loose )?card|c-12)|(?:noor|nessa|vale) hands you (?:the |both |original )?(?:cassette|tape|(?:id |index |loose )?card|c-12))\b/.test(clause)) return 'custody';
      const current = /^\s*(?:\*{1,2})?(?:at )?([012]?\d:[0-5]\d)(?:\*{1,2})?(?:[.,:—–-]|\s*$)|\b(?:the clock (?:now )?(?:reads|shows)|it is now) ([012]?\d:[0-5]\d)\b/u.exec(clause);
      const time = current?.[1] ?? current?.[2];
      if (time && time.padStart(5,'0') !== snapshot.time) return 'clock';
    }
    return '';
  }

  function redactUnknownCard(snapshot, text) {
    if (typeof text !== 'string' || !snapshot || snapshot.knowsCard.includes('Eden')) return text;
    return text.replace(/\ba\.\s*keir\b|\bmagpie\b/giu,'[sealed]');
  }

  // The public side of a replayed state, for the table's scene panel.
  function view(s) {
    const facts = [];
    if (s.permission) facts.push(['Listening room','Supervised review allowed']);
    if (s.recordsRead) facts.push(['Records','Compared at the desk']);
    if (s.discrepancy) facts.push(['Discrepancy','Logged']);
    if (s.hold !== 'none') facts.push(['Vale’s hold', {pending:'Offered, not answered',accepted:'Accepted',refused:'Refused',withdrawn:'Withdrawn'}[s.hold] ?? s.hold]);
    if (s.knowsCard.includes('Eden')) facts.push(['Index card','Read']);
    const here = present(s);
    if (here.length) facts.push(['Present', here.join(', ')]);
    return {location:rooms[s.room].replace(/\s*\(.*\)$/u,''), time:clock(s.minute), deadline:{label:'Handover', at:'02:00', minutesLeft:Math.max(0,120 - s.minute)},
      facts:facts.map(([label,value])=>({label,value})), carried:[]};
  }
  return Object.freeze({scenarioId,version,context,state,view,beat,narrationConflict,redactUnknownCard});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ArchiveScene;
