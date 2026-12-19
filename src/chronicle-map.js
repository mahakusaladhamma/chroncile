// The city map: places are nodes, routes are edges weighted by their distance in kilometres.
// Pure functions: the caller persists the returned table. The map lives in table.world.map:
// { places: [{ id, name, kind, x, y, note, hidden, known }], routes: [{ id, a, b, km }], at: { sheetId: placeId } }
// x and y are kilometres on a flat plane (y grows southwards), so a straight line between two places is a real distance.
// A hidden place is known only to the Storyteller and to the characters listed in known; the others are public.
const ChronicleMap = (() => {
  const limits = Object.freeze({ places: 150, routes: 400, name: 48, note: 200, km: 1000, coord: 1000 });
  const kinds = Object.freeze({
    home: { label: 'Home', icon: '⌂' }, haven: { label: 'Haven', icon: '☾' }, elysium: { label: 'Elysium', icon: '♜' },
    bar: { label: 'Bar or club', icon: '♫' }, shop: { label: 'Shop', icon: '¤' }, work: { label: 'Work', icon: '▣' },
    hospital: { label: 'Hospital', icon: '✚' }, police: { label: 'Police', icon: '★' }, church: { label: 'Church', icon: '✝' },
    park: { label: 'Park', icon: '♣' }, station: { label: 'Station', icon: 'Ⓢ' }, district: { label: 'District', icon: '◇' },
    danger: { label: 'Danger', icon: '!' }, other: { label: 'Place', icon: '•' } });
  // Door-to-door speeds for a city at night, with the time it takes to get going (wait for a train, find parking).
  const modes = Object.freeze({
    walk: { label: 'On foot', verb: 'walks', kmh: 4.8, start: 0 },
    transit: { label: 'Subway or bus', verb: 'takes the subway', kmh: 22, start: 8 },
    car: { label: 'Car or taxi', verb: 'drives', kmh: 24, start: 5 } });
  // Roads are not straight: a new route starts at the straight line times this factor.
  const detour = 1.3;
  const fail = message => { throw Error(message); };
  const text = (value, max, label, required = true) => {
    if (value == null || value === '') return required ? fail(label + ' is required.') : '';
    if (typeof value !== 'string') fail(label + ' must be text.');
    const trimmed = value.trim().replace(/\s+/gu, ' ');
    if (required && !trimmed) fail(label + ' is required.');
    if (trimmed.length > max) fail(label + ' is too long (at most ' + max + ' characters).');
    return trimmed;
  };
  const round = (value, step = 100) => Math.round(value * step) / step;
  const world = table => (table?.world && typeof table.world === 'object') ? table.world : {};
  const map = table => world(table).map && typeof world(table).map === 'object' ? world(table).map : {};
  const places = table => Array.isArray(map(table).places) ? map(table).places : [];
  const routes = table => Array.isArray(map(table).routes) ? map(table).routes : [];
  const positions = table => map(table).at && typeof map(table).at === 'object' ? map(table).at : {};
  const place = (table, id) => places(table).find(item => item.id === id) ?? null;
  const withMap = (table, patch) => ({ ...table, world: { ...world(table), map: { ...map(table), ...patch } } });
  const hasMap = table => places(table).length > 0;
  const kind = value => Object.hasOwn(kinds, value) ? value : 'other';
  function coordinate(value, label) {
    const number = typeof value === 'string' ? Number(value.trim().replace(',', '.')) : value;
    if (!Number.isFinite(number) || Math.abs(number) > limits.coord) fail(label + ' must be a number of kilometres.');
    return round(number);
  }
  function distance(input) {
    const number = typeof input === 'string' ? Number(input.trim().replace(',', '.')) : input;
    if (!Number.isFinite(number) || number <= 0 || number > limits.km) fail('Enter a distance in kilometres, for example 2.5.');
    return round(number, 10) || 0.1;
  }
  const straight = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // What a new route between two places starts at: the straight line plus the detour of real streets.
  const suggestedKm = (a, b) => Math.max(0.1, round(straight(a, b) * detour, 10));

  function addPlace(table, input, id) {
    if (places(table).length >= limits.places) fail('The map is full (at most ' + limits.places + ' places).');
    const name = text(input?.name, limits.name, 'Name');
    if (places(table).some(item => item.name.toLowerCase() === name.toLowerCase())) fail('The map already has a place called ' + name + '.');
    const item = { id, name, kind: kind(input?.kind), x: coordinate(input?.x ?? 0, 'East'), y: coordinate(input?.y ?? 0, 'South'),
      note: text(input?.note ?? '', limits.note, 'Note', false), hidden: Boolean(input?.hidden), known: [...new Set(input?.known ?? [])] };
    return withMap(table, { places: [...places(table), item] });
  }
  function updatePlace(table, id, patch) {
    const current = place(table, id) ?? fail('That place is no longer on the map.');
    const next = { ...current };
    if (patch.name !== undefined) {
      next.name = text(patch.name, limits.name, 'Name');
      if (places(table).some(item => item.id !== id && item.name.toLowerCase() === next.name.toLowerCase())) fail('The map already has a place called ' + next.name + '.');
    }
    if (patch.kind !== undefined) next.kind = kind(patch.kind);
    if (patch.note !== undefined) next.note = text(patch.note, limits.note, 'Note', false);
    if (patch.x !== undefined) next.x = coordinate(patch.x, 'East');
    if (patch.y !== undefined) next.y = coordinate(patch.y, 'South');
    if (patch.hidden !== undefined) next.hidden = Boolean(patch.hidden);
    if (patch.known !== undefined) next.known = [...new Set(patch.known)];
    return withMap(table, { places: places(table).map(item => item.id === id ? next : item) });
  }
  function removePlace(table, id) {
    if (!place(table, id)) return table;
    const at = Object.fromEntries(Object.entries(positions(table)).filter(([, placeId]) => placeId !== id));
    return withMap(table, { places: places(table).filter(item => item.id !== id), routes: routes(table).filter(item => item.a !== id && item.b !== id), at });
  }
  // A character learns of a hidden place, for example when they arrive there or someone gives them the address.
  function reveal(table, id, sheetIds) {
    const current = place(table, id) ?? fail('That place is no longer on the map.');
    if (!current.hidden) return table;
    return updatePlace(table, id, { known: [...current.known, ...sheetIds] });
  }
  const routeBetween = (table, a, b) => routes(table).find(item => (item.a === a && item.b === b) || (item.a === b && item.b === a)) ?? null;
  function addRoute(table, a, b, km, id) {
    const from = place(table, a); const to = place(table, b);
    if (!from || !to) fail('Choose two places on the map.');
    if (a === b) fail('A route needs two different places.');
    if (routeBetween(table, a, b)) fail(from.name + ' and ' + to.name + ' are already connected.');
    if (routes(table).length >= limits.routes) fail('The map has too many routes (at most ' + limits.routes + ').');
    return withMap(table, { routes: [...routes(table), { id, a, b, km: km == null || km === '' ? suggestedKm(from, to) : distance(km) }] });
  }
  function updateRoute(table, id, km) {
    if (!routes(table).some(item => item.id === id)) fail('That route is no longer on the map.');
    return withMap(table, { routes: routes(table).map(item => item.id === id ? { ...item, km: distance(km) } : item) });
  }
  const removeRoute = (table, id) => withMap(table, { routes: routes(table).filter(item => item.id !== id) });
  function setPosition(table, sheetId, placeId) {
    const at = { ...positions(table) };
    if (placeId == null) delete at[sheetId];
    else { if (!place(table, placeId)) fail('That place is no longer on the map.'); at[sheetId] = placeId; }
    return withMap(table, { at });
  }
  // Removes every place, route and position: the map starts empty again.
  function clear(table) {
    if (!('map' in world(table))) return table;
    const { map: _gone, ...rest } = world(table);
    return { ...table, world: rest };
  }
  const positionOf = (table, sheetId) => place(table, positions(table)[sheetId]);
  // Which places a character knows: every public place, and hidden ones they were shown. No character means the Storyteller.
  const knows = (item, sheetId) => !item.hidden || (sheetId != null && item.known.includes(sheetId));
  const visiblePlaces = (table, sheetId) => sheetId === undefined ? places(table) : places(table).filter(item => knows(item, sheetId));

  // Shortest route by distance (Dijkstra). With a set of allowed places, the search stays on them.
  function shortestPath(graph, from, to) {
    const ids = new Set(graph.places.map(item => item.id));
    if (!ids.has(from) || !ids.has(to)) return null;
    if (from === to) return { path: [from], km: 0, legs: [] };
    const next = new Map([...ids].map(id => [id, []]));
    for (const route of graph.routes) if (ids.has(route.a) && ids.has(route.b)) { next.get(route.a).push([route.b, route]); next.get(route.b).push([route.a, route]); }
    const best = new Map([[from, 0]]); const back = new Map(); const done = new Set();
    while (true) {
      let current = null;
      for (const [id, km] of best) if (!done.has(id) && (current == null || km < best.get(current))) current = id;
      if (current == null) return null;
      if (current === to) break;
      done.add(current);
      for (const [id, route] of next.get(current)) {
        const km = best.get(current) + route.km;
        if (!done.has(id) && (!best.has(id) || km < best.get(id) - 1e-9)) { best.set(id, km); back.set(id, [current, route]); }
      }
    }
    const path = [to]; const legs = [];
    for (let id = to; id !== from;) { const [prev, route] = back.get(id); legs.unshift(route); path.unshift(prev); id = prev; }
    return { path, km: round(best.get(to), 10), legs };
  }
  const graphFor = (table, sheetId) => {
    const shown = visiblePlaces(table, sheetId);
    const ids = new Set(shown.map(item => item.id));
    return { places: shown, routes: routes(table).filter(item => ids.has(item.a) && ids.has(item.b)) };
  };
  const route = (table, from, to, sheetId) => shortestPath(graphFor(table, sheetId), from, to);
  function minutes(km, mode = 'walk') {
    const speed = modes[mode] ?? fail('Choose how to travel.');
    if (km <= 0) return 0;
    return Math.max(1, Math.round(speed.start + km / speed.kmh * 60));
  }
  const times = km => Object.fromEntries(Object.keys(modes).map(mode => [mode, minutes(km, mode)]));
  // Moves characters along the shortest route they know. Returns the new table and what the journal needs.
  function travel(table, sheetIds, to, mode = 'walk') {
    if (!Array.isArray(sheetIds) || !sheetIds.length) fail('Choose who travels.');
    if (!Object.hasOwn(modes, mode)) fail('Choose how to travel.');
    const target = place(table, to) ?? fail('That place is no longer on the map.');
    const starts = new Set(sheetIds.map(id => positions(table)[id] ?? null));
    if (starts.size !== 1 || starts.has(null)) fail(sheetIds.length > 1 ? 'Travelling together needs everyone at the same place.' : 'Set where the character is first.');
    const from = [...starts][0];
    if (from === to) fail('Already at ' + target.name + '.');
    // Everyone who travels must know the way: the route uses only places all of them know.
    const known = { places: places(table).filter(item => sheetIds.every(id => knows(item, id)) || item.id === to), routes: routes(table) };
    known.routes = known.routes.filter(item => known.places.some(p => p.id === item.a) && known.places.some(p => p.id === item.b));
    const found = shortestPath(known, from, to) ?? fail('No known route leads from ' + place(table, from).name + ' to ' + target.name + '.');
    let next = table;
    for (const id of sheetIds) next = setPosition(next, id, to);
    next = reveal(next, to, sheetIds);
    return { table: next, from: place(table, from), to: target, km: found.km, minutes: minutes(found.km, mode), path: found.path.map(id => place(table, id).name), mode };
  }

  // What a player sees: places their character knows, the routes between them, and where they are.
  function publicView(table, sheetId) {
    if (!hasMap(table)) return null;
    const graph = graphFor(table, sheetId ?? null);
    const here = sheetId ? positions(table)[sheetId] ?? null : null;
    return { places: graph.places.map(({ id, name, kind: k, x, y, note }) => ({ id, name, kind: k, x, y, note })),
      routes: graph.routes.map(({ id, a, b, km }) => ({ id, a, b, km })), here: graph.places.some(item => item.id === here) ? here : null };
  }
  // For the Storyteller model: where the acting character is and how far the places they know are.
  function storytellerView(table, sheetId) {
    if (!hasMap(table) || sheetId == null) return null;
    const here = positionOf(table, sheetId);
    if (!here) return null;
    const graph = graphFor(table, sheetId);
    const near = graph.places.filter(item => item.id !== here.id).map(item => ({ item, found: shortestPath(graph, here.id, item.id) }))
      .filter(row => row.found).sort((a, b) => a.found.km - b.found.km).slice(0, 8)
      .map(({ item, found }) => item.name + ' (' + kinds[item.kind].label.toLowerCase() + ') — ' + found.km + ' km, ' + minutes(found.km, 'walk') + ' min on foot, ' + minutes(found.km, 'transit') + ' min by subway, ' + minutes(found.km, 'car') + ' min by car');
    return { location: here.name + (here.note ? ' — ' + here.note : ''), ...(near.length ? { knownPlaces: near } : {}) };
  }

  // A starter map of Brooklyn: neighbourhoods at their real positions, joined to their neighbours.
  const brooklynSpots = [
    ['Greenpoint', 40.7300, -73.9510, 'district'], ['Williamsburg', 40.7081, -73.9571, 'district'], ['Bushwick', 40.6944, -73.9213, 'district'],
    ['Bedford-Stuyvesant', 40.6872, -73.9418, 'district'], ['DUMBO', 40.7033, -73.9881, 'district'], ['Brooklyn Heights', 40.6960, -73.9960, 'district'],
    ['Downtown Brooklyn', 40.6920, -73.9850, 'district'], ['Fort Greene', 40.6892, -73.9742, 'district'], ['Red Hook', 40.6734, -74.0083, 'district'],
    ['Park Slope', 40.6710, -73.9814, 'district'], ['Prospect Park', 40.6602, -73.9690, 'park'], ['Crown Heights', 40.6694, -73.9422, 'district'],
    ['Sunset Park', 40.6455, -74.0124, 'district'], ['Flatbush', 40.6415, -73.9594, 'district'], ['East New York', 40.6590, -73.8759, 'district'],
    ['Bay Ridge', 40.6264, -74.0299, 'district'], ['Coney Island', 40.5755, -73.9707, 'district'], ['Brighton Beach', 40.5776, -73.9614, 'district']];
  const brooklynLinks = [
    ['Greenpoint', 'Williamsburg'], ['Williamsburg', 'Bushwick'], ['Williamsburg', 'Bedford-Stuyvesant'], ['Williamsburg', 'Fort Greene'], ['Williamsburg', 'DUMBO'],
    ['Bushwick', 'Bedford-Stuyvesant'], ['Bushwick', 'East New York'], ['Bedford-Stuyvesant', 'Fort Greene'], ['Bedford-Stuyvesant', 'Crown Heights'],
    ['DUMBO', 'Brooklyn Heights'], ['DUMBO', 'Downtown Brooklyn'], ['Brooklyn Heights', 'Downtown Brooklyn'], ['Brooklyn Heights', 'Red Hook'],
    ['Downtown Brooklyn', 'Fort Greene'], ['Downtown Brooklyn', 'Park Slope'], ['Fort Greene', 'Crown Heights'], ['Red Hook', 'Park Slope'], ['Red Hook', 'Sunset Park'],
    ['Park Slope', 'Prospect Park'], ['Park Slope', 'Sunset Park'], ['Crown Heights', 'Prospect Park'], ['Crown Heights', 'East New York'], ['Crown Heights', 'Flatbush'],
    ['Prospect Park', 'Flatbush'], ['Flatbush', 'East New York'], ['Flatbush', 'Brighton Beach'], ['Sunset Park', 'Bay Ridge'], ['Bay Ridge', 'Coney Island'],
    ['Coney Island', 'Brighton Beach']];
  // Latitude and longitude to kilometres east and south of a point in the north-west of the borough.
  function project(lat, lon, origin = [40.735, -74.04]) {
    const east = (lon - origin[1]) * 111.32 * Math.cos(origin[0] * Math.PI / 180);
    const south = (origin[0] - lat) * 110.57;
    return { x: round(east), y: round(south) };
  }
  function loadBrooklyn(table, newId) {
    let next = table;
    const ids = new Map();
    for (const [name, lat, lon, k] of brooklynSpots) {
      if (places(next).some(item => item.name.toLowerCase() === name.toLowerCase())) { ids.set(name, places(next).find(item => item.name.toLowerCase() === name.toLowerCase()).id); continue; }
      const id = newId(); ids.set(name, id);
      next = addPlace(next, { name, kind: k, ...project(lat, lon) }, id);
    }
    for (const [a, b] of brooklynLinks) if (!routeBetween(next, ids.get(a), ids.get(b))) next = addRoute(next, ids.get(a), ids.get(b), null, newId());
    return next;
  }

  // Older saves and edits can leave a map that the strict check refuses: places from before hidden/known existed,
  // a known character who is gone, an unknown kind, a position or route that points nowhere. Repair fills in the
  // defaults and drops dangling references, so a backup never fails over them. Returns the same object when sound.
  function repair(value, sheetIds = new Set()) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const clip = (input, max) => typeof input === 'string' ? input.trim().replace(/\s+/gu, ' ').slice(0, max) : '';
    const spot = input => { const number = Number(input); return Number.isFinite(number) ? round(Math.max(-limits.coord, Math.min(limits.coord, number))) : 0; };
    const names = new Set(), ids = new Set();
    const list = (Array.isArray(value.places) ? value.places : []).flatMap(item => {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || ids.has(item.id)) return [];
      const name = clip(item.name, limits.name);
      if (!name || names.has(name.toLowerCase())) return [];
      ids.add(item.id); names.add(name.toLowerCase());
      return [{ ...item, name, kind: kind(item.kind), x: spot(item.x), y: spot(item.y), note: clip(item.note, limits.note), hidden: item.hidden === true,
        known: [...new Set(Array.isArray(item.known) ? item.known : [])].filter(id => sheetIds.has(id)) }];
    }).slice(0, limits.places);
    const kept = new Set(list.map(item => item.id)), seen = new Set();
    const lines = (Array.isArray(value.routes) ? value.routes : []).filter(item => item && typeof item.id === 'string' && !seen.has(item.id) && seen.add(item.id) &&
      kept.has(item.a) && kept.has(item.b) && item.a !== item.b && Number.isFinite(item.km) && item.km > 0 && item.km <= limits.km).slice(0, limits.routes);
    const at = value.at && typeof value.at === 'object' && !Array.isArray(value.at)
      ? Object.fromEntries(Object.entries(value.at).filter(([sheet, placeId]) => sheetIds.has(sheet) && kept.has(placeId))) : {};
    const next = { ...(value.places !== undefined || list.length ? { places: list } : {}), ...(value.routes !== undefined || lines.length ? { routes: lines } : {}), ...(value.at !== undefined ? { at } : {}) };
    return JSON.stringify(next) === JSON.stringify(value) ? value : next;
  }
  // Checks a map from a backup against the sheets it may refer to.
  function validate(value, sheetIds = new Set()) {
    if (value === undefined) return;
    const ok = (condition, message) => { if (!condition) fail(message); };
    ok(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => ['places', 'routes', 'at'].includes(key)), 'Invalid map data.');
    const list = value.places ?? []; const lines = value.routes ?? []; const at = value.at ?? {};
    ok(Array.isArray(list) && list.length <= limits.places && Array.isArray(lines) && lines.length <= limits.routes && at && typeof at === 'object' && !Array.isArray(at), 'Invalid map data.');
    const ids = new Set();
    for (const item of list) {
      ok(item && typeof item.id === 'string' && !ids.has(item.id) && typeof item.name === 'string' && item.name.trim() && item.name.length <= limits.name &&
        Object.hasOwn(kinds, item.kind) && Number.isFinite(item.x) && Math.abs(item.x) <= limits.coord && Number.isFinite(item.y) && Math.abs(item.y) <= limits.coord &&
        typeof item.note === 'string' && item.note.length <= limits.note && typeof item.hidden === 'boolean' && Array.isArray(item.known) && item.known.every(id => sheetIds.has(id)), 'Invalid place on the map.');
      ids.add(item.id);
    }
    const seen = new Set();
    for (const item of lines) {
      ok(item && typeof item.id === 'string' && !seen.has(item.id) && ids.has(item.a) && ids.has(item.b) && item.a !== item.b && Number.isFinite(item.km) && item.km > 0 && item.km <= limits.km, 'Invalid route on the map.');
      seen.add(item.id);
    }
    ok(Object.entries(at).every(([sheet, placeId]) => sheetIds.has(sheet) && ids.has(placeId)), 'Invalid position on the map.');
  }
  return Object.freeze({ limits, kinds, modes, detour, places, routes, positions, place, hasMap, addPlace, updatePlace, removePlace, reveal, routeBetween, addRoute, updateRoute, removeRoute,
    suggestedKm, clear, setPosition, positionOf, knows, visiblePlaces, shortestPath, route, minutes, times, travel, publicView, storytellerView, project, loadBrooklyn, repair, validate });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleMap;
