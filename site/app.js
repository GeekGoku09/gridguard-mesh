const state = { page: 'overview', assets: [], status: {}, events: [], incidents: [], audit: [] };
const STATIC_MODE = !['localhost','127.0.0.1'].includes(location.hostname);
const STATIC_STORAGE_KEY = 'gridguard-pages-demo-v1';
const pageSeedAssets = [
  {id:'node-01EV14',pseudonym:'node-01EV14',kind:'EV charger',protocol:'OCPP',feeder:'Feeder North',rated_kw:11,min_kw:0,ramp_kw_min:5,current_kw:0,safe_kw:0,online:true},
  {id:'node-02EV27',pseudonym:'node-02EV27',kind:'EV charger',protocol:'OCPP',feeder:'Feeder North',rated_kw:7.4,min_kw:0,ramp_kw_min:3,current_kw:2.1,safe_kw:0,online:true},
  {id:'node-03EV31',pseudonym:'node-03EV31',kind:'EV charger',protocol:'OCPP',feeder:'Feeder West',rated_kw:11,min_kw:0,ramp_kw_min:5,current_kw:4.2,safe_kw:0,online:true},
  {id:'node-04HP22',pseudonym:'node-04HP22',kind:'heat pump',protocol:'Vendor API',feeder:'Feeder North',rated_kw:6,min_kw:0,ramp_kw_min:2,current_kw:2,safe_kw:0,online:true},
  {id:'node-05HP39',pseudonym:'node-05HP39',kind:'heat pump',protocol:'Vendor API',feeder:'Feeder East',rated_kw:4,min_kw:0,ramp_kw_min:1.5,current_kw:1,safe_kw:0,online:true},
  {id:'node-06PV18',pseudonym:'node-06PV18',kind:'rooftop PV',protocol:'SunSpec Modbus',feeder:'Feeder West',rated_kw:10,min_kw:0,ramp_kw_min:3,current_kw:8,safe_kw:0,online:true},
  {id:'node-07PV26',pseudonym:'node-07PV26',kind:'rooftop PV',protocol:'SunSpec Modbus',feeder:'Feeder East',rated_kw:8,min_kw:0,ramp_kw_min:2.5,current_kw:5.5,safe_kw:0,online:true},
  {id:'node-08BAT4',pseudonym:'node-08BAT4',kind:'home battery',protocol:'Proprietary API',feeder:'Feeder West',rated_kw:5,min_kw:-5,ramp_kw_min:2,current_kw:1,safe_kw:0,online:true},
  {id:'node-09HEM8',pseudonym:'node-09HEM8',kind:'HEMS',protocol:'Vendor API',feeder:'Feeder East',rated_kw:12,min_kw:0,ramp_kw_min:4,current_kw:3,safe_kw:0,online:true}
];
let pageDemoDb;
const pageMeta = {
  overview: ['REGIONAL CONTROL PLANE','Grid assurance console','A live view of edge protection and regional anomaly signals.'],
  assets: ['LAYER 1 · EDGE GATEWAYS','Gateway fleet','Retrofit protection across a mixed customer DER fleet.'],
  incidents: ['LAYER 3 · HUMAN REVIEW','Correlation review queue','Regional rules flag coordinated patterns. A person decides what happens next.'],
  audit: ['LAYER 1 · AUDIT TRAIL','Command verification log','Every simulated command records its source check, envelope result, and local outcome.'],
  registration: ['LAYER 4 · CUSTOMER PORTAL','Customer registration','Opt in to participation and incentive information with a privacy-first demo flow.']
};
const $ = (s, root=document) => root.querySelector(s);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmtTime = value => {
  if (!value) return '—';
  const d = new Date(value);
  return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
};
const ago = value => {
  if (!value) return 'just now';
  const mins = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  return mins < 1 ? 'just now' : `${mins} min ago`;
};
async function request(path, options={}) {
  if (STATIC_MODE) return staticRequest(path, options);
  const response = await fetch(path, {headers:{'Content-Type':'application/json'}, ...options});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function getPageDb() {
  if (pageDemoDb) return pageDemoDb;
  try {
    const saved=localStorage.getItem(STATIC_STORAGE_KEY);
    pageDemoDb=saved?JSON.parse(saved):null;
  } catch (_) { pageDemoDb=null; }
  if (!pageDemoDb) pageDemoDb={assets:JSON.parse(JSON.stringify(pageSeedAssets)),flags:[],incidents:[],audit:[],registrations:[]};
  return pageDemoDb;
}
function savePageDb(db) {
  pageDemoDb=db;
  try { localStorage.setItem(STATIC_STORAGE_KEY,JSON.stringify(db)); } catch (_) { /* Keep the current browser session usable if storage is disabled. */ }
}
function pageNow() { return new Date().toISOString(); }
function pageFlag(db,asset,flag_type,severity='high') {
  db.flags.unshift({id:Math.random().toString(36).slice(2,10),pseudonym:asset.pseudonym,feeder:asset.feeder,flag_type,severity,created_at:pageNow(),created_epoch:Date.now()});
}
function pageCorrelate(db,feeder) {
  const since=Date.now()-120000;
  const flags=db.flags.filter(item=>item.feeder===feeder&&item.created_epoch>=since);
  const nodes=[...new Set(flags.map(item=>item.pseudonym))];
  if(nodes.length<3) return null;
  let incident=db.incidents.find(item=>item.feeder===feeder&&item.status==='open'&&Date.now()-new Date(item.created_at).getTime()<120000);
  if(incident){incident.device_count=nodes.length;incident.flag_count=flags.length;return incident;}
  incident={id:Math.random().toString(36).slice(2,10).toUpperCase(),title:'Coordinated command anomalies detected',feeder,severity:nodes.length>=5?'critical':'high',device_count:nodes.length,flag_count:flags.length,status:'open',created_at:pageNow(),reviewed_at:null};
  db.incidents.unshift(incident);
  return incident;
}
function pageAudit(db,asset,accepted,reason) {
  db.audit.unshift({id:Math.random().toString(36).slice(2,10),asset_id:asset.pseudonym,accepted,reason,safe_state:!accepted,created_at:pageNow()});
}
function pageStatus(db) {
  const flags=db.flags.filter(item=>item.created_epoch>Date.now()-86400000).length;
  return {assets:db.assets.length,online:db.assets.filter(item=>item.online).length,flags_24h:flags,open_incidents:db.incidents.filter(item=>item.status==='open').length,reviewed_incidents:db.incidents.filter(item=>item.status!=='open').length,system:'operational',environment:'browser-simulation'};
}
function pageSimulate(db,body) {
  const scenario=body.scenario||'normal';
  if(scenario==='coordinated'){
    const feeder='Feeder East';
    const targets=db.assets.filter(asset=>asset.feeder===feeder);
    const results=targets.map(asset=>{
      pageFlag(db,asset,'envelope_violation','critical');asset.current_kw=asset.safe_kw;
      pageAudit(db,asset,false,'Envelope limit exceeded');
      return {asset:asset.pseudonym,accepted:false,reason:'Envelope limit exceeded'};
    });
    const incident=pageCorrelate(db,feeder);savePageDb(db);
    return {scenario,accepted:false,safe_state:true,reason:'Coordinated boundary violations were blocked locally.',results,incident};
  }
  const asset=db.assets.find(item=>item.id===body.asset_id)||db.assets[0];
  let target;
  if(scenario==='unsafe') target=asset.rated_kw+4;
  else if(scenario==='rapid-ramp') target=asset.current_kw+asset.ramp_kw_min+0.5;
  else target=Math.min(asset.rated_kw,asset.current_kw+Math.min(asset.ramp_kw_min,1));
  const connected=scenario!=='disconnect'&&asset.online;
  const trusted=scenario!=='spoofed';
  const inBounds=target>=asset.min_kw&&target<=asset.rated_kw;
  const rampOk=Math.abs(target-asset.current_kw)<=asset.ramp_kw_min;
  let accepted=false,reason,flag=null;
  if(!connected){reason='Gateway offline — safe fallback applied';flag='connectivity_loss';}
  else if(!trusted){reason='Command signature or source check failed';flag='signature_rejected';}
  else if(!inBounds){reason='Rated power envelope exceeded';flag='envelope_violation';}
  else if(!rampOk){reason='Maximum ramp-rate exceeded';flag='ramp_rate_violation';}
  else {accepted=true;reason='Authorized command within envelope';}
  if(accepted) asset.current_kw=target;
  else {asset.current_kw=asset.safe_kw;if(flag)pageFlag(db,asset,flag,flag==='envelope_violation'?'critical':'high');}
  pageAudit(db,asset,accepted,reason);
  const incident=pageCorrelate(db,asset.feeder);savePageDb(db);
  return {scenario,asset:asset.pseudonym,accepted,safe_state:!accepted,reason,incident};
}
async function staticRequest(path,options={}) {
  const db=getPageDb(),method=options.method||'GET';
  if(method==='GET'){
    if(path==='/api/status')return pageStatus(db);
    if(path==='/api/assets')return db.assets.map(({id,kind,protocol,feeder,online,pseudonym})=>({id,kind,protocol,feeder,online,pseudonym}));
    if(path==='/api/events')return db.flags.slice(0,30).map(({id,pseudonym,feeder,flag_type,severity,created_at})=>({id,pseudonym,feeder,flag_type,severity,created_at}));
    if(path==='/api/incidents')return db.incidents.slice(0,30);
    if(path==='/api/audit')return db.audit.slice(0,20);
  }
  const body=options.body?JSON.parse(options.body):{};
  if(path==='/api/commands/simulate'&&method==='POST')return pageSimulate(db,body);
  if(path==='/api/registration'&&method==='POST'){
    db.registrations.push({alias:String(body.alias||'Customer').slice(0,48),feeder:String(body.feeder||'Feeder North').slice(0,40),incentive_opt_in:Boolean(body.incentive_opt_in),created_at:pageNow()});
    savePageDb(db);return {registered:true,households:db.registrations.length,message:'Demo registration saved.'};
  }
  const review=path.match(/^\/api\/incidents\/([^/]+)\/review$/);
  if(review&&method==='POST'){
    const incident=db.incidents.find(item=>item.id===decodeURIComponent(review[1])&&item.status==='open');
    if(!incident||!['confirmed','dismissed'].includes(body.decision))throw new Error('Open incident or valid review decision not found.');
    incident.status=body.decision;incident.reviewed_at=pageNow();savePageDb(db);return {reviewed:true,status:incident.status};
  }
  throw new Error('Demo route not found.');
}
async function refresh() {
  try {
    [state.status,state.assets,state.events,state.incidents,state.audit] = await Promise.all([
      request('/api/status'), request('/api/assets'), request('/api/events'), request('/api/incidents'), request('/api/audit')
    ]);
    $('#navAssetCount').textContent = state.assets.length;
    const open = state.incidents.filter(item=>item.status==='open').length;
    $('#navIncidentCount').textContent = open;
    $('#navIncidentCount').classList.toggle('has-alert', open > 0);
    $('#updatedAt').textContent = 'just now';
    render();
  } catch (error) { toast(`Could not load demo data: ${error.message}`); }
}
function setPage(page) {
  state.page = page;
  document.querySelectorAll('.nav-item').forEach(button=>button.classList.toggle('active', button.dataset.page===page));
  const [eyebrow,title,description] = pageMeta[page];
  $('#pageEyebrow').innerHTML = `${eyebrow} <span class="eyebrow-line"></span>`;
  $('#pageTitle').textContent = title;
  $('#pageDescription').textContent = description;
  $('#breadcrumbPage').textContent = page === 'overview' ? 'Overview' : page[0].toUpperCase()+page.slice(1);
  render();
}
function render() {
  const views = {overview:overviewView,assets:assetsView,incidents:incidentsView,audit:auditView,registration:registrationView};
  $('#pageContent').innerHTML = views[state.page]();
}
function statCard(label,value,foot,icon,trend='') {
  return `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="stat-foot">${trend?`<b class="trend ${trend==='warning'?'warn':''}">${trend==='warning'?'●':'↗'} </b>`:''}${foot}</div><span class="stat-accent"></span></article>`;
}
function statusBanner() {
  const open = state.incidents.filter(item=>item.status==='open').length;
  if(open) return `<div class="status-banner alert"><span class="status-check">!</span><strong>${open} incident${open===1?'':'s'} need human review</strong><span>Correlated anomaly flags have crossed the regional threshold.</span><span class="banner-right">REVIEW REQUIRED</span></div>`;
  return `<div class="status-banner"><span class="status-check">✓</span><strong>All edge gateways are protecting within policy</strong><span>Regional correlation is watching pseudonymized anomaly flags.</span><span class="banner-right">SYSTEM NORMAL</span></div>`;
}
const nodePositions = [[18,44],[26,32],[34,56],[43,36],[51,57],[60,27],[67,45],[77,34],[72,66]];
function networkPanel() {
  const nodes = state.assets.map((asset,i)=>{
    const [x,y]=nodePositions[i%nodePositions.length];
    const flagged = state.events.some(event=>event.pseudonym===asset.pseudonym);
    const label = asset.kind==='EV charger'?'EV':asset.kind==='heat pump'?'HP':asset.kind==='rooftop PV'?'PV':asset.kind==='home battery'?'BAT':'H';
    return `<span class="map-node node-${i} ${flagged?'alert-node':''} ${asset.online?'':'offline'}" aria-label="${esc(asset.pseudonym)} · ${esc(asset.kind)}"><span>${label}</span><small class="node-tooltip">${esc(asset.pseudonym)} · ${esc(asset.feeder)}</small></span>`;
  }).join('');
  const feeders=[...new Set(state.assets.map(a=>a.feeder))];
  return `<section class="panel"><div class="panel-heading"><div><h2>Regional edge mesh</h2><p>Device commands are checked locally before they can affect the feeder.</p></div><div class="network-legend"><span class="legend-item"><i></i>Protected</span><span class="legend-item"><i class="flagged"></i>Flagged</span></div></div><div class="mesh-map"><div class="map-grid"></div><span class="feeder-line line-a"></span><span class="feeder-line line-b"></span><span class="feeder-line line-c"></span><span class="line-center"></span><span class="feeder-label north">${esc(feeders[0]||'FEEDER NORTH')}</span><span class="feeder-label west">${esc(feeders[1]||'FEEDER WEST')}</span><span class="feeder-label east">${esc(feeders[2]||'FEEDER EAST')}</span><div class="node-grid">${nodes}</div></div><div class="map-footer"><span><strong>${state.assets.length} edge nodes</strong> · ${feeders.length} feeder zones</span><span>Only anomaly flags travel upstream</span></div></section>`;
}
function queuePreview() {
  const open=state.incidents.filter(i=>i.status==='open').slice(0,3);
  const items=open.length?open.map(item=>`<div class="queue-item"><span class="queue-symbol ${item.severity==='critical'?'red':''}">${item.severity==='critical'?'!':'⌁'}</span><span class="queue-info"><strong>${esc(item.title)}</strong><small>${esc(item.device_count)} nodes · ${esc(item.feeder)} · ${esc(item.id)}</small></span><span class="queue-time">${ago(item.created_at)}</span></div>`).join(''):`<div class="queue-empty"><span class="empty-check">✓</span><span>No coordinated patterns are awaiting review.</span></div>`;
  return `<section class="panel queue-panel"><div class="panel-heading"><div><h2>Human review queue</h2><p>Rule flags patterns; the DSO team decides.</p></div><button class="panel-action" data-go="incidents">Open queue ↗</button></div>${items}<div class="review-link"><button class="panel-action" data-go="incidents">View all incidents <span>→</span></button></div></section>`;
}
function recentSignals() {
  const recent=state.events.slice(0,4);
  const items=recent.length?recent.map(item=>`<div class="queue-item"><span class="queue-symbol ${item.severity==='critical'?'red':''}">⌁</span><span class="queue-info"><strong>${esc(item.flag_type.replaceAll('_',' '))}</strong><small>${esc(item.pseudonym)} · ${esc(item.feeder)}</small></span><span class="queue-time">${ago(item.created_at)}</span></div>`).join(''):`<div class="queue-empty"><span class="empty-check">✓</span><span>No anomaly flags in the recent feed.</span></div>`;
  return `<section class="panel queue-panel"><div class="panel-heading"><div><h2>Recent edge signals</h2><p>Anonymous flags from local safety checks.</p></div><span class="signal-badge">${state.events.length} RECENT</span></div>${items}</section>`;
}
function simulatorPanel() {
  const options=state.assets.map(a=>`<option value="${esc(a.id)}">${esc(a.kind)} · ${esc(a.pseudonym)}</option>`).join('');
  return `<section class="panel simulation-panel"><div class="sim-header"><div class="sim-title"><span class="sim-icon">⚡</span><h2>Command pathway simulator</h2></div><span class="sim-tag">DEMO ONLY</span></div><label class="form-label" for="simAsset">Target gateway</label><select class="select-control" id="simAsset">${options}</select><label class="form-label">Run a scenario</label><div class="scenario-grid"><button class="scenario-button" data-scenario="normal"><strong>Valid dispatch</strong>Signed · within limits</button><button class="scenario-button danger" data-scenario="spoofed"><strong>Forged command</strong>Source check fails</button><button class="scenario-button danger" data-scenario="unsafe"><strong>Out of envelope</strong>Rated limit exceeded</button><button class="scenario-button danger" data-scenario="disconnect"><strong>Lost connectivity</strong>Safe fallback</button><button class="scenario-button danger" data-scenario="rapid-ramp"><strong>Ramp-rate spike</strong>Safety slew exceeded</button><button class="scenario-button cluster span-all" data-scenario="coordinated"><strong>Coordinated attack pattern</strong>3 gateways · regional correlation</button></div><div class="sim-result" id="simResult"></div></section>`;
}
function integrationCards() {
  return `<div class="integration-row"><div class="integration-card"><span class="integration-icon">D</span><span><strong>DSO SCADA / DMS</strong><small>Alert webhook · demo adapter</small></span><i class="connector-state"></i></div><div class="integration-card"><span class="integration-icon">N</span><span><strong>NIS2 reporting</strong><small>Incident export · demo adapter</small></span><i class="connector-state"></i></div><div class="integration-card"><span class="integration-icon">V</span><span><strong>Aggregator / VPP</strong><small>Fleet health · demo adapter</small></span><i class="connector-state"></i></div><div class="integration-card"><span class="integration-icon">€</span><span><strong>Billing / retail</strong><small>Incentive link · demo adapter</small></span><i class="connector-state"></i></div></div>`;
}
function overviewView() {
  const open=state.incidents.filter(i=>i.status==='open').length;
  const left=state.status.online??0, all=state.status.assets??0;
  return `<div class="stats-grid">${statCard('Protected DER assets',all,'Across 3 feeder zones','⌘')}${statCard('Gateways online',`${left}<span class="stat-denominator"> / ${all}</span>`,'Local verification active','⌁')}${statCard('Anomaly flags · 24h',state.status.flags_24h||0,'Pseudonymized signals only','⌁',state.status.flags_24h?'warning':'')}${statCard('Awaiting human review',open,open?'Regional response required':'No open incidents','◉',open?'warning':'')}</div>${statusBanner()}<div class="overview-grid"><div class="main-column">${networkPanel()}${integrationCards()}</div><div class="side-stack"><section class="signal-card"><div class="signal-glow"></div><div class="signal-top"><span>REGIONAL CORRELATION ENGINE</span><span class="signal-badge">RULE BASED</span></div><div class="signal-value">${state.events.length} <span class="signal-unit">signals in recent feed</span></div><div class="signal-copy">3+ distinct gateways within 120 seconds opens a review item.</div></section>${simulatorPanel()}${queuePreview()}${recentSignals()}</div></div>`;
}
function assetsView() {
  const rows=state.assets.map(a=>`<tr><td><span class="asset-name">${esc(a.kind)}</span><span class="sub-cell">${esc(a.pseudonym)} · ${esc(a.feeder)}</span></td><td><span class="protocol-pill">${esc(a.protocol)}</span></td><td><span class="protocol-pill">Limits enforced locally</span><span class="sub-cell">Ratings and setpoints stay at the edge</span></td><td><span class="state-pill">${a.online?'Protected':'Offline'}</span></td><td><button class="row-actions" data-go="audit">View audit →</button></td></tr>`).join('');
  return `<div class="content-grid"><section class="panel table-panel"><div class="table-toolbar"><div><h2>Connected edge gateways</h2><p>Inventory uses stable pseudonyms; device readings and ratings stay local.</p></div><input class="search-box" id="assetSearch" placeholder="Search device, protocol, feeder…" aria-label="Search assets"></div><div class="table-scroll"><table class="data-table" id="assetTable"><thead><tr><th>ASSET / FEEDER</th><th>ADAPTER</th><th>OPERATING ENVELOPE</th><th>EDGE STATE</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="empty-state">No gateways found.</td></tr>'}</tbody></table></div></section><section class="panel info-panel"><h2>Edge safety chain</h2><p>Every gateway makes the same checks locally. No regional service is required to reach a safe state.</p><div class="rule-row"><span class="rule-number">01</span><span><strong>Normalize protocol</strong><small>OCPP, SunSpec Modbus, and vendor adapters map to one internal command format.</small></span></div><div class="rule-row"><span class="rule-number">02</span><span><strong>Verify authorized source</strong><small>Cryptographic signature and source allow-list are checked at the edge.</small></span></div><div class="rule-row"><span class="rule-number">03</span><span><strong>Enforce device envelope</strong><small>Rated power and ramp-rate limits use simple, auditable rules.</small></span></div><div class="rule-row"><span class="rule-number">04</span><span><strong>Fail safe locally</strong><small>Rejected commands hold the configured safe state during faults or disconnection.</small></span></div></section></div>`;
}
function incidentCard(item) {
  const open=item.status==='open';
  return `<article class="incident-card"><div class="incident-top"><div><h3>${esc(item.title)}</h3><div class="incident-meta">${esc(item.feeder)} · ${esc(item.device_count)} distinct gateways · ${esc(item.flag_count)} anomaly flags · ${esc(item.id)}</div></div><span class="severity-pill ${item.severity==='critical'?'critical':''}">${esc(item.severity.toUpperCase())}</span></div><div class="incident-meta incident-summary">Raised ${ago(item.created_at)} by a deterministic correlation rule. No control action was taken.</div>${open?`<div class="incident-actions"><button class="button-primary" data-review="confirmed" data-id="${esc(item.id)}">Confirm & escalate</button><button class="button-secondary" data-review="dismissed" data-id="${esc(item.id)}">Dismiss as isolated</button></div>`:`<div class="incident-actions"><span class="reviewed-label">Human review: ${esc(item.status)} · ${fmtTime(item.reviewed_at)}</span></div>`}</article>`;
}
function incidentsView() {
  const open=state.incidents.filter(i=>i.status==='open');
  const reviewed=state.incidents.filter(i=>i.status!=='open');
  return `<div class="content-grid"><section class="panel"><div class="panel-heading"><div><h2>Pending review <span class="status-pill">${open.length}</span></h2><p>Correlation is advisory. Confirm or dismiss each pattern.</p></div></div>${open.length?open.map(incidentCard).join(''):'<div class="empty-state"><strong>Queue clear</strong>No coordinated anomaly patterns require review.</div>'}<div class="panel-heading reviewed-heading"><div><h2>Reviewed</h2><p>Decisions are recorded in the local audit trail.</p></div></div>${reviewed.length?reviewed.map(incidentCard).join(''):'<div class="empty-state">No reviewed incidents yet.</div>'}</section><section class="panel info-panel"><h2>Human review gate</h2><p>The regional layer identifies patterns and prepares an incident record. A DSO analyst reviews the evidence and owns the response.</p><div class="rule-row"><span class="rule-number">A</span><span><strong>Isolated fault</strong><small>One edge node rejects a bad command. The local gateway applies its safe state.</small></span></div><div class="rule-row"><span class="rule-number">B</span><span><strong>Coordinated pattern</strong><small>Three or more distinct pseudonymous nodes flag within two minutes.</small></span></div><div class="rule-row"><span class="rule-number">C</span><span><strong>Human disposition</strong><small>Confirm to record escalation, or dismiss as isolated. No autonomous mitigation is issued.</small></span></div></section></div>`;
}
function auditView() {
  const rows=state.audit.map(a=>`<tr><td>${fmtTime(a.created_at)}<span class="sub-cell">${esc(a.created_at)}</span></td><td>${esc(a.asset_id)}</td><td>${a.accepted?'<span class="audit-result">Accepted</span>':'<span class="audit-blocked">Blocked · safe state</span>'}</td><td>${esc(a.reason)}</td></tr>`).join('');
  return `<section class="panel table-panel"><div class="table-toolbar"><div><h2>Edge command decisions</h2><p>Regional view contains pseudonymous outcomes only; target setpoints remain at the edge.</p></div><button class="button-secondary" id="auditRefresh">Refresh log</button></div><div class="table-scroll"><table class="data-table"><thead><tr><th>TIME</th><th>PSEUDONYMOUS GATEWAY</th><th>DECISION</th><th>EDGE REASON</th></tr></thead><tbody>${rows||'<tr><td colspan="4" class="empty-state"><strong>No commands run</strong>Use the scenario simulator to create a local audit record.</td></tr>'}</tbody></table></div></section>`;
}
function registrationView() {
  return `<div class="content-grid"><section class="panel"><div class="panel-heading"><div><h2>Opt-in customer registration</h2><p>Demo portal linking participation with a tariff-credit or insurance-discount offer.</p></div><span class="signal-badge">LAYER 4</span></div><form id="registrationForm"><div class="form-grid"><div class="form-field"><label for="customerAlias">Display name</label><input class="text-control" id="customerAlias" name="alias" placeholder="e.g. Home 047" maxlength="48" required></div><div class="form-field"><label for="customerFeeder">Feeder zone</label><select class="select-control" id="customerFeeder" name="feeder"><option>Feeder North</option><option>Feeder West</option><option>Feeder East</option></select></div></div><label class="consent-box"><input type="checkbox" name="incentive_opt_in"><span><strong>Send me information about participation incentives</strong><p>This demo stores only the alias, feeder, and opt-in choice. No raw device usage data is collected by the portal.</p></span></label><button class="button-primary" type="submit">Save demo registration</button><div class="form-success" id="registrationSuccess"></div></form></section><section class="panel info-panel"><h2>Privacy boundary</h2><p>The architecture keeps household measurements at the gateway. Only pseudonymized anomaly flags enter the regional correlation layer.</p><div class="rule-row"><span class="rule-number">01</span><span><strong>At the home</strong><small>Protocol normalization, command verification, envelope checks, safe fallback.</small></span></div><div class="rule-row"><span class="rule-number">02</span><span><strong>At the regional layer</strong><small>Pseudonymized flags only. No raw usage telemetry in this demo API.</small></span></div><div class="rule-row"><span class="rule-number">03</span><span><strong>Incentive linkage</strong><small>Customer chooses whether to opt in. Billing connection is represented by a demo adapter.</small></span></div></section></div>`;
}
function toast(message) {
  const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove('show'),2600);
}
async function runScenario(scenario) {
  const resultEl=$('#simResult');
  resultEl.className='sim-result visible'; resultEl.innerHTML='<strong>Running local simulation…</strong>No physical device is contacted.';
  try {
    const result=await request('/api/commands/simulate',{method:'POST',body:JSON.stringify({scenario,asset_id:$('#simAsset')?.value})});
    const blocked=!result.accepted;
    resultEl.className=`sim-result visible ${blocked?'blocked':''}`;
    let detail=result.reason || (result.accepted?'Command passed source, envelope, and ramp checks.':'Local fallback applied.');
    if(result.incident) detail+=` Regional review ${result.incident.id} opened for ${result.incident.device_count} gateways.`;
    resultEl.innerHTML=`<strong>${blocked?'Blocked at the edge · safe state held':'Accepted by local policy'}</strong>${esc(detail)}`;
    await refresh();
  } catch(error) { resultEl.className='sim-result visible blocked'; resultEl.innerHTML=`<strong>Simulation unavailable</strong>${esc(error.message)}`; }
}
$('#pageContent').addEventListener('click', async event=>{
  const go=event.target.closest('[data-go]'); if(go){setPage(go.dataset.go);return;}
  const scenario=event.target.closest('[data-scenario]'); if(scenario){runScenario(scenario.dataset.scenario);return;}
  const review=event.target.closest('[data-review]'); if(review){
    review.disabled=true;
    try{await request(`/api/incidents/${encodeURIComponent(review.dataset.id)}/review`,{method:'POST',body:JSON.stringify({decision:review.dataset.review})});toast(`Incident ${review.dataset.review}.`);await refresh();}
    catch(error){review.disabled=false;toast(error.message);} return;
  }
  if(event.target.closest('#auditRefresh')) refresh();
});
$('#pageContent').addEventListener('input', event=>{
  if(event.target.id==='assetSearch'){
    const query=event.target.value.toLowerCase();
    $('#assetTable').querySelectorAll('tbody tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(query));
  }
});
$('#pageContent').addEventListener('submit',async event=>{
  if(event.target.id!=='registrationForm') return;
  event.preventDefault(); const form=event.target; const values=Object.fromEntries(new FormData(form));
  values.incentive_opt_in=form.elements.incentive_opt_in.checked;
  try{const data=await request('/api/registration',{method:'POST',body:JSON.stringify(values)});$('#registrationSuccess').textContent=`${data.message} ${data.households} household${data.households===1?'':'s'} in this local demo.`;$('#registrationSuccess').classList.add('visible');form.reset();}
  catch(error){toast(error.message);}
});
document.querySelectorAll('.nav-item').forEach(button=>button.addEventListener('click',()=>setPage(button.dataset.page)));
$('#refreshButton').addEventListener('click',()=>refresh());
refresh();

