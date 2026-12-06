// Carbon Copy (English revision): closed turns are authoritative, never the prose.
// Keep this separate from archiveVersion 1 so existing runs replay unchanged.
const SceneLog = (() => {
  const audit = () => typeof NarrationAudit !== 'undefined' ? NarrationAudit : require('./narration-audit.js');
  const scenarioId = 'the-last-carbon-copy-v2', version = 1;
  const rooms = {entrance:'Side entrance',desk:'Front desk',shaft:'Service anteroom',listening:'Listening room',closet:'Maintenance closet',outside:'Outside the station'};
  const ticks = [45,70,95,110,120];
  // Versioned terms are reconstructed from the existing offer receipt, not model prose.
  const offerTerms = Object.freeze({id:'vale-c12-private-hold@1',offeror:'Vale',item:'C-12',
    durationHours:24,keptOff:'tonight’s handover',officialRecord:false,
    condition:'Eden does not raise the papers with Nessa',
    custody:'station',startsOnlyAfter:'Eden explicitly accepts and Vale confirms'});
  const holdMarker = '[[hold-terms]]';
  const holdText = (action, prior) => {
    const {item,durationHours} = offerTerms;
    const ooc = /^(?:ooc|out of character|out-of-character|meta)\s*[:,-]/iu.test(action.trim());
    if (ooc) return 'Vale is offering to keep ' + item + ' off tonight’s handover for ' + durationHours + ' hours, off the record, if you don’t raise the papers with Nessa. Nothing changes hands. The offer is still open.';
    return 'Vale: "I can keep ' + item + ' off tonight’s handover for ' + durationHours + ' hours, off the record. In return, you don’t take those papers to Nessa. The cassette stays with the station."' +
      (prior ? '\n\nThe offer is still open.' : '');
  };
  const clock = n => String(n / 60 | 0).padStart(2,'0') + ':' + String(n % 60).padStart(2,'0');
  const initial = () => ({room:'entrance',minute:45,door:'locked',access:'none',hold:'none',card:'boxed',discrepancy:false,cardKnown:false,called:false,heard:false,repair:'none',logs:'station',cassette:'station'});
  const proseAction = text => String(text ?? '').replace(/"[^"\n]*"|“[^”\n]*”|„[^“\n]*“/gu,' ').trim().toLowerCase();
  function question(action) {
    const s = proseAction(action);
    if (/^(?:ooc|out of character|meta|out-of-character|regel(?:frage)?)\s*[:,-]/u.test(s)) return true;
    const interrogative = /^(?:what|when|who|where|why|how|which|is|was|are|does|do (?:i|we|you|they)|can (?:i|we|you)|could (?:i|we|you)|did|has|have (?:i|we)|was|wann|wo|wer|wie|warum|welch\w*|kann ich|ist|hat)\b/u;
    return /\?\s*$/u.test(s) && s.split(/\?\s*/u).slice(0,-1).every(part=>interrogative.test(part.trim()));
  }

  const actionPatterns = {
    desk:/\b(?:follow nessa|go (?:inside|in with nessa|back|to (?:the )?front desk)|return to (?:the )?(?:front desk|desk)|back to (?:the )?desk|folge nessa|zur.ck zum empfang)\b/u,
    shaft:/\b(?:use|take|enter|go (?:through|via)|climb (?:into|through)|head (?:for|to)|nehme|gehe durch|benutze)\b.{0,45}\b(?:service[- ]shaft|maintenance shaft|anteroom|wartungsschacht)\b/u,
    admit:/\b(?:ask noor|buzz noor|call noor|intercom|bitte noor|sprechanlage)\b/u,
    enter:/\b(?:enter|step|walk|go|move|cross|gehe|trete|betrete)\b.{0,45}\b(?:inside|in|into|through|listening room|h.rraum|rein)\b/u,
    force:/\b(?:force|break|pry|kick|shoulder|smash|aufbrechen|aufbreche|aufstemmen)\b.{0,45}\b(?:open|door|t.r)?/u,
    closet:/\b(?:go|enter|visit|head|step|unlock|gehe|betrete)\b.{0,45}\b(?:closet|wartungsraum)\b/u,
    leave:/\b(?:leave|walk out|go outside|exit|verlasse|gehe raus)\b/u,
    offer:/\b(?:ask|request|negotiate|suggest|pitch|propose|offer|frage|bitte|schlage)\b.{0,150}\b(?:hold|sperrfrist|24[- ]hour)\b/u,
    accept:/^\s*(?:(?:i|ich)\s+)?(?:accept|agree to|take|akzeptiere|nehme)\s+(?:the |that |die |das )?(?:(?:offer|deal|private|courtesy|24[- ]hour|24[- ]stunden)\s+)*(?:hold|offer|deal|sperrfrist|angebot)\b/u,
    decline:/^\s*(?:(?:i|ich)\s+)?(?:decline|refuse|reject|lehne)\s+(?:the |that |die |das )?(?:(?:private|courtesy|24[- ]hour)\s+)?(?:hold|offer|deal|sperrfrist|angebot)\b/u,
    log:/\b(?:show|present|compare|give|bring|lay|ask|zeige|vergleiche|bitte)\b.{0,140}\b(?:records|entries|discrepancy|contradiction|both papers|register|summary|unterlagen|widerspruch)\b/u,
    card:/\b(?:read|inspect|examine|look at|lese|pr.fe)\b.{0,40}\b(?:card|karte)\b/u,
    seal:/\b(?:separate|seal|file separately|envelope|trenne|versiegle)\b.{0,55}\b(?:card|karte|envelope)?/u,
    call:/\b(?:call|phone|dial|rufe|w.hle)\b.{0,55}\b(?:caller|woman|extension 4|her|anruferin)\b/u,
    listen:/\b(?:listen|play|h.re)\b.{0,55}\b(?:full|whole|entire|all the way|gesamte|komplett)\b/u,
    repair:/\b(?:repair|splice|restore|repariere)\b.{0,60}\b(?:tape|cassette|band|segment|recording)\b/u,
    logs:/\b(?:retrieve|take|collect|ask|hole|bitte)\b.{0,80}\b(?:m-03|logs|wartungsprotokolle)\b/u,
    takeTape:/\b(?:take|grab|pocket|collect|nehme|stecke)\b.{0,45}\b(?:cassette|c-12|tape|kassette|band)\b/u,
    wait:/^\s*(?:(?:i|ich)\s+)?(?:wait|warte)\b/u
  };
  const ops = Object.keys(actionPatterns);
  const asksTerms = line => /\?/u.test(line) &&
    (/\b(?:hold|offer|deal)\b/iu.test(line) && /\b(?:cost|change|mean|terms|conditions?|price|give up|in return|how long|(?:how|would).{0,55}work)\b/iu.test(line) ||
     /^(?:what (?:would|does) (?:it|that) (?:cost|mean|change)|what would (?:agreeing to|accepting) (?:it|that) cost(?: me)?|what (?:are|were) (?:the|your) terms)\b/iu.test(line.trim()));
  // Quoted questions can come with dialogue and private asides, but not a declared action.
  function holdInquiry(s,action) {
    if (s?.hold !== 'offered' || s.room === 'outside') return false;
    const line=String(action ?? '');
    const prose=proseAction(line);
    if (ops.some(event=>related(line,event))) return false;
    const plain=line.replace(/^(?:ooc|out of character|out-of-character|meta)\s*[:,-]\s*/iu,'');
    if ((question(line) || question(plain)) && asksTerms(plain)) return true;
    const spoken=[...line.matchAll(/"([^"\n]*)"|“([^”\n]*)”/gu)].map(match=>match[1]??match[2]);
    return spoken.some(asksTerms) && prose.split(/[.!?;\n]/u).map(clause=>clause.trim()).filter(Boolean)
      .every(clause=>/^(?:i privately (?:suspect|think|wonder)\b.+|i (?:do not|don’t|don't) say (?:this|it|that)|i (?:tell|ask|say to) vale|to vale)\s*[:,]?$/u.test(clause));
  }
  const offerRelevant = (s,action) => s.hold === 'offered' || (s.hold === 'none' && s.minute >= 95 &&
    s.minute < 120 && s.room !== 'outside' && !s.discrepancy && related(action,'offer'));
  function renderHold(s,action,text,events,correction=false) {
    const reply = !correction && holdInquiry(s,action) || events?.includes('offer');
    if (!reply) {
      if (text.includes(holdMarker)) throw Error('There are no hold terms to voice on this turn.');
      return text;
    }
    const [before,after,...extra] = text.split(holdMarker);
    if (after === undefined || extra.length) throw Error('Use exactly one [[hold-terms]] marker; the app supplies Vale’s fixed terms.');
    const flavor = before + after;
    if (flavor.length > 420 || /\b(?:custody|24 hours?|twenty[- ]four|signature|signed|receipt|accept(?:ed|s)?|agree(?:d|s)?|nessa|benefit|price|volunteer)\b/iu.test(flavor))
      throw Error('Keep only a brief reaction around [[hold-terms]]. Do not invent, paraphrase or negotiate conditions.');
    return (before + holdText(action,!events?.includes('offer')) + after).trim();
  }
  const related = (action, event) => {
    const clean = proseAction(action);
    // Speculation and negation are not permission. "I open it. By force." is a declaration.
    const clauses = clean.split(/[.!?;\n]/u).map(s=>s.trim());
    return !question(action) && clauses.some(s => actionPatterns[event]?.test(s) &&
      !/\b(?:maybe|not|never|won't|would|could|if|might|instead of|nicht|kein\w*|vielleicht|wenn)\b/u.test(s));
  };
  const success = (r,a,b) => r?.type === 'turn-roll@1' && r.request.attribute === a && (b.includes(r.request.ability)) && r.result.outcome === 'success';
  const forceIntent = (state,action) => state?.room === 'shaft' && state?.door === 'locked' &&
    related(action,'force') && /\b(?:door|open|by force|t.r|aufbrech\w*|aufstemmen)\b/iu.test(action) && !/\b(?:force(?:ful|fully)? (?:the issue|noor|nessa|vale)|break (?:the silence|the tape))\b/iu.test(action);
  const shape = events => {
    if (!Array.isArray(events) || events.length > 1 || events.some(e => !ops.includes(e))) throw Error('Use at most one supported scene event.');
    return [...events];
  };
  function advance(s,action,event) {
    if (s.minute === 110 && event !== 'wait' && !/\b(?:proceed|even if|take me to two|auch wenn|trotzdem)\b/iu.test(action))
      throw Error('This reaches the handover. Warn Eden and let them decide whether to proceed.');
    const skipToHandover = event === 'wait' && /\b(?:until|bis)\s+(?:0?2:00|two(?: o'clock)?|handover|closing|zur .bergabe)\b/iu.test(action);
    const minute=skipToHandover ? 120 : ticks[Math.min(ticks.length-1,ticks.indexOf(s.minute)+1)];
    const cassette = minute === 120 && s.cassette === 'station' && !s.discrepancy && s.hold !== 'accepted' ? 'buyer' : s.cassette;
    return {...s,minute,cassette};
  }
  function apply(state,events,{action,receipt}={}) {
    const [event] = shape(events);
    if (!event) return state;
    if (!related(action,event)) throw Error('The player did not declare the proposed scene change.');
    const s = {...state};
    const need = (valid,why) => {if (!valid) throw Error(why);};
    const move = (room,major=true) => {
      need(room !== s.room,'The character is already here.');
      s.room=room;
      return major ? advance(s,action,event) : s;
    };
    switch(event) {
      case 'desk': return move('desk',s.room !== 'entrance');
      case 'shaft': return move('shaft');
      case 'admit':
        need(s.room === 'shaft' || s.room === 'desk','Noor can admit Eden from the desk corridor or the intercom.');
        need(!receipt,'Noor’s permission does not require a roll.');
        s.door='open';s.access='supervised';return s;
      case 'force':
        need(forceIntent(s,action),'Only a declared attempt in the anteroom can force this door.');
        need(success(receipt,'Strength',['Athletics','']),'Opening by force requires a matching successful check.');
        s.door='open';return s;
      case 'enter':
        need(s.door === 'open','The listening-room door is still locked; Noor has to open it, or it has to be forced from the anteroom.');
        need(['shaft','desk'].includes(s.room),'The listening room cannot be entered from here.');
        return move('listening',s.room !== 'shaft');
      case 'closet': return move('closet');
      case 'leave': return move('outside',false);
      case 'offer':
        need(s.minute >= 95 && s.minute < 120 && s.hold === 'none' && !s.discrepancy && s.room !== 'outside','Vale cannot offer a hold right now.');
        s.hold='offered';return s;
      case 'accept': case 'decline':
        need(s.hold === 'offered' && s.minute < 120 && s.room !== 'outside','A hold has to be outstanding before Eden can respond.');
        s.hold=event === 'accept' ? 'accepted' : 'declined';return advance(s,action,event);
      case 'log':
        need(/\b(?:both|signed|unsigned|contradiction|discrepancy|beide|widerspruch)\b/iu.test(action),'Show the conflicting records before Nessa can sign a discrepancy.');
        need(s.room === 'desk' && s.minute < 120 && !s.discrepancy && s.hold !== 'accepted' && !receipt,'Only Nessa can sign the documented discrepancy at the desk.');
        s.discrepancy=true;
        if (s.hold === 'offered') s.hold='withdrawn';
        return s;
      case 'card':
        need(s.room === 'listening','The card cannot be read from here.');
        s.cardKnown=true;return s;
      case 'seal':
        need(s.room === 'listening' && s.access === 'supervised' && !receipt,'Separate the card only during Noor’s supervised review.');
        s.card='sealed-with-noor';return s;
      case 'call':
        need(s.room === 'listening','The caller can be contacted from the listening-room phone.');
        s.called=true;return advance(s,action,event);
      case 'listen':
        need(s.room === 'listening' && !s.heard && !receipt,'Only the first full listen advances the clock.');
        s.heard=true;return advance(s,action,event);
      case 'repair':
        need(s.room === 'listening' && s.access === 'supervised' && s.repair !== 'lost' &&
          receipt?.type === 'turn-roll@1' && receipt.request.attribute === 'Dexterity' &&
          receipt.request.ability === 'Crafts' && receipt.request.difficulty === 7,'Splicing requires a supervised Dexterity + Crafts check at difficulty 7.');
        s.repair=receipt.result.outcome === 'success' ? 'audible' : receipt.result.outcome === 'botch' ? 'lost' : 'none';
        return advance(s,action,event);
      case 'logs':
        need(s.room === 'desk' && s.minute < 120 && s.logs === 'station' && !receipt,'Record this handoff only if Nessa actually gives Eden M-03 at the desk.');
        s.logs='Eden';return advance(s,action,event);
      case 'takeTape':
        need(s.room === 'listening' && s.cassette === 'station' && !receipt,'Eden must be present at C-12 to take it; do not infer a handoff.');
        s.cassette='Eden';return s;
      case 'wait': return advance(s,action,event);
    }
  }
  // Events are replayed from the action and dice receipt that were committed with them.
  function state(table,beforeId) {
    if (table.sceneProtocol === undefined) {
      if (table.turns?.some(t=>t.sceneEvents !== undefined)) throw Error('Scene protocol is missing.');
      return null;
    }
    if (table.sceneProtocol !== version || table.scenarioId !== scenarioId || table.archiveVersion !== undefined || table.rules !== 'v20@1')
      throw Error('Unknown scene protocol version.');
    const entries = new Map((table.entries ?? []).map(e=>[e.id,e]));
    let s = initial();
    for (const turn of table.turns ?? []) {
      if (turn.id === beforeId) break;
      if (turn.sceneEvents === undefined) continue;
      if (!['closed','undone'].includes(turn.status) || !shape(turn.sceneEvents).length || !entries.has(turn.consequenceId))
        throw Error('Invalid scene event receipt.');
      const evidence = {action:entries.get(turn.actionId)?.text,receipt:entries.get(turn.rollId)?.receipt};
      if (!related(evidence.action,turn.sceneEvents[0])) throw Error('Scene receipt lacks a matching action.');
      if (turn.status === 'closed') s=apply(s,turn.sceneEvents,evidence);
    }
    return s;
  }
  // Why a declared change cannot happen in the current state, or '' if it can. Checked events (force, repair)
  // are decided by their roll, and the handover warning is a choice, not an obstacle.
  const gated = ['force','repair'];
  function obstacle(s,action,event) {
    if (gated.includes(event)) return '';
    try { apply(s,[event],{action}); return ''; }
    catch (error) { return /reaches the handover/u.test(error.message) ? '' : error.message; }
  }
  function blockedEvents(s,action) {
    if (question(action) || holdInquiry(s,action)) return {};
    return Object.fromEntries(ops.filter(e=>related(action,e)).map(e=>[e,obstacle(s,action,e)]).filter(([,why])=>why));
  }
  // Facts every reply has to respect, sent to the model and checked in its prose.
  const keyFacts = Object.freeze([
    {text:'The sale is executed tonight at the 02:00 handover, not on a later day.',
     contradicts:/\b(?:sale|handover|auction|transfer)\b[^.!?]{0,50}\b(?:tomorrow|next (?:week|day|month|night)|in (?:a|two|three|several|a few) days|later this week|in the morning)\b|\b(?:tomorrow|next week)\b[^.!?]{0,40}\b(?:sale|handover|auction)\b/u}
  ]);
  function packet(s, action, correction=false) {
    const askHold = !correction && holdInquiry(s,action);
    const blocked = correction ? {} : blockedEvents(s,action);
    const events = correction || question(action) || askHold ? [] : ops.filter(e=>related(action,e) && !blocked[e]);
    return {location:rooms[s.room],time:clock(s.minute),valeArrived:s.minute>=95,door:s.door,listeningAccess:s.access,
      hold:s.hold,discrepancyLogged:s.discrepancy,card:s.card,cardKnown:s.cardKnown,callerReached:s.called,
      tapeFullyHeard:s.heard,tapeRepair:s.repair,logs:s.logs,cassette:s.cassette,
      handoverAt:'02:00',keyFacts:keyFacts.map(f=>f.text),readOnly:correction || question(action) || askHold, eligibleEvents:events,
      ...(Object.keys(blocked).length ? {notPossibleNow:blocked} : {}),
      ...(offerRelevant(s,action) ? {holdOffer:offerTerms} : {}),
      ...(askHold ? {answerHoldTerms:true} : {}),
      ...(s.minute===110 ? {deadline:'Ten minutes left. Warn before a final major action unless the player already chose to proceed or wait.'} : {})};
  }
  function validateRoll(s, action, proposal) {
    if (question(action) || holdInquiry(s,action)) throw Error('A question cannot request a check.');
    if (forceIntent(s,action) &&
        (proposal.attribute !== 'Strength' || !['Athletics',''].includes(proposal.ability)))
      throw Error('Forcing this door requires Strength (optionally with Athletics), not a different objective.');
    // A roll cannot make a forbidden change possible. If everything the player declared is blocked, narrate the obstacle.
    const declared = ops.filter(e=>related(action,e)), blocked = blockedEvents(s,action);
    if (declared.length && declared.every(e=>blocked[e]))
      throw Error('that cannot happen in the current scene (' + Object.values(blocked).join(' ') + ') Narrate the obstacle and stop at the next choice, without a roll');
  }
  function conflict(s, text, before=s) {
    const t=String(text ?? '').toLowerCase();
    if (!s.cardKnown && /\ba\.\s*keir\b/u.test(t)) return 'the name on the unexamined card is sealed';
    if (s.room !== 'entrance' && /\b(?:back|again|still)\s+(?:at|outside)\s+(?:the )?(?:side door|side entrance)\b/u.test(t)) return 'Eden is not back at the side entrance';
    if (s.room !== 'listening' && (/\byou\s+(?:enter|step into|walk into|are now in|slip into)\s+(?:the )?listening room\b/u.test(t) || (before.room==='shaft' && /\byou\s+(?:step|walk|slip)\s+through\b.{0,35}\b(?:door|doorway)\b/u.test(t)))) return 'Eden has not entered the listening room';
    const locked = /\b(?:the (?:fire |listening[- ]room )?door)\s+(?:is|still|remains|stays|holds)\s+(?:still\s+)?(?:firmly\s+)?(?:locked|shut|closed|sealed)\b/u.test(t);
    const opened = /\b(?:the (?:fire |listening[- ]room )?door)\s+(?:is open|opens|cracks open|swings open|gives way|gives under|yields|stands open)\b/u.test(t);
    if ((s.room==='shaft' || before.room==='shaft') && s.door === 'open' && locked) return 'the fire door is already open';
    if ((s.room==='shaft' || before.room==='shaft') && s.door === 'locked' && opened) return 'the fire door has not been opened';
    if (s.hold !== 'accepted' && (/(?:^|[.!?]\s+|\n)you (?:accept|agree to|sign)\b.{0,45}\b(?:hold|deal|offer|terms)\b/u.test(t) || /(?:^|[.!?]\s+|\n)(?:the (?:private )?hold (?:is agreed|is active|takes effect)|you and vale agree)\b/u.test(t))) return 'Eden has not accepted a hold';
    if (s.cassette !== 'Eden' && /\b(?:hands|gives|passes)\s+(?:you|eden)\s+(?:the\s+)?(?:cassette|c-12|tape)\b|\byou (?:take|pocket|keep)\s+(?:the\s+)?(?:cassette|c-12|tape)\b/u.test(t)) return 'the cassette has not changed hands';
    const now=/(?:the clock (?:reads|shows)|it is now)\s+(\d{1,2}:\d{2})|^(\d{1,2}:\d{2})\b/u.exec(t)?.slice(1).find(Boolean);
    if (now && now.padStart(5,'0')!==clock(s.minute)) return clockConflict;
    return '';
  }
  const clockConflict = 'the scene clock did not jump';
  // Things that exist in one room. Custody that moved to Eden travels with them.
  const placed = [
    // From 01:35 Vale carries the handover form to wherever Eden is.
    {room:'desk',thing:'paperwork',pattern:/\b(?:paperwork|register|transfer summary|sale contract|slip folder|formular\w*)\b/u,carried:s=>s.minute>=95},
    {room:'desk',thing:'maintenance logs',pattern:/\b(?:m-03|maintenance logs|wartungsprotokolle)\b/u,carried:s=>s.logs==='Eden'},
    {room:'listening',thing:'cassette',pattern:/\b(?:cassette|c-12|tape|kassette|tonband)\b/u,carried:s=>s.cassette==='Eden'},
    {room:'listening',thing:'card',pattern:/\b(?:index card|id card|the card|karte)\b/u}
  ];
  // Only hands-on clauses count; talking about an object elsewhere is fine.
  const handling = /\b(?:read|inspect|examine|look (?:at|through|over)|take|grab|pick up|pocket|play|sign|fill (?:in|out)|skip|file|stamp|search|open|flip|leaf|go through|lese|nehme|spiele|unterschreibe|pr.fe|durchsuche|.berspringe|.ffne)\b/u;
  const talking = /\b(?:ask|tell|talk|mention|say|explain|wonder|think|frage|sage|erz.hle|erw.hne)\b/u;
  // Hands-on events only; spoken ones (log, logs, call) may involve NPCs or phones elsewhere.
  const roomOps = {card:'listening',seal:'listening',listen:'listening',repair:'listening',takeTape:'listening'};
  const movement = ['desk','shaft','enter','closet','leave','admit','force','wait'];
  // A thing only counts when it is what the hands-on verb acts on: "the summary for C-12" handles the summary,
  // and a clause that also names something within reach is about that, not about an object in another room.
  const incidental = /\b(?:for|about|of|regarding|concerning|on|from|with|against|.ber|f.r|zu|von|mit)\s+(?:the\s+|a\s+|an\s+|das\s+|die\s+|der\s+|den\s+)?(?:[\p{L}\p{N}-]+\s+)?$/u;
  function handles(s,c,p) {
    if (!handling.test(c) || talking.test(c)) return false;
    const direct = [...c.matchAll(new RegExp(p.pattern.source,'gu'))].some(m=>!incidental.test(c.slice(0,m.index)));
    return direct && !placed.some(q=>q!==p && (q.room===s.room || q.carried?.(s)) && q.pattern.test(c));
  }
  function misplaced(s, action) {
    if (!s || question(action) || holdInquiry(s,action) || movement.some(event=>related(action,event))) return '';
    const clauses = proseAction(action).split(/[.!?;\n]/u).map(c=>c.trim()).filter(Boolean)
      .filter(c=>!/\b(?:maybe|not|never|won't|would|could|if|might|later|first|nicht|kein\w*|vielleicht|wenn|sp.ter)\b/u.test(c));
    const op = Object.keys(roomOps).find(event=>related(action,event) && s.room !== roomOps[event] && !(event==='takeTape' && s.cassette !== 'station'));
    const hit = op ? {room:roomOps[op],thing:null} : placed.find(p=>s.room !== p.room && !p.carried?.(s) && clauses.some(c=>handles(s,c,p)));
    if (!hit) return '';
    const where = {entrance:'at the side entrance',desk:'at the front desk',shaft:'in the service anteroom',listening:'in the listening room',closet:'in the maintenance closet',outside:'outside the station'};
    return '(OOC) Eden is ' + where[s.room] + '. ' + (hit.thing ? 'The ' + hit.thing + ' is ' + where[hit.room] : 'That can only happen ' + where[hit.room]) +
      ', so nothing happens yet. The scene, clock and resources are unchanged. Declare the move there first.';
  }
  // Replace a stated clock time with the engine time after the declared event, e.g. "01:10. Nessa leads you…".
  function retime(s, events, {action,receipt}={}, text) {
    const next = apply(s,shape(events ?? []),{action,receipt});
    return String(text ?? '').replace(/((?:the clock (?:reads|shows)|it is now)\s+)\d{1,2}:\d{2}/giu,(_,lead)=>lead+clock(next.minute))
      .replace(/^(\s*)\d{1,2}:\d{2}\b/u,(_,lead)=>lead+clock(next.minute));
  }
  function inferManual(s,action,text) {
    const t=proseAction(text);
    const matches = [
      ['desk',/\b(?:leads you|you (?:return|arrive|follow))\b.{0,70}\b(?:desk|reception|empfang)\b/u],
      ['shaft',/\b(?:you|shaft)\b.{0,70}\b(?:service anteroom|anteroom|vorraum)\b/u],
      ['admit',/\bnoor\b.{0,45}\b(?:opens?|unlocks?|.ffnet)\b.{0,40}\b(?:door|t.r)\b/u],
      ['enter',/\byou\s+(?:enter|step|walk|slip)\b.{0,55}\b(?:listening room|the open door|the doorway)\b/u],
      ['offer',/\bvale\b.{0,60}\b(?:offers|bietet)\b.{0,35}\b(?:hold|sperrfrist)\b/u],
      ['accept',/\bvale\b.{0,60}\b(?:confirms|agrees|accepts|nods|nickt|best.tigt)\b/u],
      ['takeTape',/\b(?:hands|gives|passes)\s+(?:you|eden)\s+(?:the\s+)?(?:cassette|c-12|tape)\b|\byou (?:take|pocket|keep)\s+(?:the\s+)?(?:cassette|c-12|tape)\b/u]
    ];
    return matches.filter(([event,pattern])=>related(action,event) && pattern.test(t)).slice(0,1).map(([event])=>event);
  }
  // Models sometimes narrate a declared, unobstructed move but forget its tag. Record it only when the player declared
  // exactly one simple move, the prose arrives at that destination and nothing in it blocks the move.
  const destinations = {desk:/\b(?:front desk|desk|office|lobby|reception|empfang)\b/u,shaft:/\b(?:anteroom|service shaft|shaft|vorraum|schacht)\b/u,
    closet:/\b(?:closet|wartungsraum)\b/u,leave:/\b(?:outside|street|night air|parking lot|drau.en)\b/u};
  const blocked = /\b(?:cannot|can't|can not|won't|refuses?|blocks?|blocked|stops? you|holds? you back|locked|not yet|before you can|kannst nicht|verschlossen)\b/u;
  function inferMove(s,action,text) {
    const moves=Object.keys(destinations).filter(event=>related(action,event));
    if (moves.length!==1) return [];
    const t=proseAction(text);
    if (!destinations[moves[0]].test(t) || blocked.test(t)) return [];
    try { apply(s,moves,{action}); } catch { return []; }
    return moves;
  }
  // Tracked objects that can change hands. A handover in the prose needs its event, or the object already held.
  const custody = [
    {event:'logs',name:'box M-03',object:/\b(?:m-03|maintenance logs|logs|wartungsprotokolle)\b/u,held:s=>s.logs==='Eden'},
    {event:'takeTape',name:'the cassette',object:/\b(?:cassette|c-12|tape|kassette)\b/u,held:s=>s.cassette==='Eden'}
  ];
  // Prose may not claim a tracked change the log does not record. When the player declared exactly one matching
  // event and the engine allows it, record it; otherwise ask for a repair. Untracked keys and permissions never pass.
  function reconcile(s,list,{action,text,record}) {
    const A=audit(), claims=[];
    if (s.room==='shaft' && s.door!=='open' && !list.some(e=>e==='admit' || e==='force') && A.opened(text).length)
      claims.push({events:['admit','force'],why:'the narration opens the fire door, but no admit or force event was recorded'});
    const fact=A.contradiction(text,keyFacts);
    if (fact) throw Error('the narration contradicts a fixed scene fact: ' + fact);
    for (const {kind,span} of A.decisions(text)) {
      const done = kind==='accept' ? s.hold==='accepted' : ['declined','withdrawn'].includes(s.hold);
      if (!done && !list.includes(kind)) claims.push({events:[kind],why:'the narration says Eden ' + (kind==='accept' ? 'accepted' : 'declined') + ' an offer ("' + span + '"), but no ' + kind + ' event was recorded'});
    }
    for (const span of A.handed(text)) {
      const item=custody.find(c=>c.object.test(span));
      if (item && A.strongHandover(span)) {
        if (!item.held(s) && !list.includes(item.event)) claims.push({events:[item.event],why:'the narration hands over '+item.name+', but no '+item.event+' event was recorded'});
      } else if (!item && A.grants(span)) claims.push({events:[],why:'the narration gives Eden a key, pass or permission that the scene does not track'});
    }
    for (const claim of claims) {
      if (claim.events.some(e=>list.includes(e))) continue;
      if (list.length) throw Error(claim.why);
      const declared=claim.events.filter(e=>related(action,e));
      if (!record || declared.length!==1) throw Error(claim.why);
      try { apply(s,declared,{action}); } catch { throw Error(claim.why); }
      list=declared;
    }
    return list;
  }
  function settle(s, events, {action,receipt,text,correction=false,manual=false}={}) {
    if (!s) return [];
    let list=shape(events ?? []);
    if ((correction || question(action) || holdInquiry(s,action)) && list.length) throw Error('Read-only replies cannot change the scene.');
    if (manual && !list.length && !question(action)) list=inferManual(s,action,text);
    else if (!manual && !correction && !receipt && !list.length && !question(action) && !holdInquiry(s,action)) list=inferMove(s,action,text);
    if (!correction && forceIntent(s,action) && success(receipt,'Strength',['Athletics',''])) {
      if (list.length && list[0]!=='force') throw Error('Resolve the checked door first; stepping through is a separate action.');
      list=['force'];
    }
    if (!manual) list=reconcile(s,list,{action,text,record:!correction && !question(action) && !holdInquiry(s,action) && !receipt});
    const next=apply(s,list,{action,receipt});
    if (list[0]==='offer' && !/\b(?:hold|24[- ]hours?|twenty-four hours|sperrfrist)\b/iu.test(text)) throw Error('Vale must actually voice the offer.');
    if (list[0]==='accept' && !/\bvale\b.{0,90}\b(?:agrees|confirms|accepts|nods|nod|best.tigt|stimmt|nickt)\b/iu.test(text)) throw Error('Vale must visibly confirm the acceptance.');
    const why=conflict(next,text,s);
    if (why) throw Error(why);
    return list;
  }
  const redact = (s,text) => s.cardKnown ? text : String(text).replace(/\bA\.\s*Keir\b/giu,'[sealed name]');
  // What the model may see on this turn: a declared, possible reveal lifts its own redaction, so the reveal is
  // narrated from the real text instead of a "[sealed name]" placeholder turned into a physically redacted card.
  const revealing = (s,action) => !s.cardKnown && related(action,'card') && !obstacle(s,action,'card') ? {...s,cardKnown:true} : s;
  // What the player can see of the scene: where Eden is, the clock, and what play has already established.
  // Nothing from the private guide appears here; a fact shows only after the turn that made it true.
  const holdLabel = {offered:'Offered, not answered',accepted:'Accepted',declined:'Declined',withdrawn:'Withdrawn after the discrepancy'};
  function view(s) {
    const facts = [['Listening-room door', s.door === 'open' ? 'Open' : 'Locked']];
    if (s.access === 'supervised') facts.push(['Access','Supervised by Noor']);
    if (s.hold !== 'none') facts.push(['Vale’s hold', holdLabel[s.hold] ?? s.hold]);
    if (s.discrepancy) facts.push(['Discrepancy','Signed by Nessa']);
    if (s.card === 'sealed-with-noor') facts.push(['Index card','Filed separately with Noor']);
    else if (s.cardKnown) facts.push(['Index card','Read']);
    if (s.called) facts.push(['Caller','Reached']);
    if (s.heard) facts.push(['C-12 recording','Heard in full']);
    if (s.repair !== 'none') facts.push(['Splice', s.repair === 'audible' ? 'Audible' : 'Lost']);
    if (s.cassette === 'buyer') facts.push(['C-12','Went to the buyer at the handover']);
    return {location:rooms[s.room], time:clock(s.minute), deadline:{label:'Handover', at:clock(120), minutesLeft:Math.max(0,120 - s.minute)},
      facts:facts.map(([label,value])=>({label,value})),
      carried:[s.logs === 'Eden' && 'M-03 maintenance logs', s.cassette === 'Eden' && 'Cassette C-12'].filter(Boolean)};
  }
return Object.freeze({scenarioId,version,initial,state,view,packet,question,apply,settle,validateRoll,redact,revealing,conflict,renderHold,holdText,retime,clockConflict,misplaced});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SceneLog;
