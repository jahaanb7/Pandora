import { loadProfile, route } from '../lib/cascade.js';
const $ = s => document.querySelector(s);
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const tag = (kind, source) => `<span class="provenance" tabindex="0" role="note" aria-label="${kind}: ${esc(source)}">${kind}<span class="tip">${esc(source)}</span></span>`;
const computed = () => tag('COMPUTED', 'Derived from the displayed inputs; this is not a validated warning.');
const assumptions = [];
function input(id, label, value, min, max, step, kind = 'ASSUMED', source = 'Placeholder for this scenario; replace with local measurements.', type = 'number') {
  if (kind === 'ASSUMED') assumptions.push({ id, label, source });
  return `<div class="field"><label for="${id}">${label}</label>${tag(kind, source)}<input id="${id}" type="${type}" value="${value}" min="${min}" max="${max}" step="${step}">${type === 'range' ? `<output for="${id}" id="${id}-value">${value}</output>` : ''}</div>`;
}
function values(ids) { return Object.fromEntries(ids.map(id => [id, Number($('#' + id).value)])); }
function valid(container) { return [...container.querySelectorAll('input')].every(i => i.checkValidity()); }
export async function buildWorkbench({ blind, flood, places, onFlood }) {
  const [passes, weather] = await Promise.all(['passes', 'weather'].map(async n => { const r = await fetch(`data/${n}.json`); if (!r.ok) throw Error(`Cannot load ${n}`); return r.json(); }));
  $('#acquire').insertAdjacentHTML('beforeend', `<p class="act">Why nobody was warned</p><h3>Could satellites have warned us?</h3><div class="sensor-controls"><button id="radar-toggle" aria-pressed="true">Radar</button><button id="optical-toggle" aria-pressed="true">Clear optical</button></div><p>R: radar scenes · O: clear optical scenes. Blind months follow the cutoff ${passes.cutoff}.</p>${tag('MEASURED', 'Catalogue counts from pipeline/00_passes.py, stored in passes.json.')}<div id="pass-grid" class="month-grid"></div><p id="blind-readout"></p><p>Each tick is one catalogue pass. Forecast stays at <span class="number">${(blind.results.at(-1).p_filter * 100).toFixed(1)}%</span>.${computed()}</p>`);
  for (let i = 0; i < 85; i++) {
    const month = new Date(Date.UTC(2016, 9 + i, 1)).toISOString().slice(0, 7);
    const radar = passes.s1.filter(p => p.date.startsWith(month)).length, optical = passes.s2_clear.filter(p => p.date.startsWith(month)).length;
    $('#pass-grid').insertAdjacentHTML('beforeend', `<div class="month ${month > passes.cutoff.slice(0,7) ? 'blind-month' : ''}" data-month="${month}"><span>${month}</span><span class="radar">R ${radar}</span><span class="optical">O ${optical}</span>${month === passes.cutoff.slice(0,7) ? '<b>Cutoff</b>' : ''}<span class="ticks" aria-hidden="true"></span><span class="satellite" aria-hidden="true">⊞─◇─⊞</span></div>`);
  }
  const blindPasses = passes.s1.filter(p => p.date > passes.cutoff && p.date <= passes.failure);
  $('#blind-readout').textContent = `${blindPasses.length} radar scenes, 12-day repeat, all Sentinel-1A`;
  for (const sensor of ['radar', 'optical']) $(`#${sensor}-toggle`).onclick = e => { const show = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', show); $('#pass-grid').classList.toggle(`hide-${sensor}`, !show); };
  const motion = matchMedia('(prefers-reduced-motion: reduce)'); let passIndex = 0;
  const tick = () => {
    if (motion.matches || document.hidden || $('#scene').dataset.stage !== 'acquire') return;
    if (passIndex === passes.s1.length) { passIndex = 0; document.querySelectorAll('.ticks').forEach(e => e.textContent = ''); }
    const pass = passes.s1[passIndex++]; document.querySelector('.month.passing')?.classList.remove('passing');
    const cell = $(`[data-month="${pass.date.slice(0,7)}"]`); if (cell) { cell.classList.add('passing'); cell.querySelector('.ticks').textContent += 'ı'; }
  };
  setInterval(tick, 160);
  $('#track').insertAdjacentHTML('beforeend', `<div id="track-controls">${input('track-speed','Speed (m/yr)',15,0,200,.1,'PUBLISHED','15 m/yr moraine estimate; unverified, as noted in WORKBENCH.md.')}${input('baseline','Baseline (days)',5,1,730,1)}${input('track-noise','Noise sigma (m)',.35,.1,2,.01,'MEASURED','Held-out stable ground offsets from pipeline/02_offset_noise.py give about 0.35 m noise.')}${input('patches','Patches averaged',1,1,100,1)}</div><p>Pixel size: 10 m ${tag('MEASURED','Sentinel-2 optical pixel spacing used by the offset pipeline.')}</p><p id="detectability" aria-live="polite"></p>${computed()}<div id="signal-bars" role="img"><span>Signal</span><i id="signal-bar"></i><span>Noise after averaging</span><i id="noise-bar"></i></div><p id="moraine-case"></p><p>Averaging assumes independent patch errors.</p>`);
  let trackOutput;
  function track() {
    if (!valid($('#track-controls'))) return;
    const p = values(['track-speed','baseline','track-noise','patches']), noise = p['track-noise'] / Math.sqrt(p.patches), signal = p['track-speed'] * p.baseline / 365.25;
    trackOutput = { signal_m: signal, signal_pixels: signal / 10, effective_noise_m: noise, snr: signal / noise, shortest_baseline_days: p['track-speed'] ? 3 * noise * 365.25 / p['track-speed'] : null };
    $('#detectability').textContent = `${signal.toFixed(3)} m · ${(signal / 10).toFixed(3)} pixels · SNR ${(signal / noise).toFixed(2)} · shortest baseline for SNR 3: ${trackOutput.shortest_baseline_days === null ? 'never at zero speed' : Math.ceil(trackOutput.shortest_baseline_days) + ' days'}.`;
    const scale = Math.max(signal, noise); $('#signal-bar').style.width = `${100 * signal / scale}%`; $('#noise-bar').style.width = `${100 * noise / scale}%`;
    $('#signal-bars').setAttribute('aria-label', `Signal ${signal.toFixed(3)} metres; noise ${noise.toFixed(3)} metres.`);
    $('#moraine-case').textContent = `At 15 m/yr, motion over ${p.baseline} days is ${(15 * p.baseline / 365.25).toFixed(3)} m; SNR 3 needs at least ${Math.ceil(3 * noise * 365.25 / 15)} days with these noise and averaging settings.`;
  }
  $('#track-controls').oninput = track; track();
  $('#forecast-grid').className = 'month-grid';
  for (const row of blind.results) $('#forecast-grid').insertAdjacentHTML('beforeend', `<div class="month ${row.issue.startsWith(passes.failure.slice(0,7)) ? 'failure-month' : ''}"><span>${row.issue.slice(0,7)}</span><span class="${row.p_filter === 0 ? 'zero' : ''}">${(100 * row.p_filter).toFixed(1)}%</span>${tag('COMPUTED', `${row.issue}: blind_results.json, ${row.n_obs} observations, protocol ${blind.protocol}; probability of failure within 30 days.`)}${row.issue.startsWith(passes.failure.slice(0,7)) ? '<b>Lake fails</b>' : ''}</div>`);
  $('#forecast-stage').insertAdjacentHTML('beforeend', `<p class="act">What would have helped</p><h3>Monitoring requirements</h3><p>What would monitoring have to look like to give days of warning?</p><p>With about 0.35 m noise and 12-day radar revisit, no precursor was resolved at the real moraine.</p><form id="sandbox">${input('logA','Precursor strength (log A)',-3,-7,-2,.1)}${input('speed','Initial speed (m/yr)',15,5,30,.1)}${input('offset','Failure date offset (days)',0,-90,90,1)}${input('noise','Observation noise (m)',.35,.05,2,.05)}<div class="field"><label for="cadence">Revisit cadence (days)</label>${tag('ASSUMED','Synthetic observations every 5, 6 or 12 days.')}<select id="cadence"><option>5</option><option>6</option><option selected>12</option></select></div>${input('prior','Prior width (log units)',.6,.1,1.5,.1)}${input('seed','Seed',5,0,4294967295,1)}<button type="submit">Run sandbox</button><button type="reset">Reset sandbox</button></form><p>Offset sets an observation cutoff relative to the simulated failure. Later dates cannot postpone physical failure. Uses the last two years of weather.json. Priors are centred on the synthetic truth, so this is an optimistic test.</p><p>${tag('MEASURED', weather.source + '; daily temperatures from pipeline/04_weather.py.')} Weather forcing</p><p id="sandbox-status" role="status">Ready to run.</p><p id="sandbox-headline"></p>${computed()}<div id="sandbox-grid" class="month-grid"></div><p id="requirements">Run the sandbox to test noise and cadence requirements.</p>`);
  assumptions.push({ id:'cadence',label:'Revisit cadence (days)', source:'Synthetic observation interval.' });
  let worker, sandboxOutput = null, sandboxParams = null;
  const sandboxIds = ['logA','speed','offset','noise','cadence','prior','seed'];
  $('#sandbox').onsubmit = e => {
    e.preventDefault(); if (!valid($('#sandbox'))) return;
    worker?.terminate(); worker = new Worker(new URL('./forecast-worker.js', import.meta.url), { type:'module' });
    sandboxParams = values(sandboxIds); sandboxOutput = null; $('#sandbox-grid').replaceChildren(); $('#sandbox-headline').textContent = ''; $('#requirements').textContent = 'Testing monitoring requirements…'; $('#sandbox-status').textContent = 'Running 16 issue dates…'; $('#sandbox').setAttribute('aria-busy','true');
    worker.onmessage = ({ data }) => {
      if (data.done) { $('#sandbox-status').textContent = `Computed ${data.done} of 16 weeks; testing requirements…`; return; }
      $('#sandbox').setAttribute('aria-busy','false');
      if (data.error) { $('#sandbox-status').textContent = data.error; $('#requirements').textContent = 'No result for these inputs.'; worker.terminate(); return; }
      sandboxOutput = data.result;
      $('#sandbox-headline').textContent = sandboxOutput.crossing === null ? 'never crossed' : `first crossing of 25 percent: ${sandboxOutput.crossing} days before failure`;
      $('#sandbox-status').textContent = `Done. Synthetic failure date: ${sandboxOutput.failureDate}.`;
      $('#requirements').textContent = sandboxOutput.requirements;
      $('#sandbox-grid').innerHTML = sandboxOutput.cells.map(c => `<div class="month"><span>${c.lead} days before</span><span>P(30 d) ${(100*c.p30).toFixed(1)}%</span></div>`).join(''); worker.terminate();
    };
    worker.onerror = () => { $('#sandbox-status').textContent = 'Worker failed. Reset and try again.'; $('#sandbox').setAttribute('aria-busy','false'); worker.terminate(); };
    worker.postMessage({ params:sandboxParams, weather });
  };
  $('#sandbox').onreset = () => { worker?.terminate(); sandboxOutput = sandboxParams = null; $('#sandbox').setAttribute('aria-busy','false'); $('#sandbox-status').textContent = 'Ready to run.'; $('#sandbox-headline').textContent = ''; $('#sandbox-grid').replaceChildren(); $('#requirements').textContent = 'Run the sandbox to test noise and cadence requirements.'; };
  $('#flood-stage h2').insertAdjacentHTML('afterend', `<p class="act">What would have helped</p><p>How sure are the arrival times? Change the assumptions and see.</p><form id="flood-controls">${input('volume','Released volume (Mm³)',50,10,100,1,'PUBLISHED','About 50 Mm³ drained: Sattar et al., Science (2025).','range')}${input('duration','Duration (hours)',1.5,.5,4,.1,'ASSUMED',undefined,'range')}${input('roughness','Manning n',.07,.03,.12,.005,'ASSUMED',undefined,'range')}${input('width','Width scale',1,.5,2,.1,'ASSUMED',undefined,'range')}${input('debris','Debris fraction',.4,0,.6,.05,'ASSUMED','Bulks reported peak discharge only; this router does not change arrival or depth with debris fraction.','range')}<button type="reset">Reset flood</button></form><p id="flood-status" role="status"></p>${computed()}`);
  $('#impact-heading').textContent = 'Time to reach safe ground'; $('#impact .eyebrow').textContent = '05 / Plan';
  $('#impact-heading').insertAdjacentHTML('afterend', `<p>Where would a siren or a sensor need to be for people to have time?</p><div id="plan-controls">${input('alert','Alert delay (min)',10,0,240,1)}${input('evacuation','Evacuation time (min)',20,0,240,1)}</div><p>These times are placeholders. Replace them with local figures.</p>`);
  let margins;
  function plan() {
    if (!valid($('#plan-controls'))) return;
    const {alert, evacuation} = values(['alert','evacuation']);
    margins = places.map(p => ({ name:p.name, arrival_min:p.arrival_min, depth_m:p.peak_depth_m, margin_min:p.arrival_min === null ? null : p.arrival_min-alert-evacuation }));
    $('#places').innerHTML = places.map((p,i) => `<div><h3>${p.name}</h3><p>${p.approx ? 'Position approximate. ' : ''}${tag('MEASURED', p.source + '; location from places.json.')} ${p.km.toFixed(1)} km</p><p>Modelled arrival: ${p.arrival_min === null ? 'not reached in 4 hours' : p.arrival_min.toFixed(1)+' min'}. Modelled depth in the river channel: ${p.peak_depth_m.toFixed(1)} m. ${computed()}</p><p class="margin ${margins[i].margin_min < 0 ? 'short' : ''}">${margins[i].margin_min === null ? '◇ No arrival in model window' : margins[i].margin_min >= 0 ? '○ margin '+Math.round(margins[i].margin_min)+' min' : '◆ short by '+Math.round(-margins[i].margin_min)+' min'}</p></div>`).join('');
  }
  $('#plan-controls').oninput = plan; plan();
  const floodIds = ['volume','duration','roughness','width','debris']; let timer, routeOutput = null, appliedFlood = values(floodIds);
  function reroute() {
    const p = values(floodIds); const stations = [...new Set([10,20,30,40,50,60,70,...places.map(p => p.km)])];
    routeOutput = route(loadProfile(flood), { V_w:p.volume*1e6,T_s:p.duration*3600,n:p.roughness,Cv:p.debris,widthScale:p.width,snapEvery:60,stations }); appliedFlood = p;
    flood.frames = routeOutput.snapshots; flood.stations = routeOutput;
    places.forEach(p => { p.arrival_min = routeOutput.arrival_min[p.km]; p.peak_depth_m = routeOutput.peak_h_m[p.km]; });
    $('#stations').innerHTML = stations.map(km => `<tr><td>${km.toFixed(1)}</td><td>${routeOutput.arrival_min[km]?.toFixed(1) ?? '—'}</td><td>${Math.round(routeOutput.peak_Q_bulked[km]).toLocaleString('en')}</td><td>${routeOutput.peak_h_m[km].toFixed(1)}</td></tr>`).join('');
    plan(); onFlood(); $('#flood-status').textContent = 'Updated. Peak discharge includes debris bulking.';
  }
  function queueFlood() { floodIds.forEach(id => $(`#${id}-value`).textContent = $('#'+id).value); clearTimeout(timer); $('#flood-status').textContent = 'Updating…'; timer = setTimeout(reroute,150); }
  $('#flood-controls').oninput = queueFlood; $('#flood-controls').onreset = () => setTimeout(queueFlood,0);
  // Keep the committed opening intact; the live router takes over on the first edit.
  $('#stations').closest('table').querySelector('tr').insertAdjacentHTML('beforeend','<th scope="col">depth m</th>');
  [...$('#stations').rows].forEach((r,i) => r.insertCell().textContent = flood.stations.peak_h_m?.[(i+1)*10]?.toFixed(1) ?? '—');
  $('#impact').insertAdjacentHTML('beforeend', '<h3>What a real programme would add</h3><p>In-lake level gauge, moraine tilt and seismic sensors, InSAR as a second channel, and calibration against the observed arrival at Chungthang.</p><button data-drawer="limits">Limits</button>');
  const constants = { forecast_particles:160, weather_days:730, gamma:.5, gamma_prior:[0,1], failure_speed_m_day:2, issue_step_days:7, issue_count:16, probability_threshold:.25, flood_hours:4, snapshots_seconds:60, patch_errors:'independent', channel_width:'25–60 m by elevation', arrival_threshold_m3s:1, wet_front_depth_m:.1 };
  const scenario = () => ({ version:1, sources:['passes.json','blind_results.json','places.json','weather.json','flood.json'], track:{parameters:values(['track-speed','baseline','track-noise','patches']),pixel_m:10,outputs:trackOutput}, forecast:{inputs:values(sandboxIds),run_parameters:sandboxParams,outputs:sandboxOutput}, flood:{parameters:appliedFlood,pending_parameters:values(floodIds),outputs:routeOutput ?? flood.stations,frames:flood.frames}, plan:{parameters:values(['alert','evacuation']),outputs:margins}, assumptions:constants, blind_results:blind });
  const command = () => { const p = appliedFlood; return `python - <<'PY'\nfrom sim import cascade as K\np = K.load_path("data/processed/flowpath.json")\nbase_w = K.defaults["width_m"]\nr = K.route(p, ${p.volume*1e6}, ${p.duration*3600}, n=${p.roughness}, Cv=${p.debris}, width=lambda z: base_w(z) * ${p.width}, t_end_s=4 * 3600, stations_km=(10,20,30,40,50,60,70,${places.map(p=>p.km).join(',')}))\nprint(r)\nPY`; };
  document.body.insertAdjacentHTML('beforeend', `<dialog id="drawer" aria-labelledby="drawer-title"><button id="drawer-close">Close</button><h2 id="drawer-title"></h2><div id="drawer-content"></div></dialog>`);
  let opener;
  document.querySelectorAll('[data-drawer]').forEach(button => button.onclick = () => {
    opener = button; const kind = button.dataset.drawer; $('#drawer-title').textContent = button.textContent;
    if (kind === 'reproduce') {
      $('#drawer-content').innerHTML = '<p>Cascade command, run from the repository root. The synthetic forecast uses the JavaScript seed and is recorded separately in the JSON.</p><pre id="python-command"></pre><button id="copy-scenario">Copy JSON</button><button id="download-scenario">Download scenario</button><p id="copy-status" role="status"></p><pre id="scenario-json"></pre>';
      const json = JSON.stringify(scenario(), (key,value) => ArrayBuffer.isView(value) ? Array.from(value) : value, 2);
      $('#python-command').textContent = command(); $('#scenario-json').textContent = json;
      $('#copy-scenario').onclick = async () => { try { await navigator.clipboard.writeText(json); $('#copy-status').textContent='Copied.'; } catch { $('#copy-status').textContent='Clipboard unavailable. Download the scenario instead.'; } };
      $('#download-scenario').onclick = () => { const url=URL.createObjectURL(new Blob([json],{type:'application/json'})); const a=document.createElement('a'); a.href=url; a.download='pandora-scenario.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); };
    } else if (kind === 'assumptions') $('#drawer-content').innerHTML = `<p>Scenario choices are unvalidated. Published or measured defaults become scenario choices when edited.</p><table><thead><tr><th>Parameter</th><th>Value and source</th></tr></thead><tbody>${assumptions.map(a=>`<tr><td>${a.label}</td><td>${$('#'+a.id).value}. ${a.source}</td></tr>`).join('')}${Object.entries(constants).map(([k,v])=>`<tr><td>${k.replaceAll('_',' ')}</td><td>${esc(JSON.stringify(v))} · ASSUMED model setting</td></tr>`).join('')}</tbody></table>`;
    else $('#drawer-content').innerHTML = '<p>This is decision support for people who plan warnings, not an early-warning system. Our blind test gave no warning. One event only; the flood model is 1-D and unvalidated. The river path is about 68 km to the approximate Chungthang point versus roughly 63 km in published sources. Our D8 path on a 60 m DEM runs longer, so arrival times are biased late and must be checked before any operational use. No population or building data. Not for operational warning.</p><h3>What a real programme would add</h3><p>In-lake level gauge and tilt/seismic sensors on the moraine for real-time detection, InSAR as a second channel, and calibration against the observed arrival time at Chungthang. Reports put arrival at about 00:00 to 00:30 local on 4 October 2023; breach time is not pinned down.</p>';
    $('#drawer').showModal(); $('#drawer-close').focus();
  });
  $('#drawer-close').onclick = () => $('#drawer').close(); $('#drawer').onclose = () => opener?.focus();
}
