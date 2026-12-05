// An isolated one-shot model workbench. Nothing here writes a chronicle or storage.
(() => {
  const ui = id => document.getElementById(id);
  const api = ChronicleStoryteller, dialog = ui('llm-lab');
  const defaults = new Map(), models = { key:'', list:[] };
  let operation = null, initialized = false;
  function setBusy(busy, generation = false) {
    for (const id of ['lab-provider','lab-endpoint','lab-model','lab-refresh','lab-run','lab-clear']) ui(id).disabled = busy;
    ui('lab-stop').hidden = !(busy && generation);
  }
  function stop(message) {
    if (!operation) return;
    operation.abort();
    operation = null;
    setBusy(false);
    ui('lab-status').textContent = message;
  }
  function useModels(list, selected = '') {
    const picker = ui('lab-model');
    picker.replaceChildren();
    for (const [value,label] of [['', 'Choose a model'], ...list.map(name=>[name,name])]) {
      const row = document.createElement('option');
      row.value = value;
      row.textContent = label;
      picker.append(row);
    }
    picker.value = list.includes(selected) ? selected : '';
  }
  const provider = () => ui('lab-provider').value;
  const endpoint = () => api.normalizeEndpoint(ui('lab-endpoint').value,provider());
  const selectionKey = () => JSON.stringify([provider(),endpoint()]);
  function resetModels() { models.key = ''; models.list = []; useModels([]); }
  function result(value) {
    ui('lab-result').hidden = !value;
    ui('lab-metrics').textContent = value ? [
      'Latency: ' + Math.round(value.elapsedMs) + ' ms',
      ...(value.finish ? ['Finish: ' + value.finish] : []),
      ...(Number.isFinite(value.usage?.prompt_tokens) ? ['Input: ' + value.usage.prompt_tokens + ' tokens'] : []),
      ...(Number.isFinite(value.usage?.completion_tokens) ? ['Output: ' + value.usage.completion_tokens + ' tokens'] : []),
      ...(Number.isFinite(value.timings?.predicted_per_second) ? [value.timings.predicted_per_second.toFixed(1) + ' tokens/s'] : []),
      'Thinking requested: ' + (value.thinking === undefined ? 'server default' : value.thinking ? 'on' : 'off')
    ].join(' · ') : '';
    ui('lab-answer').textContent = value ? value.answer || 'No final text returned. Check the finish reason and raw response.' : '';
    ui('lab-reasoning').textContent = value ? value.reasoning || 'This server did not return reasoning for the request. The model or server may not expose it or may ignore the setting.' : '';
    ui('lab-reasoning-section').open = Boolean(value?.reasoning);
    ui('lab-request').textContent = value ? JSON.stringify(value.request,null,2) : '';
    ui('lab-response').textContent = value ? JSON.stringify(value.response,null,2) : '';
  }
  function getProfile() {
    const profile = Object.fromEntries([...defaults].filter(([,input])=>input.value !== '').map(([key,input])=>[key,input.valueAsNumber]));
    const flag = ui('lab-thinking').value;
    if (flag) profile.thinking = flag === 'on';
    return api.normalizeProfile(profile);
  }
  function init() {
    if (initialized) return;
    initialized = true;
    const saved = typeof aiSettings !== 'undefined' ? aiSettings : {};
    ui('lab-provider').value = saved.provider === 'llamacpp' ? 'llamacpp' : 'local';
    ui('lab-endpoint').value = saved.endpoint || api.defaultEndpoint(provider());
    useModels([]);
    for (const [key,label,min,max,step] of api.profileFields) {
      const field = document.createElement('label'), input = document.createElement('input');
      Object.assign(input,{type:'number',min,max,step,placeholder:key === 'max_tokens' ? '1024' : 'Server default'});
      field.textContent = label;
      field.append(input);
      ui('lab-profile').append(field);
      defaults.set(key,input);
    }
  }
  ui('nav-llm-lab').onclick = () => { init(); dialog.showModal(); };
  ui('lab-close').onclick = () => { stop('Test stopped.'); dialog.close(); };
  dialog.addEventListener('cancel',()=>stop('Test stopped.'));
  dialog.addEventListener('close',()=>{ if (!dialog.open) stop('Test stopped.'); });
  ui('lab-stop').onclick = () => stop('Test stopped.');
  ui('lab-provider').onchange = () => { ui('lab-endpoint').value = api.defaultEndpoint(provider()); resetModels(); };
  ui('lab-endpoint').oninput = resetModels;
  ui('lab-core').onclick = () => { ui('lab-system').value = api.SYSTEM_PROMPT; };
  ui('lab-clear').onclick = () => { result(null); ui('lab-status').textContent = ''; };
  ui('lab-refresh').onclick = async () => {
    if (operation) return;
    const run = new AbortController();
    operation = run;
    setBusy(true);
    ui('lab-status').textContent = 'Looking for local models…';
    const timeout = setTimeout(()=>run.abort(),15000);
    try {
      const key = selectionKey(), selected = ui('lab-model').value;
      const list = await api.listModels({provider:provider(),endpoint:endpoint(),signal:run.signal});
      if (operation !== run) return;
      models.key = key;
      models.list = list;
      useModels(list,selected || (typeof aiSettings !== 'undefined' ? aiSettings.model : ''));
      ui('lab-status').textContent = list.length ? list.length + ' models found.' : 'No text models found.';
    } catch (error) {
      if (operation === run) { resetModels(); ui('lab-status').textContent = run.signal.aborted ? 'Model lookup timed out.' : error.message; }
    } finally { clearTimeout(timeout); if (operation === run) { operation = null; setBusy(false); } }
  };
  ui('lab-form').addEventListener('submit',async event => {
    event.preventDefault();
    if (operation) return;
    if (typeof aiRun !== 'undefined' && aiRun) { ui('lab-status').textContent = 'Finish or stop the active Storyteller reply first.'; return; }
    const run = new AbortController();
    operation = run;
    setBusy(true,true);
    result(null);
    const timeout = setTimeout(()=>run.abort(),180000);
    try {
      if (models.key !== selectionKey() || !models.list.includes(ui('lab-model').value)) throw Error('Load models and choose one for this endpoint first.');
      ui('lab-status').textContent = 'Waiting for the local server…';
      const value = await api.runLab({provider:provider(),endpoint:endpoint(),model:ui('lab-model').value,
        systemPrompt:ui('lab-system').value,prompt:ui('lab-input').value,profile:getProfile(),json:ui('lab-json').checked,signal:run.signal});
      if (operation !== run) return;
      result(value);
      ui('lab-status').textContent = 'Test finished. No game state was changed.';
    } catch (error) {
      if (operation === run) ui('lab-status').textContent = run.signal.aborted ? 'Test timed out.' : error.message;
    } finally { clearTimeout(timeout); if (operation === run) { operation = null; setBusy(false); } }
  });
})();
