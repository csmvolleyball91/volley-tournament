
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
window.escapeHtml = escapeHtml;

// v18.0 - tri chronologique Voir mes matchs
// v17.3o - force resume section for running matches
// v17.3n - safety helpers loaded first
function getMatchStartedAt(m) {
  if (!m) return '';
  try {
    var key = m.id ? ('match_started_at_' + m.id) : '';
    return m.started_at || m.start_actual || m.startedAt || (key ? localStorage.getItem(key) : '') || '';
  } catch (e) {
    return (m && (m.started_at || m.start_actual || m.startedAt)) || '';
  }
}
window.getMatchStartedAt = getMatchStartedAt;

/* v17.3g scoreboard polish */

function minutesFromHHMM(value) {
  // Les heures étendues (24:30, 25:10…) restent valides pour les calculs internes.
  const m = String(value ?? '').trim().match(/^(\d{1,3}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!m || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
function formatClockLabel_v2065(value) {
  const minutes=minutesFromHHMM(value);
  return minutes===null?String(value||''):timeFromMinutesOfDay(minutes);
}
// Pas de date de tournoi en base : comme auparavant, une nuit commencée le
// soir se poursuit sur la journée interne suivante. On tient aussi compte
// des créneaux enregistrés au-delà de 24:00.
function nightTimelineMinutes_v2065(minutes, planned=null) {
  if(minutes===null||minutes>=1440)return minutes;
  const start=minutesFromHHMM(settings?.start_time);
  if(start===null||minutes>=start)return minutes;
  const latest=Math.max(0,Number(planned)||0,...(matches||[]).map(m=>minutesFromHHMM(m?.scheduled_time)||0));
  const crosses=latest>=1440;
  if(start<18*60&&!crosses)return minutes;
  const cutoff=Math.min(start,Math.max(6*60,crosses?(latest%1440)+120:0));
  return minutes<cutoff?minutes+1440:minutes;
}


function formatTime(value) {
  if (!value) return '';
  const text = String(value);
  if (minutesFromHHMM(text)!==null) return formatClockLabel_v2065(text);
  const d = new Date(value);
  if (isNaN(d.getTime())) return text;
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function pauseStartStorageKey() {
  return 'volley_tournament_pause_started_at';
}

function getTournamentPauseStartMs() {
  try {
    const raw = localStorage.getItem(pauseStartStorageKey());
    const ms = Number(raw || 0);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  } catch(e) {
    return 0;
  }
}

function setTournamentPauseStartMs(ms) {
  try {
    if (ms) localStorage.setItem(pauseStartStorageKey(), String(ms));
    else localStorage.removeItem(pauseStartStorageKey());
  } catch(e) {}
}

function getPauseCountdownLabel() {
  const minutes = getTournamentPauseMinutes();
  if (!minutes || minutes <= 0) return '';
  const started = getTournamentPauseStartMs();
  if (!started) return '+' + minutes + ' min';
  const end = started + minutes * 60000;
  const remaining = Math.max(0, end - Date.now());
  if (remaining <= 0) return 'terminée';
  const totalSec = Math.ceil(remaining / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return 'reprise dans ' + mm + ':' + ss;
}

function isMatchLate(m) {
  if (!m || m.status === 'done' || m.status === 'live') return false;
  const scheduledMin = scheduledTimelineMinutes_v2065(m);
  if (scheduledMin === null) return false;
  const now = new Date();
  const nowMin = nightTimelineMinutes_v2065(now.getHours()*60+now.getMinutes(),scheduledMin);
  return nowMin > scheduledMin;
}

function normalizeMatchStatus(m) {
  return String((m && m.status) || '').toLowerCase().trim();
}

function isDoneMatch(m) {
  const status = normalizeMatchStatus(m);
  return ['done', 'finished', 'completed', 'closed', 'termine', 'terminé'].indexOf(status) >= 0;
}

function isLiveMatchStatus(m) {
  const status = normalizeMatchStatus(m);
  return ['live', 'active', 'in_progress', 'started', 'ongoing', 'running', 'en_cours', 'en cours', 'in progress', 'launched', 'lance', 'lancé', 'saisie'].indexOf(status) >= 0 || status.indexOf('cours') >= 0 || status.indexOf('progress') >= 0;
}

function activeMatchOnCourt(court, exceptId) {
  const courtNum = Number(court);
  if (!courtNum) return null;
  return matches.find(function(x) {
    return Number(x.court) === courtNum && String(x.id) !== String(exceptId || '') && x.team_a && x.team_b && isLiveMatchStatus(x);
  }) || null;
}

function hasScoreStarted(m) {
  return Number(m && m.score_a || 0) !== 0 || Number(m && m.score_b || 0) !== 0;
}

function isStartedForResume(m) {
  if (!m || !m.team_a || !m.team_b || isDoneMatch(m)) return false;
  return isLiveMatchStatus(m) || !!getMatchStartedAt(m) || hasScoreStarted(m) || hasLocalMatchSession(m.id) || String(activeScoreMatchId || '') === String(m.id);
}

function resumeMatchesForDisplay() {
  return matches
    .filter(isStartedForResume)
    .sort(function(a,b) {
      return Number(a.court || 0) - Number(b.court || 0) ||
        matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
        (a.match_order || 0) - (b.match_order || 0) ||
        (a.id || 0) - (b.id || 0);
    });
}

function renderResumeMatchesCard(list) {
  if (!list || !list.length) return '';
  return `<div class="card live-matches-card force-resume-card">
    <div class="section-title-row"><b>Matchs en cours — reprendre</b><span>${list.length}</span></div>
    <div class="resume-match-list">
      ${list.map(function(m) {
        const score = `${Number(m.score_a || 0)} - ${Number(m.score_b || 0)}`;
        return `<button class="small-btn resume-live-btn resume-match-btn" onclick="openLiveMatch(${m.id})">
          <span class="resume-court">Terrain ${m.court || '-'}</span>
          <span class="resume-teams">${m.team_a} vs ${m.team_b}</span>
          <span class="resume-score">${score}</span>
          <span class="resume-action">Reprendre</span>
        </button>`;
      }).join('')}
    </div>
  </div>`;
}

window.onerror = function(message, source, lineno, colno) {
  var box = document.getElementById('appError');
  if (box) {
    box.style.display = 'block';
    box.innerText = 'Erreur navigateur : ' + message + ' (ligne ' + lineno + ')';
  }
};

if (!window.supabase) {
  var preloadError = document.getElementById('appError');
  if (preloadError) {
    preloadError.style.display = 'block';
    preloadError.innerText = 'Supabase ne s\'est pas chargé. Vérifie la connexion internet ou le blocage Safari.';
  }
}

const client = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY);

let teams = [];
let matches = [];
let settings = null;
let currentSection = null;
let adminUnlocked = false;
let activeScoreMatchId = null;
let matchEditCodes = {};


function pauseStorageKey() {
  return 'volley_tournament_pause_minutes';
}

function getTournamentPauseMinutes() {
  const fromSettings = settings && settings.pause_minutes != null ? Number(settings.pause_minutes) : NaN;
  if (Number.isFinite(fromSettings) && fromSettings >= 0) return fromSettings;
  try {
    const v = Number(localStorage.getItem(pauseStorageKey()) || 0);
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch(e) {
    return 0;
  }
}

function setLocalTournamentPauseMinutes(minutes) {
  try { localStorage.setItem(pauseStorageKey(), String(Math.max(0, Number(minutes) || 0))); } catch(e) {}
}


async function loadData() {
  const { data: s, error: se } = await client.from('settings').select('*').eq('id', 1).single();
  if (se) alert('Erreur settings: ' + se.message);
  settings = s;

  const { data: t, error: te } = await client.from('teams').select('*').order('id');
  if (te) alert('Erreur teams: ' + te.message);
  teams = t || [];

  const { data: m, error: me } = await client.from('matches').select('*').order('scheduled_time').order('court');
  if (me) alert('Erreur matches: ' + me.message);
  matches = m || [];

  renderAll();
  ensureVisibleSection();
  return !se && !te && !me;
}

// v20.32 — Navigation publique et historique réservé au mode admin.
function syncHistoryAccess_v2032() {
  const nav = document.getElementById('historyNav');
  if (nav) nav.hidden = !adminUnlocked;
  const adminNav = document.getElementById('adminNav');
  if (adminNav) adminNav.textContent = adminUnlocked ? 'Quitter Admin' : 'Admin';
  if (!adminUnlocked) {
    const history = document.getElementById('history');
    const view = document.getElementById('historyView');
    if (history) history.classList.add('hidden');
    if (view) view.innerHTML = '';
  }
}

// v20.33 — Déconnexion locale, sans toucher aux données du tournoi.
function quitAdmin_v2033() {
  if (!adminUnlocked) return;
  adminUnlocked = false;
  document.getElementById('adminPanel')?.classList.add('hidden');
  document.getElementById('adminToolsAlwaysVisible')?.remove();
  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = '';
  syncHistoryAccess_v2032();
  show('publicView'); // retour au Live après sortie Admin.
}

function ensureVisibleSection() {
  const loader = document.getElementById('startupLoading');
  if (loader) loader.style.display = 'none';
  syncHistoryAccess_v2032();
  if (!currentSection || ['teams','planning'].includes(currentSection) || (currentSection === 'history' && !adminUnlocked)) {
    currentSection = 'publicView';
    document.querySelectorAll('.section').forEach(section => section.classList.add('hidden'));
    document.getElementById('publicView')?.classList.remove('hidden');
    setActiveNavButton_v1919('publicView');
    refreshFavoriteUpcoming_v2041(favoriteUpcomingName_v2041);
  }
}

function show(id) {
  if (['teams','planning','homeDashboard'].includes(id)) id = 'publicView'; // anciens identifiants, accès direct au Live.
  if (id === 'history' && !adminUnlocked) {
    syncHistoryAccess_v2032();
    return;
  }
  const target = document.getElementById(id);
  if (!target || !target.classList.contains('section')) return;
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  target.classList.remove('hidden');
  currentSection = id;
  syncHistoryAccess_v2032();
  renderAll();
  ensureVisibleSection();
}

function renderAll() {
  renderSubtitle();
  renderStandings();
  renderAdmin();
  renderAdminAlwaysVisibleTools();
  renderBrackets();
  renderPublicView();
  renderHistory();
  if (currentSection === 'score') renderScoreSection();
}


function phaseMatches(phase) {
  return matches.filter(function(m) { return m.phase === phase && m.team_a && m.team_b; });
}

function currentPhaseName() {
  if(!matches.length)return 'Tournoi non généré';
  const live = matches.find(function(m) { return m.status === 'live' && m.team_a && m.team_b; });
  if (live) return live.phase || 'Phase en cours';
  const next = matches
    .filter(function(m) { return m.status !== 'done' && m.team_a && m.team_b; })
    .sort(function(a,b) { return matchSortTimeMinutes(a)-matchSortTimeMinutes(b) || Number(a.court || 0) - Number(b.court || 0); })[0];
  return next ? (next.phase || 'Phase en cours') : 'Tournoi terminé';
}

function minutesOfDayFromTime(time) {
  if (!time || typeof time !== 'string') return null;
  const parts = time.split(':').map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  return parts[0] * 60 + parts[1];
}

function timeFromMinutesOfDay(total) {
  total = Math.max(0, Math.round(Number(total) || 0));
  const day = 24 * 60;
  total = ((total % day) + day) % day;
  return `${String(Math.floor(total / 60)).padStart(2,'0')}:${String(total % 60).padStart(2,'0')}`;
}

function nowMinutesOfDay() {
  const d = new Date();
  return nightTimelineMinutes_v2065(d.getHours()*60+d.getMinutes());
}

function plannedPhaseEndMinutes(phase) {
  if (!phase || phase === 'Tournoi terminé') return null;
  const list = phaseMatches(phase);
  if (!list.length) return null;
  const scheduled=list.map(scheduledTimelineMinutes_v2065).filter(n=>n!==null);
  const startMin=scheduled.length?Math.max(...scheduled):minutesFromHHMM(settings?.start_time||'09:30');
  if (startMin == null) return null;
  return startMin + phaseDuration_v2056(phase) + getTournamentPauseMinutes();
}

function estimatedPhaseEndMinutes(phase) {
  if (!phase || phase === 'Tournoi terminé') return null;
  const list = phaseMatches(phase);
  if (!list.length) return null;

  const remaining = list.filter(function(m) { return m.status !== 'done'; });
  if (!remaining.length) return plannedPhaseEndMinutes(phase);

  const live = remaining.filter(function(m) { return m.status === 'live'; });
  const pending = remaining.filter(function(m) { return m.status !== 'live'; });
  const courts = Math.max(1, Number(settings && settings.courts_count ? settings.courts_count : 6));
  const slot = slotStepMinutes(phase);

  // Estimation dynamique : on part de l'heure réelle actuelle, pas du planning théorique.
  // Les matchs en cours comptent comme une vague déjà lancée ; les matchs en attente sont répartis sur les terrains.
  const waves = (live.length ? 1 : 0) + Math.ceil(pending.length / courts);
  const dynamicEnd = nowMinutesOfDay() + Math.max(1, waves) * slot + getTournamentPauseMinutes();
  const plannedEnd = plannedPhaseEndMinutes(phase);

  // Avant le départ réel, on conserve l'heure prévue. Dès que le tournoi prend du retard, l'estimation glisse.
  return plannedEnd == null ? dynamicEnd : Math.max(plannedEnd, dynamicEnd);
}

function estimatedPhaseEnd(phase) {
  const end = estimatedPhaseEndMinutes(phase);
  return end == null ? '-' : timeFromMinutesOfDay(end);
}

function phaseDelayMinutes(phase) {
  const plannedEnd = plannedPhaseEndMinutes(phase);
  const estimatedEnd = estimatedPhaseEndMinutes(phase);
  if (plannedEnd == null || estimatedEnd == null) return 0;
  return Math.max(0, Math.round(estimatedEnd - plannedEnd));
}

function renderTimeline(phase) {
  const phases = ['Brassage 1', 'Brassage 2', 'Tableaux'];
  let activeIndex = phases.indexOf(phase);
  if (activeIndex < 0 && phase !== 'Tournoi terminé' && phase!=='Tournoi non généré') activeIndex = 2;
  if (phase === 'Tournoi terminé') activeIndex = phases.length;
  return phases.map(function(p, index) {
    const active = index === activeIndex;
    const done = index < activeIndex;
    const cls = 'timeline-step timeline-premium-step ' + (active ? 'active' : '') + (done ? ' done' : '');
    const num = index + 1;
    return '<span class="' + cls + '"><span class="timeline-index">' + num + '</span><span class="timeline-label">' + p + '</span></span>';
  }).join('<span class="timeline-connector"></span>');
}

function renderDashboard() {
  if (!settings || !matches) return;
  const phase = currentPhaseName();
  const title = document.getElementById('dashPhaseTitle');
  const meta = document.getElementById('dashPhaseMeta');
  const timeline = document.getElementById('dashTimeline');
  const courts = document.getElementById('dashCourts');
  const callout = document.getElementById('dashCallout');
  if (!title || !meta || !timeline || !courts || !callout) return;

  const delay = phaseDelayMinutes(phase);
  title.textContent = phase;
  const pauseMinutes = getTournamentPauseMinutes();
  meta.innerHTML = '<span>Fin estimée phase : <b>' + estimatedPhaseEnd(phase) + '</b></span>' +
    '<span>Retard : <b>' + (delay > 0 ? '+' + delay + ' min' : '0 min') + '</b></span>' +
    (pauseMinutes > 0 ? '<span class="pause-pill">Pause tournoi : <b>' + getPauseCountdownLabel() + '</b></span>' : '');
  timeline.innerHTML = renderTimeline(phase);

  const maxCourts = Number(settings.courts_count || 6);
  const active = matches.filter(function(m) { return m.status === 'live' && m.team_a && m.team_b; });
  const pending = matches.filter(function(m) { return m.status !== 'done' && m.status !== 'live' && m.team_a && m.team_b; });
  let html = '';
  for (let c = 1; c <= maxCourts; c++) {
    const live = active.find(function(m) { return Number(m.court) === c; });
    const next = pending.filter(function(m) { return Number(m.court) === c; })
      .sort(function(a,b) { return matchSortTimeMinutes(a)-matchSortTimeMinutes(b) || Number(a.id || 0) - Number(b.id || 0); })[0];
    html += '<div class="court-status-card ' + (live ? 'is-live' : 'is-free') + '">' +
      '<div class="court-status-title">Terrain ' + c + '</div>' +
      '<div class="court-status-badge">' + (live ? 'EN COURS' : 'LIBRE') + '</div>' +
      '<div class="court-status-match">' + (live ? live.team_a + ' vs ' + live.team_b : (next ? 'À suivre : ' + next.team_a + ' vs ' + next.team_b : 'Aucun match')) + '</div>' +
      '</div>';
  }
  courts.innerHTML = html;

  const nextCall = pending.slice().sort(function(a,b) { return matchSortTimeMinutes(a)-matchSortTimeMinutes(b) || Number(a.court || 0) - Number(b.court || 0); })[0];
  if (nextCall) {
    callout.classList.remove('hidden');
    callout.innerHTML = '📢 <b>À appeler :</b> ' + nextCall.team_a + ' vs ' + nextCall.team_b + ' — Terrain ' + (nextCall.court || '?') + (nextCall.referee_team ? ' · Arbitre : ' + nextCall.referee_team : '');
  } else {
    callout.classList.add('hidden');
    callout.innerHTML = '';
  }
}

function renderSubtitle() {
  if (!settings) return;
  const el = document.getElementById('subtitle');
  if (!el) return;
  const info = currentPhaseInfo();
  const phaseLine = info
    ? `Phase en cours : ${info.phase} · début ${info.startLabel} · fin estimée ${info.endLabel}`
    : 'Phase en cours : aucun match à venir';
  el.innerHTML = `${phaseLine}<br>${getTournamentTeamCount()} équipes · ${settings.courts_count} terrains`;
}

function currentPhaseInfo() {
  const active = matches
    .filter(m => m.status === 'live' && m.team_a && m.team_b)
    .sort((a,b) => Number(a.court || 0) - Number(b.court || 0) || (a.id || 0) - (b.id || 0))[0];
  const next = matches
    .filter(m => m.status !== 'done' && m.team_a && m.team_b)
    .sort((a,b) => matchSortTimeMinutes(a)-matchSortTimeMinutes(b) || Number(a.court || 0) - Number(b.court || 0) || (a.id || 0) - (b.id || 0))[0];
  const m = active || next;
  if (!m) return null;
  const start = matchStartLabel(m);
  return {
    phase: m.phase || '-',
    startLabel: start.label,
    endLabel: estimatedPhaseEnd(m.phase)
  };
}

function matchStartStorageKey(id) {
  return `volley_started_time_${id}`;
}

function saveLocalStartedTime(id, value) {
  try { localStorage.setItem(matchStartStorageKey(id), value); } catch(e) {}
}

function getMatchStartedValue(m) {
  return m.started_at || m.start_actual || localStorage.getItem(matchStartStorageKey(m.id)) || '';
}

// getMatchStartedAt is defined at the top for Safari/cache safety.

function timeFromIsoOrTime(value) {
  if (!value) return '';
  if (minutesFromHHMM(value)!==null) return formatClockLabel_v2065(value);
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
}

function matchStartLabel(m) {
  const real = getMatchStartedValue(m);
  const realTime = timeFromIsoOrTime(real);
  if (realTime) return { time: realTime, label: `${realTime} réel` };
  const theoretical = computedScheduledTime(m) || (settings.start_time || '09:30');
  return { time: theoretical, label: `${theoretical} théorique` };
}


function slotStepMinutes(phase) {
  return phaseDuration_v2056(phase) + phaseBreak_v2056(phase);
}

function phaseStartTime(phase) {
  if (phase === 'Brassage 2') return getBrassage2StartTime();
  return settings && settings.start_time ? settings.start_time : '09:30';
}

function computedScheduleRaw_v2065(m) {
  // Pour les phases de brassage, l'affichage planning doit respecter la config actuelle :
  // durée match + pause entre matchs. Cela évite les anciens horaires restés en base à 12 min.
  if (!settings || !(m.phase === 'Brassage 1' || m.phase === 'Brassage 2') || !m.court) {
    return m.scheduled_time || '';
  }
  const sameCourt = matches
    .filter(x => x.phase === m.phase && Number(x.court) === Number(m.court))
    .sort((a, b) => (a.id || 0) - (b.id || 0));
  const idx = sameCourt.findIndex(x => x.id === m.id);
  if (idx < 0) return m.scheduled_time || '';
  return addMinutes(phaseStartTime(m.phase), idx * slotStepMinutes(m.phase));
}
// L’affichage seul repasse à 00:00 ; ni la génération en base, ni les tris
// ne perdent les minutes écoulées au-delà de minuit.
function computedScheduledTime(m) {
  return formatClockLabel_v2065(computedScheduleRaw_v2065(m));
}
function scheduledTimelineMinutes_v2065(m) {
  if(!m)return null;
  const raw=minutesFromHHMM(computedScheduleRaw_v2065(m));
  if(raw===null)return null;
  // Les brassages calculés sont déjà sur la chronologie du tournoi.
  if(settings&&(m.phase==='Brassage 1'||m.phase==='Brassage 2')&&m.court&&matches.some(x=>x.id===m.id&&x.phase===m.phase&&Number(x.court)===Number(m.court)))return raw;
  return nightTimelineMinutes_v2065(raw);
}

function scoreText(m) {
  return m.score_a === null || m.score_b === null ? '-' : `${m.score_a} / ${m.score_b}`;
}

function serviceKey(matchId) {
  return `volley_service_history_${matchId}`;
}

function getServiceHistory(matchId) {
  try {
    return JSON.parse(localStorage.getItem(serviceKey(matchId)) || '[]').filter(x => x === 'a' || x === 'b');
  } catch (e) {
    return [];
  }
}

function saveServiceHistory(matchId, history) {
  localStorage.setItem(serviceKey(matchId), JSON.stringify(history));
}

function servingSide(m) {
  // Service type volley : le service ne change de camp que si l'équipe en réception marque.
  // Pas besoin de colonne Supabase : on garde l'historique des clics sur le téléphone de l'arbitre.
  let server = 'a';
  const history = getServiceHistory(m.id);
  for (const scorer of history) {
    if (scorer !== server) server = scorer;
  }
  return server;
}

function serviceBall(m, side) {
  const total = (m.score_a == null ? 0 : Number(m.score_a)) + (m.score_b == null ? 0 : Number(m.score_b));
  if (total === 0) return '';
  return servingSide(m) === side ? '<span class="service-ball" title="Au service">🏐</span>' : '';
}

function servingText(m) {
  return servingSide(m) === 'b' ? m.team_b : m.team_a;
}

function syncServiceHistoryAfterPoint(m, side, delta, newA, newB) {
  let history = getServiceHistory(m.id);
  const targetTotal = ((newA == null ? 0 : newA) + (newB == null ? 0 : newB));
  if (delta > 0) {
    history.push(side);
  } else if (delta < 0) {
    // On retire le dernier point connu de cette équipe.
    const idx = history.lastIndexOf(side);
    if (idx >= 0) history.splice(idx, 1);
  }
  // Sécurité : si historique trop long ou scores remis à zéro, on recale.
  if (history.length > targetTotal) history = history.slice(0, targetTotal);
  if (targetTotal === 0) history = [];
  saveServiceHistory(m.id, history);
}

function statusText(m) {
  return m.status === 'done'
    ? '<span class="ok">Terminé</span>'
    : '<span class="warn">À jouer</span>';
}

function matchSortTimeMinutes(m) {
  return scheduledTimelineMinutes_v2065(m) ?? 99999;
}

function renderHistory() {
  const div = document.getElementById('historyView');
  if (!div) return;
  if (!adminUnlocked) { div.innerHTML = ''; return; }
  const done = matches
    .filter(m => m.status === 'done')
    .sort((a,b) => {
      const tb = Date.parse(getCompletionIso(b)) || 0;
      const ta = Date.parse(getCompletionIso(a)) || 0;
      if (tb !== ta) return tb - ta;
      return (b.id || 0) - (a.id || 0);
    });

  if (!done.length) {
    div.innerHTML = '<div class="card">Aucun match terminé pour le moment.</div>';
    return;
  }

  div.innerHTML = `<table>
    <tr><th>Enregistré</th><th>Heure match</th><th>Terrain</th><th>Phase</th><th>Match</th><th>Score</th><th>Gagnant</th><th>Arbitre</th></tr>
    ${done.map(m => `<tr>
      <td><b>${formatDateTimeFr(getCompletionIso(m))}</b></td>
      <td>${computedScheduledTime(m) || '-'}</td>
      <td>T${m.court || '-'}</td>
      <td>${m.phase || '-'}</td>
      <td>${m.team_a || '-'} vs ${m.team_b || '-'}</td>
      <td><b>${scoreText(m)}</b></td>
      <td>${m.winner || '-'}</td>
      <td>${m.referee_team || (isBracketMatch(m) ? 'Libre / non renseigné' : '-')}</td>
    </tr>`).join('')}
  </table>`;
}

function teamNameFromRefCode(code) {
  const codeMap = buildTeamRefCodeMap(false);
  const found = Object.entries(codeMap).find(([team, refCode]) => String(refCode) === String(code || '').trim());
  return found ? found[0] : null;
}

function renderPlanning() {
  const div = document.getElementById('planningView');
  if (!div) return;
  const courtEl = document.getElementById('courtFilter');
  const court = courtEl ? courtEl.value : '';
  const phaseEl = document.getElementById('phaseFilter');
  const phase = phaseEl ? phaseEl.value : '';
  let list = [...matches];
  if (court) list = list.filter(m => String(m.court) === court);
  if (phase) list = list.filter(m => m.phase === phase);
  list.sort((a,b) => (matchSortTimeMinutes(a)-matchSortTimeMinutes(b)) || Number(a.court)-Number(b.court) || (a.id||0)-(b.id||0));
  div.innerHTML = `<table>
    <tr><th>Heure</th><th>Terrain</th><th>Phase</th><th>Poule</th><th>Match</th><th>Arbitre</th><th>Score</th><th>Statut</th></tr>
    ${list.map(m => `<tr>
      <td>${computedScheduledTime(m)}</td>
      <td>T${m.court}</td>
      <td>${m.phase}</td>
      <td>${m.pool || '-'}</td>
      <td>#${m.id} ${m.team_a} vs ${m.team_b}</td>
      <td>${m.referee_team || '-'}</td>
      <td>${scoreText(m)}</td>
      <td>${statusText(m)}</td>
    </tr>`).join('')}
  </table>`;
}

function poolStats(phase, pool) {
  const teamNames = new Set();
  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
    teamNames.add(m.team_a); teamNames.add(m.team_b);
  });

  const stats = {};
  [...teamNames].forEach(name => stats[name] = { mj:0, v:0, d:0, diff:0, pm:0, pe:0, score:0 });

  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
    if (m.score_a === null || m.score_b === null) return;
    if (!stats[m.team_a] || !stats[m.team_b]) return;
    const da = m.score_a - m.score_b;
    const db = m.score_b - m.score_a;
    stats[m.team_a].mj++; stats[m.team_b].mj++;
    stats[m.team_a].pm += m.score_a; stats[m.team_a].pe += m.score_b; stats[m.team_a].diff += da;
    stats[m.team_b].pm += m.score_b; stats[m.team_b].pe += m.score_a; stats[m.team_b].diff += db;
    if (m.score_a > m.score_b) {
      stats[m.team_a].v++; stats[m.team_a].score += 10000 + da;
      stats[m.team_b].d++; stats[m.team_b].score += db;
    }
    if (m.score_b > m.score_a) {
      stats[m.team_b].v++; stats[m.team_b].score += 10000 + db;
      stats[m.team_a].d++; stats[m.team_a].score += da;
    }
  });

  return Object.entries(stats).sort((a,b) => b[1].score - a[1].score || b[1].diff - a[1].diff || b[1].pm - a[1].pm);
}

function renderStandings() {
  const div = document.getElementById('standingsView');
  if (!div) return;
  const phases = [...new Set(matches.map(m => m.phase))].filter(p => p.includes('Brassage'));
  let html = '';
  phases.forEach(phase => {
    const pools = [...new Set(matches.filter(m => m.phase === phase).map(m => m.pool))].sort();
    html += `<div class="ranking-phase"><div class="ranking-phase-title"><span>${phase}</span><small>Classement live par poule</small></div><div class="ranking-grid">`;
    pools.forEach(pool => {
      const statsRows = poolStats(phase, pool);
      const topThree = statsRows.slice(0,3).map(([name,s],i) => `
        <div class="ranking-podium-item rank-${i+1}">
          <span class="ranking-medal">${i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
          <strong>${name}</strong>
          <small>${s.score}</small>
        </div>
      `).join('');
      const rows = statsRows.map(([name,s],i) => `
        <tr class="rank-row ${i < 3 ? 'rank-highlight' : ''}">
          <td><span class="rank-badge">${i+1}</span></td>
          <td class="team-cell"><b>${name}</b></td>
          <td class="score-cell">${s.score}</td>
          <td>${s.mj}</td>
          <td>${s.v}</td>
          <td>${s.d}</td>
          <td class="diff-cell ${s.diff >= 0 ? 'positive' : 'negative'}">${s.diff}</td>
          <td>${s.pm}</td>
        </tr>
      `).join('');
      html += `<section class="ranking-card"><div class="ranking-card-head"><h3>Poule ${pool}</h3><span>${statsRows.length} équipes</span></div><div class="ranking-podium">${topThree}</div>
        <div class="table-scroll"><table class="ranking-table"><tr><th>#</th><th>Équipe</th><th>Score</th><th>MJ</th><th>V</th><th>D</th><th>Diff</th><th>PM</th></tr>${rows}</table></div></section>`;
    });
    html += `</div></div>`;
  });
  div.innerHTML = html || '<div class="card">Aucun classement disponible.</div>';
}


function normalizeCode(code) {
  return String(code || '').trim();
}

function isBracketMatch(m) {
  if (!m) return false;
  const phase = String(m.phase || '').toLowerCase();
  return Boolean(m.bracket) || phase.includes('tableau') || phase.includes('consolante');
}

function codeForMatch(m) {
  return normalizeCode(matchEditCodes[m.id]);
}

function completedTimeKey(id) {
  return `volley_completed_time_${id}`;
}

function saveLocalCompletedTime(id, iso) {
  try { localStorage.setItem(completedTimeKey(id), iso); } catch(e) {}
}

function clearLocalCompletedTime(id) {
  try { localStorage.removeItem(completedTimeKey(id)); } catch(e) {}
}

function getCompletionIso(m) {
  return m.completed_at || m.finished_at || m.done_at || m.completed_time || m.updated_at || localStorage.getItem(completedTimeKey(m.id)) || '';
}

function formatDateTimeFr(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.toLocaleString('fr-FR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
}

function validateCodeForMatch(m, code) {
  const entered = normalizeCode(code);
  const codeMap = buildTeamRefCodeMap(false);

  if (isBracketMatch(m)) {
    return entered && Object.values(codeMap).some(c => String(c) === entered);
  }

  const expected = m.referee_team ? (codeMap[m.referee_team] || m.access_code) : m.access_code;
  return expected && entered === String(expected);
}

function canEditMatch(m) {
  return validateCodeForMatch(m, codeForMatch(m));
}

function askRefCodeForMatch(m) {
  const label = isBracketMatch(m)
    ? 'Code arbitre de l’équipe qui arbitre ce match'
    : `Code arbitre de ${m.referee_team || 'l’équipe arbitre'}`;
  const code = prompt(`${label} :`);
  if (code === null) return null;
  const clean = normalizeCode(code);
  if (!validateCodeForMatch(m, clean)) {
    alert(isBracketMatch(m) ? 'Code arbitre inconnu.' : 'Code arbitre incorrect pour ce match.');
    return null;
  }
  matchEditCodes[m.id] = clean;
  return clean;
}

function lockedMatchHtml(m) {
  return `<div class="locked-box">🔒 Saisie verrouillée<br><span>Arbitre : <b>${m.referee_team || '-'}</b></span><br><span>Clique sur Reprendre et confirme le code arbitre pour modifier.</span></div>`;
}

function isPlayableMatch(m) {
  return m && m.team_a && m.team_b && !isDoneMatch(m) && !isLiveMatchStatus(m);
}

function nextPlayableMatches(limit = 6) {
  const playable = matches
    .filter(isPlayableMatch)
    .sort((a,b) =>
      Number(a.court || 0) - Number(b.court || 0) ||
      matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
      (a.match_order || 0) - (b.match_order || 0) ||
      (a.id || 0) - (b.id || 0)
    );

  // Affichage arbitres/terrains : on montre d'abord le prochain match de chaque terrain,
  // toujours dans l'ordre Terrain 1 -> Terrain 6.
  const courtsCount = Number(settings && settings.courts_count ? settings.courts_count : 6);
  const selected = [];
  for (let c = 1; c <= courtsCount && selected.length < limit; c++) {
    const m = playable.find(x => Number(x.court) === c && !selected.some(y => y.id === x.id));
    if (m) selected.push(m);
  }
  playable.forEach(m => {
    if (selected.length < limit && !selected.some(x => x.id === m.id)) selected.push(m);
  });
  return selected.slice(0, limit);
}

function renderScoreSection() {
  const div = document.getElementById('courtView');
  const listDiv = document.getElementById('matchLaunchList');
  if (!div || !listDiv) return;

  const active = activeScoreMatchId ? matches.find(m => m.id === activeScoreMatchId && m.status !== 'done') : null;
  const resumeList = resumeMatchesForDisplay();
  if (active) {
    const others = resumeList.filter(function(x) { return String(x.id) !== String(active.id); });
    div.innerHTML = renderMatchScoreboard(active) + renderResumeMatchesCard(others);
  } else {
    div.innerHTML = resumeList.length
      ? renderResumeMatchesCard(resumeList)
      : '<div class="card">Sélectionne un match à lancer ci-dessous.</div>';
  }

  const todo = nextPlayableMatches(Math.max(6,Number(settings?.courts_count)||6));
  if (!todo.length) {
    listDiv.innerHTML = '<div class="card">Aucun match à jouer pour le moment.</div>';
    return;
  }

  listDiv.innerHTML = todo.map(m => {
    const ref = isBracketMatch(m) ? 'Arbitrage libre' : (m.referee_team || '-');
    const isLate = isMatchLate(m);
    const statusLabel = isLate ? 'RETARD' : 'EN ATTENTE';
    const statusClass = isLate ? 'status-late' : 'status-next';
    return `
      <button type="button" class="public-court-card match-select-card premium-launch-card" onclick="launchMatch(${m.id})" aria-label="Lancer ${m.team_a} contre ${m.team_b} terrain ${m.court || '-'}">
        <div class="launch-card-header">
          <div>
            <div class="launch-court">Terrain ${m.court || '-'}</div>
            <div class="launch-meta">${m.phase || '-'}${m.pool ? ' · Poule ' + m.pool : ''}</div>
          </div>
          <div class="launch-time-box">
            <span>${computedScheduledTime(m) || '--:--'}</span>
            <small>départ</small>
          </div>
        </div>
        <div class="launch-card-status ${statusClass}">${statusLabel}</div>
        <div class="match-select-teams premium-teams">
          <span>${m.team_a}</span>
          <em>vs</em>
          <span>${m.team_b}</span>
        </div>
        <div class="launch-referee"><b>Arbitre</b><span>${ref}</span></div>
        <div class="launch-cta">Lancer la saisie</div>
      </button>
    `;
  }).join('');
}

async function launchMatch(id) {
  const m = matches.find(x => x.id === id);
  if (!m) return;

  if (isDoneMatch(m)) {
    alert('Ce match est déjà terminé. Utilise l’admin si tu dois le corriger.');
    return;
  }
  if (isStartedForResume(m)) {
    alert('Ce match est déjà lancé. Clique sur Reprendre et confirme le code arbitre.');
    openLiveMatch(id);
    return;
  }
  const otherLive = activeMatchOnCourt(m.court, m.id);
  if (otherLive) {
    alert('Terrain ' + (m.court || '-') + ' déjà occupé par : ' + otherLive.team_a + ' vs ' + otherLive.team_b + '. Termine ou reset ce match avant d’en lancer un autre.');
    return;
  }

  const code = askRefCodeForMatch(m);
  if (!code) return;

  const startedAt = new Date().toISOString();
  const update = { status: 'live', started_at: startedAt };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(code);
    if (refTeam) update.referee_team = refTeam;
  }

  let result = await client.from('matches').update(update).eq('id', id);
  if (result.error) {
    const fallback = { status: 'live' };
    if (update.referee_team) fallback.referee_team = update.referee_team;
    result = await client.from('matches').update(fallback).eq('id', id);
  }
  if (result.error) {
    alert('Erreur lancement match : ' + result.error.message);
    return;
  }
  saveLocalStartedTime(id, startedAt);
  activeScoreMatchId = id;
  await loadData();
}

function openLiveMatch(id) {
  const m = matches.find(x => x.id === id);
  if (!m) return;
  if (!canEditMatch(m)) {
    const code = askRefCodeForMatch(m);
    if (!code) return;
  }
  activeScoreMatchId = id;
  renderScoreSection();
}

function renderMatchScoreboard(m) {
  if (isBracketMatch(m)) {
    return `
      <div class="card">
        <b>Terrain ${m.court || '-'} — Match #${m.id}</b><br>
        ${computedScheduledTime(m) || 'Horaire à définir'} · ${m.phase} · ${m.round || ''}<br>Arbitre : <b>${m.referee_team || 'libre'}</b>
        <h2>${m.team_a || 'À définir'}</h2>
        <div class="score">VS</div>
        <h2>${m.team_b || 'À définir'}</h2>
        ${canEditMatch(m) ? `
          <button class="win" onclick="winnerButton(${m.id}, 'a')">${m.team_a} gagne</button>
          <button class="win" onclick="winnerButton(${m.id}, 'b')">${m.team_b} gagne</button>
        ` : lockedMatchHtml(m)}
      </div>
    `;
  }

  return `
    <div class="scoreboard-full">
      <div class="score-half team-a">
        <div class="team-title">${m.team_a}${serviceBall(m, 'a')}</div>
        <button class="score-action top-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'a', 1)"` : 'disabled'}>+</button>
        <div class="mega-score">${m.score_a == null ? 0 : m.score_a}</div>
        <button class="score-action bottom-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'a', -1)"` : 'disabled'}>−</button>
      </div>

      <div class="center-controls">
        <div class="mini-meta">T${m.court || '-'} · ${m.phase}</div>
        ${canEditMatch(m) ? `<button class="danger finish-btn" onclick="finishMatch(${m.id})">Terminer</button>` : lockedMatchHtml(m)}
      </div>

      <div class="score-half team-b">
        <div class="team-title">${m.team_b}${serviceBall(m, 'b')}</div>
        <button class="score-action top-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'b', 1)"` : 'disabled'}>+</button>
        <div class="mega-score">${m.score_b == null ? 0 : m.score_b}</div>
        <button class="score-action bottom-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'b', -1)"` : 'disabled'}>−</button>
      </div>
    </div>
  `;
}

// Compatibilité ancienne URL/bouton : on affiche maintenant la sélection visuelle des matchs.
function loadCourt(showError = true) {
  renderScoreSection();
}


async function changePoint(id, side, delta) {
  const m = matches.find(x => x.id === id);
  if (!m) return;
  const currentA = m.score_a == null ? 0 : m.score_a;
  const currentB = m.score_b == null ? 0 : m.score_b;
  const newA = side === 'a' ? Math.max(0, currentA + delta) : currentA;
  const newB = side === 'b' ? Math.max(0, currentB + delta) : currentB;
  const { error } = await client.from('matches').update({ score_a: newA, score_b: newB }).eq('id', id);
  if (error) {
    alert('Erreur mise à jour score : ' + error.message);
    return;
  }
  syncServiceHistoryAfterPoint(m, side, delta, newA, newB);
  await loadData();
}

async function addPoint(id, side) {
  const m = matches.find(x => x.id === id);
  const newA = (m.score_a == null ? 0 : m.score_a) + (side === 'a' ? 1 : 0);
  const newB = (m.score_b == null ? 0 : m.score_b) + (side === 'b' ? 1 : 0);
  const { error } = await client.from('matches').update({ score_a: newA, score_b: newB }).eq('id', id);
  if (error) {
    alert('Erreur mise à jour score : ' + error.message);
    return;
  }
  await loadData();
}

async function undoPoint(id) {
  const m = matches.find(x => x.id === id);
  if ((m.score_a == null ? 0 : m.score_a) >= (m.score_b == null ? 0 : m.score_b) && (m.score_a == null ? 0 : m.score_a) > 0) {
    await client.from('matches').update({ score_a: (m.score_a == null ? 0 : m.score_a) - 1 }).eq('id', id);
  } else if ((m.score_b == null ? 0 : m.score_b) > 0) {
    await client.from('matches').update({ score_b: (m.score_b == null ? 0 : m.score_b) - 1 }).eq('id', id);
  }
  await loadData();
}

async function finishMatch(id) {
  const m = matches.find(x => x.id === id);
  if ((m.score_a == null ? 0 : m.score_a) === (m.score_b == null ? 0 : m.score_b)) {
    alert('Match nul impossible : ajoute un point avant de terminer.');
    return;
  }
  if (!confirm(`Confirmer le score ?\n${m.team_a}: ${m.score_a == null ? 0 : m.score_a}\n${m.team_b}: ${m.score_b == null ? 0 : m.score_b}`)) return;
  const winner = (m.score_a == null ? 0 : m.score_a) > (m.score_b == null ? 0 : m.score_b) ? m.team_a : m.team_b;
  const completedAt = new Date().toISOString();
  let result = await client.from('matches').update({ status: 'done', winner, completed_at: completedAt }).eq('id', id);
  if (result.error) {
    result = await client.from('matches').update({ status: 'done', winner }).eq('id', id);
  }
  if (result.error) {
    alert('Erreur fin de match : ' + result.error.message);
    return;
  }
  saveLocalCompletedTime(id, completedAt);
  delete matchEditCodes[id];
  await loadData();
}

function requestAdminAccess() {
  if (adminUnlocked) {
    show('admin');
    return;
  }
  const code = prompt('Code admin :');
  if (code === null) return;
  unlockAdminCode(code);
}

function unlockAdminCode(code) {
  if (code === 'keke' || code === settings.admin_code) {
    adminUnlocked = true;
    show('admin');
    const panel = document.getElementById('adminPanel');
    const msg = document.getElementById('adminMsg');
    if (panel) panel.classList.remove('hidden');
    ensureAdminPriorityTools();
    if (msg) msg.innerText = 'Admin déverrouillé ✅';
    renderAdminAlwaysVisibleTools();
    renderAdmin();
    renderBrackets();
  } else {
    alert('Code admin incorrect.');
  }
}

// Compatibilité ancien bouton éventuel
function unlockAdmin() {
  requestAdminAccess();
}


function ensureAdminPriorityTools() {
  const panel = document.getElementById('adminPanel');
  if (!panel) return;
  if (document.getElementById('forfeitAdmin') && document.getElementById('resetMatchAdmin')) return;
  const toolsHtml = `
    <div class="admin-priority-tools admin-priority-tools-forced">
      <article class="admin-card admin-card-wide admin-tool-forfeit">
        <div class="admin-card-head">
          <div>
            <p class="eyebrow dark">Action rapide</p>
            <h3>Forfait avec score choisi</h3>
          </div>
          <span class="admin-action-badge danger-badge">Forfait</span>
        </div>
        <p class="small">Choisis le match, le vainqueur et le score à appliquer. Le match sera marqué comme terminé.</p>
        <div id="forfeitAdmin" class="admin-list-panel"></div>
      </article>
      <article class="admin-card admin-card-wide admin-tool-reset">
        <div class="admin-card-head">
          <div>
            <p class="eyebrow dark">Action rapide</p>
            <h3>Reset match admin</h3>
          </div>
          <span class="admin-action-badge reset-badge">Reset</span>
        </div>
        <p class="small">Remet un match à 0-0, le déverrouille et le replace dans les matchs à jouer.</p>
        <div id="resetMatchAdmin" class="admin-list-panel"></div>
      </article>
    </div>`;
  panel.insertAdjacentHTML('afterbegin', toolsHtml);
}


function poolLabelForTeamIndex(index, desiredCount) {
  const sizes = poolSizesForCount(Number(desiredCount || registeredCount_v2060()), Number(settings && settings.courts_count) || 6);
  const poolNames = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  let cursor = 0;
  for (let i = 0; i < sizes.length; i++) {
    cursor += sizes[i];
    if (index <= cursor) return poolNames[i] || '';
  }
  return '';
}
function defaultTeamNameByIndex(index) {
  return `Équipe ${String(index).padStart(2,'0')}`;
}
function teamRowForAdmin(index) {
  const existing = teams.find(t => Number(t.id) === Number(index));
  const desired = registeredCount_v2060();
  return existing || { id:index, name:defaultTeamNameByIndex(index), level:'Loisir', initial_pool:poolLabelForTeamIndex(index, desired), __new:true };
}

function renderAdmin() {
  ensureAdminPriorityTools();
  if (!settings) return;
  document.getElementById('cfgStart').value = settings.start_time || '09:30';
  document.getElementById('cfgDuration').value = settings.match_duration || 12;
  document.getElementById('cfgBreak').value = settings.break_duration || 3;
  document.getElementById('cfgRoundBreak').value = settings.break_between_rounds || 15;
  document.getElementById('cfgCourts').value = settings.courts_count || 6;

  const div = document.getElementById('teamsAdmin');
  if (!div) return;
  div.innerHTML = teams.map(t => `
    <div class="team-edit">
      <span>${t.initial_pool}${String(t.id).padStart(2,'0')}</span>
      <input data-team-id="${t.id}" value="${t.name}" />
    </div>
  `).join('');

  const codesDiv = document.getElementById('codesAdmin');
  if (codesDiv && adminUnlocked) {
    const codeMap = buildTeamRefCodeMap(false);
    const refCountByPhase = {};
    ['Brassage 1', 'Brassage 2'].forEach(phase => {
      refCountByPhase[phase] = {};
      teams.forEach(t => refCountByPhase[phase][t.name] = 0);
      matches.filter(m => m.phase === phase && m.referee_team).forEach(m => {
        refCountByPhase[phase][m.referee_team] = (refCountByPhase[phase][m.referee_team] || 0) + 1;
      });
    });

    function phaseBalanceMsg(phase) {
      const counts = teams.map(t => refCountByPhase[phase][t.name] || 0);
      const active = counts.filter(c => c > 0);
      const base = active.length ? active : counts;
      const min = base.length ? Math.min(...base) : 0;
      const max = base.length ? Math.max(...base) : 0;
      return max - min <= 1
        ? `<span class="ok">${phase} équilibré (${min} à ${max})</span>`
        : `<span class="warn">${phase} à corriger (${min} à ${max})</span>`;
    }

    codesDiv.innerHTML = `<h3>Codes arbitres par équipe</h3>` +
      `<p class="small">Codes fixes : modification uniquement ici puis bouton sauvegarder. En tableau, arbitrage libre : n'importe quelle équipe saisit son code.</p>` +
      `<table><tr><th>Équipe</th><th>Code arbitre</th><th>B1</th><th>B2</th></tr>` +
      teams.map(t => `<tr><td>${t.name}</td><td><input class="code-input" data-ref-code-team="${escapeAttr(t.name)}" value="${codeMap[t.name] || ''}" inputmode="numeric" maxlength="4" placeholder="auto" /></td><td>${refCountByPhase['Brassage 1'][t.name] || 0}</td><td>${refCountByPhase['Brassage 2'][t.name] || 0}</td></tr>`).join('') +
      `</table>` +
      `<button onclick="saveRefCodes()">Sauvegarder codes arbitres</button>` +
      `<button onclick="rebalanceRefereesForBrassages()">Rééquilibrer arbitres brassages</button>`;
  }
  renderAdminForfeit();
  renderAdminMatchReset();
  renderAdminScoreCorrections();
}


function renderAdminForfeit() {
  const div = document.getElementById('forfeitAdmin');
  if (!div || !adminUnlocked) return;

  const eligible = matches
    .filter(m => m.team_a && m.team_b && m.team_a !== 'À définir' && m.team_b !== 'À définir')
    .sort((a,b) =>
      String(a.phase || '').localeCompare(String(b.phase || '')) ||
      Number(a.court || 999) - Number(b.court || 999) ||
      Number(a.match_order || 0) - Number(b.match_order || 0) ||
      String(a.scheduled_time || '').localeCompare(String(b.scheduled_time || '')) ||
      Number(a.id || 0) - Number(b.id || 0)
    );

  if (!eligible.length) {
    div.innerHTML = '<div class="card">Aucun match disponible pour forfait.</div>';
    return;
  }

  div.innerHTML = `
    <div class="forfeit-admin-grid">
      <label><span>Match</span>
        <select id="forfeitMatch" onchange="updateForfeitWinnerOptions()">
          ${eligible.map(m => `<option value="${m.id}">${m.phase || '-'} · T${m.court || '-'} · ${m.team_a} vs ${m.team_b} ${m.status === 'done' ? '(terminé)' : ''}</option>`).join('')}
        </select>
      </label>
      <label><span>Vainqueur</span>
        <select id="forfeitWinner"></select>
      </label>
      <label><span>Score vainqueur</span>
        <input id="forfeitWinnerScore" type="number" min="0" value="15" />
      </label>
      <label><span>Score perdant</span>
        <input id="forfeitLoserScore" type="number" min="0" value="0" />
      </label>
      <button class="danger" onclick="adminApplyForfeit()">Appliquer forfait</button>
    </div>
  `;
  updateForfeitWinnerOptions();
}

function updateForfeitWinnerOptions() {
  const matchSelect = document.getElementById('forfeitMatch');
  const winnerSelect = document.getElementById('forfeitWinner');
  if (!matchSelect || !winnerSelect) return;
  const m = matches.find(x => String(x.id) === String(matchSelect.value));
  if (!m) return;
  winnerSelect.innerHTML = `
    <option value="a">${m.team_a}</option>
    <option value="b">${m.team_b}</option>
  `;
  const winInput = document.getElementById('forfeitWinnerScore');
  if (winInput) winInput.value = isPointsBrassage_v2037(m) ? Math.max(brassageTarget_v2037(m), brassageWinByTwo_v2038(m) ? 2 : 1) : 15;
}

async function adminApplyForfeit() {
  if (!adminUnlocked) return;
  const matchSelect = document.getElementById('forfeitMatch');
  const winnerSelect = document.getElementById('forfeitWinner');
  const winInput = document.getElementById('forfeitWinnerScore');
  const loseInput = document.getElementById('forfeitLoserScore');
  if (!matchSelect || !winnerSelect || !winInput || !loseInput) return;

  const m = matches.find(x => String(x.id) === String(matchSelect.value));
  if (!m) return;

  const winnerSide = winnerSelect.value;
  const winnerScore = Number(winInput.value || 0);
  const loserScore = Number(loseInput.value || 0);
  if (winnerScore === loserScore) {
    alert('Score forfait invalide : il faut un vainqueur.');
    return;
  }

  if (isPointsBrassage_v2037(m)) { const error = pointsFinalError_v2037(winnerScore,loserScore,m); if (error || winnerScore <= loserScore) { alert(error || 'Le score du vainqueur doit être supérieur à celui du perdant.'); return; } }
  const scoreA = winnerSide === 'a' ? winnerScore : loserScore;
  const scoreB = winnerSide === 'b' ? winnerScore : loserScore;
  const winner = winnerSide === 'a' ? m.team_a : m.team_b;
  const completedAt = new Date().toISOString();

  if (!confirm(`Appliquer forfait ?\n${m.team_a} ${scoreA} - ${scoreB} ${m.team_b}\nVainqueur : ${winner}`)) return;

  let result = await client.from('matches').update({
    score_a: scoreA,
    score_b: scoreB,
    winner,
    status: 'done',
    completed_at: completedAt
  }).eq('id', m.id);

  if (result.error) {
    result = await client.from('matches').update({
      score_a: scoreA,
      score_b: scoreB,
      winner,
      status: 'done'
    }).eq('id', m.id);
  }

  if (result.error) {
    alert('Erreur forfait : ' + result.error.message);
    return;
  }

  saveLocalCompletedTime(m.id, completedAt);
  document.getElementById('adminMsg').innerText = 'Forfait appliqué ✅';
  await loadData();
}


function renderAdminMatchReset() {
  const div = document.getElementById('resetMatchAdmin');
  if (!div || !adminUnlocked) return;

  const eligible = matches
    .filter(m => m.team_a && m.team_b && m.team_a !== 'À définir' && m.team_b !== 'À définir')
    .sort((a,b) =>
      String(a.phase || '').localeCompare(String(b.phase || '')) ||
      Number(a.court || 999) - Number(b.court || 999) ||
      Number(a.match_order || 0) - Number(b.match_order || 0) ||
      String(a.scheduled_time || '').localeCompare(String(b.scheduled_time || '')) ||
      Number(a.id || 0) - Number(b.id || 0)
    );

  if (!eligible.length) {
    div.innerHTML = '<div class="card">Aucun match disponible à réinitialiser.</div>';
    return;
  }

  div.innerHTML = `
    <div class="forfeit-admin-grid">
      <label><span>Match à reset</span>
        <select id="resetMatchSelect">
          ${eligible.map(m => `<option value="${m.id}">${m.phase || '-'} · T${m.court || '-'} · ${m.team_a} vs ${m.team_b} · ${m.status || 'pending'} ${m.score_a != null || m.score_b != null ? `(${m.score_a == null ? 0 : m.score_a}-${m.score_b == null ? 0 : m.score_b})` : ''}</option>`).join('')}
        </select>
      </label>
      <button class="danger" onclick="adminResetMatch()">Reset ce match</button>
    </div>
  `;
}

async function adminResetMatch() {
  if (!adminUnlocked) return;
  const select = document.getElementById('resetMatchSelect');
  if (!select) return;
  const m = matches.find(x => String(x.id) === String(select.value));
  if (!m) return;

  if (!confirm(`Reset match ?\n${m.phase || '-'} · Terrain ${m.court || '-'}\n${m.team_a} vs ${m.team_b}\n\nLe score sera remis à 0-0 et le match redeviendra à jouer.`)) return;

  const fullPayload = {
    score_a: 0,
    score_b: 0,
    winner: null,
    status: 'pending',
    started_at: null,
    completed_at: null
  };

  let result = await client.from('matches').update(fullPayload).eq('id', m.id);
  if (result.error) {
    result = await client.from('matches').update({
      score_a: 0,
      score_b: 0,
      winner: null,
      status: 'pending'
    }).eq('id', m.id);
  }

  if (result.error) {
    alert('Erreur reset match : ' + result.error.message);
    return;
  }

  clearLocalCompletedTime(m.id);
  if (activeScoreMatchId === m.id) activeScoreMatchId = null;
  delete matchEditCodes[m.id];
  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = 'Match réinitialisé ✅';
  await loadData();
}

function renderAdminScoreCorrections() {
  const div = document.getElementById('scoreCorrectionsAdmin');
  if (!div || !adminUnlocked) return;
  const done = matches
    .filter(m => m.status === 'done')
    .sort((a,b) => (Date.parse(getCompletionIso(b)) || 0) - (Date.parse(getCompletionIso(a)) || 0) || (b.id || 0) - (a.id || 0));
  if (!done.length) {
    div.innerHTML = '<div class="admin-empty-state">Aucun match terminé à corriger.</div>';
    return;
  }
  div.innerHTML = `<div class="admin-correction-list">` + done.map(m => {
    const completed = formatTime(getCompletionIso(m));
    const a = m.score_a == null ? 0 : m.score_a;
    const b = m.score_b == null ? 0 : m.score_b;
    return `<article class="admin-correction-card">
      <div class="admin-correction-main">
        <div class="admin-correction-meta">
          <span class="match-status-badge neutral">T${m.court || '-'}</span>
          <span>${m.phase || '-'}</span>
          <span>${completed ? 'Enregistré ' + completed : 'Heure inconnue'}</span>
        </div>
        <div class="admin-correction-title">${m.team_a || '-'} <strong>${a} - ${b}</strong> ${m.team_b || '-'}</div>
        <div class="admin-correction-sub">Arbitre : ${m.referee || m.referee_team || 'non renseigné'}</div>
      </div>
      <div class="admin-correction-edit">
        <label>${m.team_a || 'Équipe A'}<input id="fixA_${m.id}" type="number" min="0" value="${a}"></label>
        <label>${m.team_b || 'Équipe B'}<input id="fixB_${m.id}" type="number" min="0" value="${b}"></label>
        <button class="admin-primary" onclick="adminUpdateScore(${m.id})">Enregistrer</button>
      </div>
    </article>`;
  }).join('') + `</div>`;
}

async function adminUpdateScore(id) {
  if (!adminUnlocked) return;
  const m = matches.find(x => String(x.id) === String(id));
  if (!m || m.status !== 'done' || isArchivedMatch_v173y(m)) return;
  const aInput=document.getElementById(`fixA_${id}`), bInput=document.getElementById(`fixB_${id}`);
  const a = aInput && aInput.value !== '' ? Number(aInput.value) : NaN;
  const b = bInput && bInput.value !== '' ? Number(bInput.value) : NaN;
  if (![a,b].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647)) { alert('Saisis deux scores entiers positifs ou nuls.'); return; }
  if (a === b) { alert('Match nul impossible.'); return; }
  if (isPointsBrassage_v2037(m)) { const error = pointsFinalError_v2037(a,b,m); if (error) { alert(error); return; } }
  const bracket = isBracketMatch(m);
  if (bracket) { const error=validateFinalScore({...m,score_a:a,score_b:b}); if(error){alert(error);return;} }
  const winner = a > b ? m.team_a : m.team_b;
  const completedAt = getCompletionIso(m) || new Date().toISOString();
  const note=bracket && winner!==m.winner ? '\n\nLe vainqueur change. Les qualifications du vainqueur et du perdant seront mises à jour ensemble. Si un match suivant est déjà engagé, la correction sera refusée.' : '';
  if (!confirm(`Confirmer la correction ?
${m.team_a} ${a} - ${b} ${m.team_b}
Vainqueur : ${winner}${note}`)) return;
  if (bracket) {
    // Une seule transaction : aucun repli sur une mise à jour isolée du score.
    const result=await client.rpc('csm_correct_bracket_v2054',{p_id:m.id,p_expected:m,p_a:a,p_b:b});
    if(result.error || result.data?.corrected!==true){
      alert('Correction non confirmée : '+(result.error?.message||'Réponse serveur inconnue.')+'\nActualise et vérifie le score avant de réessayer.');
      return;
    }
    const msg=document.getElementById('adminMsg');
    if(msg)msg.innerText=`Score corrigé ✅ ${result.data.propagated||0} qualification(s) mise(s) à jour.`;
    await loadData(); return true;
  }
  // Brassage : comportement existant conservé, sans régénérer les tableaux.
  let result = await client.from('matches').update({ score_a: a, score_b: b, winner, status: 'done', completed_at: completedAt }).eq('id', id);
  if (result.error) {
    result = await client.from('matches').update({ score_a: a, score_b: b, winner, status: 'done' }).eq('id', id);
  }
  if (result.error) { alert('Erreur correction score : ' + result.error.message); return; }
  saveLocalCompletedTime(id, completedAt);
  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = 'Score corrigé ✅ Classements recalculés automatiquement.';
  await loadData(); return true;
}

async function saveSettings() {
  if (!adminUnlocked) return;
  const payload = {
    start_time: document.getElementById('cfgStart').value,
    match_duration: Number(document.getElementById('cfgDuration').value),
    break_duration: Number(document.getElementById('cfgBreak').value),
    break_between_rounds: Number(document.getElementById('cfgRoundBreak').value),
    courts_count: Number(document.getElementById('cfgCourts').value),
    updated_at: new Date().toISOString()
  };
  const { error } = await client.from('settings').update(payload).eq('id', 1);
  document.getElementById('adminMsg').innerText = error ? error.message : 'Configuration sauvegardée ✅';
  await loadData();
}

async function saveTeams() {
  if (!adminUnlocked) return;
  const inputs = [...document.querySelectorAll('[data-team-id]')];
  for (const input of inputs) {
    await client.from('teams').update({ name: input.value }).eq('id', Number(input.dataset.teamId));
  }
  document.getElementById('adminMsg').innerText = 'Noms équipes sauvegardés ✅';
  await loadData();
}

function addMinutes(time, minutes) {
  const [h,m] = time.split(':').map(Number);
  const total = h*60 + m + minutes;
  return `${String(Math.floor(total/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`;
}



function defaultTeamCode(team) {
  const idx = teams.findIndex(t => t.name === team.name || t.id === team.id);
  const n = Number(team.id || (idx + 1) || 1);
  return String(n).padStart(4, '0').slice(-4);
}

function defaultCodeForTeamName(teamName) {
  const t = teams.find(x => x.name === teamName);
  if (!t) return '';
  return defaultTeamCode(t);
}

function isValidRefCode(code) {
  return /^\d{4}$/.test(String(code || ''));
}

function escapeAttr(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildTeamRefCodeMap(allowGenerate = false) {
  const map = {};

  // 1 code fixe par équipe : par défaut 0001, 0002, 0003...
  // Les codes sauvegardés en admin restent prioritaires, mais on ne génère plus jamais d'aléatoire.
  teams.forEach(t => {
    map[t.name] = defaultTeamCode(t);
  });

  matches.forEach(m => {
    const referee = m.referee_team;
    const code = String(m.access_code || '').trim();
    if (!referee || !isValidRefCode(code)) return;
    map[referee] = code;
  });

  return map;
}

async function saveRefCodes() {
  if (!adminUnlocked) return;
  const inputs = [...document.querySelectorAll('[data-ref-code-team]')];
  const used = new Set();
  const codeMap = {};

  for (const input of inputs) {
    const teamName = input.dataset.refCodeTeam;
    const code = String(input.value || '').trim();
    if (!isValidRefCode(code)) {
      document.getElementById('adminMsg').innerText = `Code invalide pour ${teamName} : il faut exactement 4 chiffres.`;
      return;
    }
    if (used.has(code)) {
      document.getElementById('adminMsg').innerText = `Code en doublon : ${code}. Chaque équipe doit avoir un code différent.`;
      return;
    }
    used.add(code);
    codeMap[teamName] = code;
  }

  for (const [teamName, code] of Object.entries(codeMap)) {
    const result = await client.from('matches').update({ access_code: code }).eq('referee_team', teamName).select('id');
    if (result.error || (!result.data?.length && window.adminDraftDirty_v2047?.('code:' + teamName))) {
      document.getElementById('adminMsg').innerText = 'Code non enregistré pour ' + teamName + ' : ' + (result.error?.message || 'aucun match attribué à cette équipe.');
      await loadData(); return false;
    }
    window.adminDraftCommit_v2047?.('code:' + teamName);
  }

  document.getElementById('adminMsg').innerText = 'Codes arbitres sauvegardés ✅';
  await loadData(); return true;
}

function withTeamAccessCodes(rows) {
  const codeMap = buildTeamRefCodeMap(true);
  return rows.map(r => ({
    ...r,
    access_code: r.referee_team ? codeMap[r.referee_team] : null
  }));
}

function pickReferee(poolTeams, teamA, teamB, slot) {
  const available = poolTeams.filter(t => t !== teamA && t !== teamB);
  if (!available.length) return null;
  return available[slot % available.length];
}

function withAccessCodes(rows, start = 1) {
  // Compatibilité ancien nom : maintenant le code dépend de l'équipe arbitre, pas du match.
  return withTeamAccessCodes(rows);
}

function previousRefCounts(phase) {
  const counts = {};
  teams.forEach(t => counts[t.name] = 0);
  matches.filter(m => m.phase === phase && m.referee_team).forEach(m => {
    counts[m.referee_team] = (counts[m.referee_team] || 0) + 1;
  });
  return counts;
}

function assignBalancedRefsInPools(rows, initialCounts = {}) {
  // Règle métier : l'arbitre doit appartenir à la même poule que le match,
  // ne doit pas jouer ce match, et la charge doit être lissée au maximum.
  const groups = {};
  rows.forEach((row, idx) => {
    const key = `${row.phase || ''}||${row.pool || ''}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push({ row, idx });
  });

  const totalCounts = {};
  teams.forEach(t => totalCounts[t.name] = Number(initialCounts[t.name] || 0));

  Object.values(groups).forEach(group => {
    // Ordre déterministe des 6 matchs de la poule.
    group.sort((a,b) =>
      Number(a.row.match_order || 0) - Number(b.row.match_order || 0) ||
      String(a.row.scheduled_time || '').localeCompare(String(b.row.scheduled_time || '')) ||
      Number(a.row.id || 0) - Number(b.row.id || 0)
    );

    const poolTeamNames = [];
    group.forEach(({ row }) => {
      [row.team_a, row.team_b].forEach(name => {
        if (name && name !== 'À définir' && !poolTeamNames.includes(name)) poolTeamNames.push(name);
      });
    });

    const phasePoolCounts = {};
    poolTeamNames.forEach(name => phasePoolCounts[name] = 0);

    group.forEach(({ row }) => {
      // Important : uniquement une équipe de cette poule, jamais d'un autre terrain.
      const available = poolTeamNames.filter(name => name !== row.team_a && name !== row.team_b);
      const referee = available.sort((a,b) =>
        // 1) équilibrage dans cette poule/phase : évite les 0/3.
        (phasePoolCounts[a] || 0) - (phasePoolCounts[b] || 0) ||
        // 2) pour le Brassage 2, tient compte du cumul déjà arbitré en Brassage 1.
        (totalCounts[a] || 0) - (totalCounts[b] || 0) ||
        // 3) rotation stable.
        String(a).localeCompare(String(b))
      )[0] || null;

      row.referee_team = referee;
      if (referee) {
        phasePoolCounts[referee] = (phasePoolCounts[referee] || 0) + 1;
        totalCounts[referee] = (totalCounts[referee] || 0) + 1;
      }
    });
  });

  return rows;
}

function refCountsFromRows(rows) {
  const counts = {};
  teams.forEach(t => counts[t.name] = 0);
  rows.forEach(row => {
    if (row.referee_team) counts[row.referee_team] = (counts[row.referee_team] || 0) + 1;
  });
  return counts;
}

async function rebalanceRefereesForBrassages() {
  if (!adminUnlocked) return;
  if (!confirm('Rééquilibrer les arbitres des brassages existants ? Les scores ne seront pas modifiés.')) return;

  const codeMap = buildTeamRefCodeMap(true);
  const sortMatches = (list) => list.slice().sort((a,b) =>
    String(a.phase || '').localeCompare(String(b.phase || '')) ||
    String(a.pool || '').localeCompare(String(b.pool || '')) ||
    Number(a.match_order || 0) - Number(b.match_order || 0) ||
    String(a.scheduled_time || '').localeCompare(String(b.scheduled_time || '')) ||
    Number(a.id || 0) - Number(b.id || 0)
  );

  const b1 = sortMatches(matches.filter(m => m.phase === 'Brassage 1')).map(m => ({ ...m }));
  const b2 = sortMatches(matches.filter(m => m.phase === 'Brassage 2')).map(m => ({ ...m }));
  const newB1 = assignBalancedRefsInPools(b1, {});
  const newB2 = assignBalancedRefsInPools(b2, refCountsFromRows(newB1));
  const rowsToUpdate = [...newB1, ...newB2].filter(r => r.id);

  for (const row of rowsToUpdate) {
    const referee = row.referee_team || null;
    await client.from('matches').update({
      referee_team: referee,
      access_code: referee ? (codeMap[referee] || defaultCodeForTeamName(referee)) : null
    }).eq('id', row.id);
  }

  document.getElementById('adminMsg').innerText = `Arbitres rééquilibrés ✅ (${rowsToUpdate.length} matchs mis à jour)`;
  await loadData();
}


function generateBrassage1Rows() {
  const pairIdx = [[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]];
  const rows = [];
  const pools = ['A','B','C','D','E','F'];
  const slotStep = slotStepMinutes('Brassage 1');

  pools.forEach((pool, poolIndex) => {
    const poolTeams = teams.filter(t => t.initial_pool === pool).sort((a,b) => a.id-b.id).map(t => t.name);
    pairIdx.forEach((pair, slot) => {
      const teamA = poolTeams[pair[0]];
      const teamB = poolTeams[pair[1]];
      rows.push({
        phase: 'Brassage 1',
        pool,
        court: poolIndex + 1,
        scheduled_time: addMinutes(settings.start_time, slot * slotStep),
        team_a: teamA,
        team_b: teamB,
        referee_team: null,
        score_a: null,
        score_b: null,
        winner: null,
        status: 'pending'
      });
    });
  });
  return withAccessCodes(assignBalancedRefsInPools(rows), 1);
}

async function regenerateBrassage1() {
  if (!adminUnlocked) return;
  if (!confirm('Régénérer brassage 1 ? Les matchs Brassage 1 existants seront supprimés.')) return;
  await client.from('matches').delete().eq('phase', 'Brassage 1');
  const rows = generateBrassage1Rows();
  const { error } = await client.from('matches').insert(rows);
  document.getElementById('adminMsg').innerText = error ? error.message : 'Brassage 1 régénéré ✅';
  await loadData();
}


function randomMatchScore(m) {
  const target = brassageMode_v2037(m) === 'points' ? brassageTarget_v2037(m) : 15;
  const advantage = brassageMode_v2037(m) === 'points' && brassageWinByTwo_v2038(m);
  const loserScore = brassageMode_v2037(m) === 'points' ? Math.floor(Math.random() * (target + (advantage ? 5 : 0))) : 6 + Math.floor(Math.random() * 8);
  const winnerScore = advantage ? Math.max(target, loserScore + 2) : target;
  if (Math.random() < 0.5) return { score_a: winnerScore, score_b: loserScore };
  return { score_a: loserScore, score_b: winnerScore };
}

async function fillRandomMissingResults(phase) {
  if (!adminUnlocked) return;
  const label = phase === 'all' ? 'tous les brassages' : phase;
  if (!confirm(`Remplir aléatoirement les résultats manquants pour ${label} ?\nLes matchs déjà terminés ne seront pas modifiés.`)) return;

  const target = matches.filter(m => {
    const isTargetPhase = phase === 'all' ? (m.phase === 'Brassage 1' || m.phase === 'Brassage 2') : m.phase === phase;
    return isTargetPhase && m.team_a && m.team_b && (m.status !== 'done' || m.score_a === null || m.score_b === null);
  });

  if (!target.length) {
    document.getElementById('adminMsg').innerText = `Aucun résultat manquant pour ${label}.`;
    return;
  }

  for (const m of target) {
    const score = randomMatchScore(m);
    const winner = score.score_a > score.score_b ? m.team_a : m.team_b;
    const completedAt = new Date(Date.now() + Math.floor(Math.random() * 1000)).toISOString();
    let result = await client.from('matches').update({
      score_a: score.score_a,
      score_b: score.score_b,
      winner,
      status: 'done',
      completed_at: completedAt
    }).eq('id', m.id);
    if (result.error) {
      result = await client.from('matches').update({
        score_a: score.score_a,
        score_b: score.score_b,
        winner,
        status: 'done'
      }).eq('id', m.id);
    }
    if (!result.error) saveLocalCompletedTime(m.id, completedAt);
  }

  document.getElementById('adminMsg').innerText = `${target.length} résultat(s) rempli(s) aléatoirement pour ${label} ✅`;
  await loadData();
}

async function resetScores() {
  if (!adminUnlocked) return;
  if (!confirm('Reset tous les scores ?')) return;
  const { error } = await client.from('matches').update({
    score_a: null, score_b: null, winner: null, status: 'pending'
  }).neq('id', 0);
  document.getElementById('adminMsg').innerText = error ? error.message : 'Scores reset ✅';
  await loadData();
}


function getPhasePoolRanking(phase, pool) {
  return poolStats(phase, pool).map(([name, s], index) => ({
    name,
    rank: index + 1,
    score: s.score,
    diff: s.diff,
    pm: s.pm
  }));
}

function getBrassage2StartTime() {
  const slotStep = slotStepMinutes('Brassage 1');
  const counts = {};
  for(const m of matches.filter(m=>m.phase==='Brassage 1')) counts[m.court]=(counts[m.court]||0)+1;
  const sizes=poolSizesForCount(getTournamentTeamCount(), Number(settings?.courts_count)||6);
  const waves=Math.max(0,...Object.values(counts),...sizes.map(n=>n*(n-1)/2));
  const brassage1Duration = waves * slotStep;
  return addMinutes(settings.start_time, brassage1Duration + Number(settings.break_between_rounds));
}

function generateRoundRobinRows(phase, poolName, court, poolTeams, startTime) {
  const pairIdx = [[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]];
  const slotStep = slotStepMinutes(phase);
  return pairIdx.map((pair, slot) => {
    const teamA = poolTeams[pair[0]];
    const teamB = poolTeams[pair[1]];
    return {
      phase,
      pool: poolName,
      court,
      scheduled_time: addMinutes(startTime, slot * slotStep),
      team_a: teamA,
      team_b: teamB,
      referee_team: null,
      score_a: null,
      score_b: null,
      winner: null,
      status: 'pending'
    };
  });
}

async function generateBrassage2() {
  if (!adminUnlocked) return;

  const b1Matches = matches.filter(m => m.phase === 'Brassage 1');
  if (b1Matches.length !== 36) {
    document.getElementById('adminMsg').innerText = `Impossible : il faut 36 matchs en Brassage 1, trouvés ${b1Matches.length}.`;
    return;
  }

  const unfinished = b1Matches.filter(m => m.status !== 'done' || m.score_a === null || m.score_b === null);
  if (unfinished.length > 0) {
    document.getElementById('adminMsg').innerText = `Impossible : ${unfinished.length} match(s) de Brassage 1 ne sont pas terminés.`;
    return;
  }

  if (!confirm('Générer le Brassage 2 ? Les matchs Brassage 2 existants seront supprimés.')) return;

  const rankings = {};
  ['A','B','C','D','E','F'].forEach(pool => {
    rankings[pool] = getPhasePoolRanking('Brassage 1', pool);
    if (rankings[pool].length !== 4) {
      throw new Error(`Poule ${pool} invalide : ${rankings[pool].length} équipes classées.`);
    }
  });

  const b2Pools = [
    { name:'G', court:1, source:[['A',1],['B',2],['C',3],['D',4]] },
    { name:'H', court:2, source:[['B',1],['C',2],['D',3],['E',4]] },
    { name:'I', court:3, source:[['C',1],['D',2],['E',3],['F',4]] },
    { name:'J', court:4, source:[['D',1],['E',2],['F',3],['A',4]] },
    { name:'K', court:5, source:[['E',1],['F',2],['A',3],['B',4]] },
    { name:'L', court:6, source:[['F',1],['A',2],['B',3],['C',4]] }
  ];

  const startB2 = getBrassage2StartTime();
  let rows = [];
  b2Pools.forEach(p => {
    const poolTeams = p.source.map(([pool, rank]) => rankings[pool][rank-1].name);
    rows.push(...generateRoundRobinRows('Brassage 2', p.name, p.court, poolTeams, startB2));
  });
  rows = withAccessCodes(assignBalancedRefsInPools(rows, previousRefCounts('Brassage 1')), 37);

  await client.from('matches').delete().eq('phase', 'Brassage 2');
  const { error } = await client.from('matches').insert(rows);

  document.getElementById('adminMsg').innerText = error
    ? error.message
    : `Brassage 2 généré ✅ Départ ${startB2}, ${rows.length} matchs créés.`;
  await loadData();
}



function aggregatePhaseStats(phase) {
  const stats = {};
  teams.forEach(t => stats[t.name] = { score:0, diff:0, pm:0, v:0, d:0, mj:0 });
  matches.filter(m => m.phase === phase).forEach(m => {
    if (m.score_a === null || m.score_b === null) return;
    if (!stats[m.team_a]) stats[m.team_a] = { score:0, diff:0, pm:0, v:0, d:0, mj:0 };
    if (!stats[m.team_b]) stats[m.team_b] = { score:0, diff:0, pm:0, v:0, d:0, mj:0 };
    const da = m.score_a - m.score_b;
    const db = m.score_b - m.score_a;
    stats[m.team_a].mj++; stats[m.team_b].mj++;
    stats[m.team_a].pm += m.score_a; stats[m.team_b].pm += m.score_b;
    stats[m.team_a].diff += da; stats[m.team_b].diff += db;
    if (m.score_a > m.score_b) { stats[m.team_a].v++; stats[m.team_b].d++; stats[m.team_a].score += 10000 + da; stats[m.team_b].score += db; }
    if (m.score_b > m.score_a) { stats[m.team_b].v++; stats[m.team_a].d++; stats[m.team_b].score += 10000 + db; stats[m.team_a].score += da; }
  });
  return stats;
}

function teamNumberFromName(name) {
  const m = String(name || '').match(/(\d+)/);
  return m ? Number(m[1]) : 9999;
}

function globalRanking() {
  // Classement tableaux demandé : B2 uniquement en priorité, puis B1 en tie-break.
  // Pas de total B1+B2, pas de Diff B2 comme critère visible.
  const b2 = aggregatePhaseStats('Brassage 2');
  const b1 = aggregatePhaseStats('Brassage 1');
  return teams.map(t => ({
    name: t.name,
    b2Score: (b2[t.name] && b2[t.name].score != null ? b2[t.name].score : 0),
    b1Score: (b1[t.name] && b1[t.name].score != null ? b1[t.name].score : 0)
  })).sort((a,b) =>
    b.b2Score - a.b2Score ||
    b.b1Score - a.b1Score ||
    teamNumberFromName(a.name) - teamNumberFromName(b.name) ||
    String(a.name).localeCompare(String(b.name))
  );
}

function renderBrackets() {
  const rankDiv = document.getElementById('globalRankingView');
  const bracketDiv = document.getElementById('bracketsView');
  if (!rankDiv || !bracketDiv) return;

  const ranking = globalRanking();
  const topSeeds = ranking.slice(0,3).map((r,i) => `
    <div class="global-top-card rank-${i+1}">
      <span class="ranking-medal">${i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
      <strong>${r.name}</strong>
      <small>B2 ${r.b2Score} · B1 ${r.b1Score}</small>
    </div>
  `).join('');
  rankDiv.innerHTML = `<section class="global-ranking-card">
    <div class="ranking-phase-title"><span>Classement tableaux</span><small>Tri : B2 prioritaire, puis B1 en cas d'égalité</small></div>
    <div class="global-top3">${topSeeds}</div>
    <div class="table-scroll"><table class="ranking-table global-ranking-table">
      <tr><th>Rang</th><th>Équipe</th><th>B1</th><th>B2</th></tr>
      ${ranking.map((r,i) => `<tr class="rank-row ${i < 3 ? 'rank-highlight' : ''}"><td><span class="rank-badge">${i+1}</span></td><td class="team-cell"><b>${r.name}</b></td><td>${r.b1Score}</td><td class="score-cell">${r.b2Score}</td></tr>`).join('')}
    </table></div>
  </section>`;

  const bracketMatches = matches.filter(m => m.bracket).sort((a,b) =>
    (a.bracket || '').localeCompare(b.bracket || '') ||
    (a.match_order || 0) - (b.match_order || 0)
  );

  if (!bracketMatches.length) {
    bracketDiv.innerHTML = '<div class="card">Aucun tableau généré pour le moment.</div>';
    return;
  }

  const groups = {};
  bracketMatches.forEach(m => {
    const key = `${m.bracket} — ${m.round}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(m);
  });

  bracketDiv.innerHTML = Object.entries(groups).map(([title, list]) => `
    <div class="bracket-title">${title}</div>
    ${list.map(m => `<div class="card">
      <span class="seed">Match ${m.match_order} · Terrain ${m.court || '-'} · ${computedScheduledTime(m) || 'Horaire à définir'}</span><br>
      <b>${m.team_a || 'À définir'}</b> vs <b>${m.team_b || 'À définir'}</b><br>
      Gagnant : ${m.winner || '-'} · ${statusText(m)}
    </div>`).join('')}
  `).join('');
}

function bracketRowsFromRanking(ranking) {
  // Génération tableaux fiabilisée : aucun match ne part sans terrain.
  // Classement utilisé : B2 en priorité, B1 en tie-break (fait dans globalRanking()).
  const rows = [];
  const courtsCount = Math.max(1, Number(settings && settings.courts_count ? settings.courts_count : 6));
  const courtFor = function(order) { return ((Number(order || 1) - 1) % courtsCount) + 1; };
  const seedName = function(seedIndex) {
    return ranking[seedIndex - 1] && ranking[seedIndex - 1].name ? ranking[seedIndex - 1].name : 'À définir';
  };
  const safeRow = function(row) {
    const order = Number(row.match_order || rows.length + 1);
    return Object.assign({
      court: courtFor(order),
      scheduled_time: null,
      status: 'pending',
      referee_team: null,
      access_code: null
    }, row, {
      court: Number(row.court || courtFor(order)) || 1
    });
  };

  const mainPairs = [[1,16],[8,9],[5,12],[4,13],[3,14],[6,11],[7,10],[2,15]];
  mainPairs.forEach(function(p, idx) {
    rows.push(safeRow({
      phase:'Tableau principal', bracket:'Principal', round:'1/8 finale', match_order: idx + 1,
      team_a: seedName(p[0]), team_b: seedName(p[1]),
      next_match_order: 9 + Math.floor(idx / 2), next_slot: idx % 2 === 0 ? 'A' : 'B'
    }));
  });

  for (let i = 0; i < 4; i++) rows.push(safeRow({
    phase:'Tableau principal', bracket:'Principal', round:'Quart', match_order: 9 + i,
    team_a:'À définir', team_b:'À définir',
    next_match_order: 13 + Math.floor(i / 2), next_slot: i % 2 === 0 ? 'A' : 'B'
  }));

  for (let i = 0; i < 2; i++) rows.push(safeRow({
    phase:'Tableau principal', bracket:'Principal', round:'Demi', match_order: 13 + i,
    team_a:'À définir', team_b:'À définir',
    next_match_order: 15, next_slot: i === 0 ? 'A' : 'B',
    loser_next_match_order: 16, loser_next_slot: i === 0 ? 'A' : 'B'
  }));

  rows.push(safeRow({
    phase:'Tableau principal', bracket:'Principal', round:'Finale', match_order: 15,
    team_a:'À définir', team_b:'À définir'
  }));

  rows.push(safeRow({
    phase:'Tableau principal', bracket:'Principal', round:'3e place', match_order: 16,
    team_a:'À définir', team_b:'À définir'
  }));

  const consPairs = [[17,24],[20,21],[19,22],[18,23]];
  consPairs.forEach(function(p, idx) {
    rows.push(safeRow({
      phase:'Consolante', bracket:'Consolante', round:'Quart', match_order: 101 + idx,
      team_a: seedName(p[0]), team_b: seedName(p[1]),
      next_match_order: 105 + Math.floor(idx / 2), next_slot: idx % 2 === 0 ? 'A' : 'B'
    }));
  });

  for (let i = 0; i < 2; i++) rows.push(safeRow({
    phase:'Consolante', bracket:'Consolante', round:'Demi', match_order: 105 + i,
    team_a:'À définir', team_b:'À définir',
    next_match_order: 107, next_slot: i === 0 ? 'A' : 'B'
  }));

  rows.push(safeRow({
    phase:'Consolante', bracket:'Consolante', round:'Finale', match_order: 107,
    team_a:'À définir', team_b:'À définir'
  }));

  return rows;
}

async function generateBrackets() {
  if (!adminUnlocked) return;

  const b2Matches = matches.filter(m => m.phase === 'Brassage 2');
  if (b2Matches.length !== 36) {
    document.getElementById('adminMsg').innerText = `Impossible : il faut 36 matchs en Brassage 2, trouvés ${b2Matches.length}.`;
    return;
  }
  const unfinished = b2Matches.filter(m => m.status !== 'done' || m.score_a === null || m.score_b === null);
  if (unfinished.length > 0) {
    document.getElementById('adminMsg').innerText = `Impossible : ${unfinished.length} match(s) de Brassage 2 ne sont pas terminés.`;
    return;
  }

  if (!confirm('Générer les tableaux ? Les tableaux existants seront supprimés.')) return;

  const ranking = globalRanking();
  const rows = bracketRowsFromRanking(ranking).map((r, idx) => ({
    ...r,
    court: r.court || ((idx % 6) + 1),
    referee_team: null,
    access_code: null
  }));

  await client.from('matches').delete().in('phase', ['Tableau principal','Consolante']);
  const { error } = await client.from('matches').insert(rows);
  document.getElementById('adminMsg').innerText = error ? error.message : `Tableaux générés ✅ ${rows.length} matchs créés.`;
  await loadData();
}

async function winnerButton(id, side) {
  const m = matches.find(x => x.id === id);
  if (!m || !m.bracket) return;

  const winner = side === 'a' ? m.team_a : m.team_b;
  const loser = side === 'a' ? m.team_b : m.team_a;

  const payloadDone = { winner, status:'done' };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(enteredMatchCode());
    if (refTeam) payloadDone.referee_team = refTeam;
  }

  await client.from('matches').update(payloadDone).eq('id', id);

  if (m.next_match_order) {
    const next = matches.find(x => x.match_order === m.next_match_order && x.bracket === m.bracket);
    if (next) {
      const payload = {};
      if (m.next_slot === 'A') payload.team_a = winner;
      if (m.next_slot === 'B') payload.team_b = winner;
      await client.from('matches').update(payload).eq('id', next.id);
    }
  }

  if (m.loser_next_match_order) {
    const nextLoser = matches.find(x => x.match_order === m.loser_next_match_order && x.bracket === m.bracket);
    if (nextLoser) {
      const payload = {};
      if (m.loser_next_slot === 'A') payload.team_a = loser;
      if (m.loser_next_slot === 'B') payload.team_b = loser;
      await client.from('matches').update(payload).eq('id', nextLoser.id);
    }
  }

  await loadData();
}


function teamsFromMatchPool(phase, pool) {
  const set = new Set();
  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
    if (m.team_a && m.team_a !== 'À définir') set.add(m.team_a);
    if (m.team_b && m.team_b !== 'À définir') set.add(m.team_b);
  });
  return [...set];
}


function matchSortForRefs(a, b) {
  return (a.scheduled_time || '').localeCompare(b.scheduled_time || '') ||
    Number(a.court || 0) - Number(b.court || 0) ||
    (a.phase || '').localeCompare(b.phase || '') ||
    (a.pool || '').localeCompare(b.pool || '') ||
    (a.match_order || 0) - (b.match_order || 0) ||
    a.id - b.id;
}

function pickBalancedReferee(available, refCounts) {
  return [...available].sort((a,b) =>
    (refCounts[a] || 0) - (refCounts[b] || 0) || String(a).localeCompare(String(b))
  )[0] || null;
}

async function assignRefsAndCodes() {
  if (!adminUnlocked) return;
  if (!confirm('Rééquilibrer les arbitres des phases de brassage ? Les tableaux resteront en arbitrage libre. Les codes équipes existants seront conservés.')) return;

  const teamCodeMap = buildTeamRefCodeMap(true);
  const phaseCounts = {};
  ['Brassage 1', 'Brassage 2'].forEach(phase => {
    phaseCounts[phase] = {};
    teams.forEach(t => phaseCounts[phase][t.name] = 0);
  });

  // 1) Rééquilibrage des phases de brassage.
  // Brassage 1 : équilibrage par poule.
  // Brassage 2 : on tient compte des arbitrages déjà faits en Brassage 1 pour lisser le total.
  let cumulativeCounts = {};
  teams.forEach(t => cumulativeCounts[t.name] = 0);

  for (const phase of ['Brassage 1', 'Brassage 2']) {
    const phaseRows = matches
      .filter(m => m.phase === phase)
      .sort(matchSortForRefs);

    const pools = [...new Set(phaseRows.map(m => m.pool).filter(Boolean))].sort();
    for (const pool of pools) {
      const poolRows = phaseRows.filter(m => m.pool === pool);
      const poolTeams = teamsFromMatchPool(phase, pool);
      const localCounts = {};
      poolTeams.forEach(t => localCounts[t] = 0);

      for (const m of poolRows) {
        const available = poolTeams.filter(t => t !== m.team_a && t !== m.team_b);
        const referee = available.sort((a,b) =>
          (cumulativeCounts[a] || 0) - (cumulativeCounts[b] || 0) ||
          (localCounts[a] || 0) - (localCounts[b] || 0) ||
          String(a).localeCompare(String(b))
        )[0] || null;
        if (referee) {
          localCounts[referee] = (localCounts[referee] || 0) + 1;
          cumulativeCounts[referee] = (cumulativeCounts[referee] || 0) + 1;
          phaseCounts[phase][referee] = (phaseCounts[phase][referee] || 0) + 1;
        }
        await client.from('matches').update({
          referee_team: referee,
          access_code: referee ? teamCodeMap[referee] : null
        }).eq('id', m.id);
      }
    }
  }

  // 2) Tableaux : arbitrage libre. Pas d'équipe arbitre imposée, pas de code match.
  for (const m of matches.filter(isBracketMatch)) {
    await client.from('matches').update({ referee_team: null, access_code: null }).eq('id', m.id);
  }

  const msg = ['Brassage 1', 'Brassage 2'].map(phase => {
    const counts = teams.map(t => phaseCounts[phase][t.name] || 0);
    const active = counts.filter(c => c > 0);
    const base = active.length ? active : counts;
    const min = base.length ? Math.min(...base) : 0;
    const max = base.length ? Math.max(...base) : 0;
    return `${phase}: ${min} à ${max}`;
  }).join(' · ');

  document.getElementById('adminMsg').innerText = `Arbitres rééquilibrés ✅ ${msg}. Tableaux en arbitrage libre.`;
  await loadData();
}


client.channel('matches-live')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, () => loadData())
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'settings' }, () => loadData())
  .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, () => { void loadData(); })
  .subscribe();

loadData();
window.addEventListener('focus',()=>void loadData());
setInterval(function(){ if (currentSection === 'publicView') renderPublicView(); }, 10000);



function isPublicMatchLive(m) {
  if (!m) return false;
  const status = String(m.status || '').toLowerCase().trim();
  if (['done','finished','completed','closed','termine','terminé'].includes(status)) return false;

  // v17.3f : l'écran public ne doit plus déduire EN COURS depuis un score,
  // ni depuis un vieux started_at local. Seul le statut réellement lancé compte.
  if (['live','active','in_progress','started','ongoing','running','en_cours','in progress'].includes(status)) return true;

  // Exception utile : si l'arbitre a le match actuellement ouvert sur CE navigateur.
  if (activeScoreMatchId && String(activeScoreMatchId) === String(m.id)) return true;

  return false;
}

function renderPublicView() {
  const div = document.getElementById('publicViewContent');
  if (!div) return;

  const now = new Date();
  const clock = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const phase = currentPhaseName ? currentPhaseName() : (settings && settings.current_phase ? settings.current_phase : 'Tournoi');
  const phaseEta = estimatedPhaseEnd(phase);
  const phaseEtaLabel = phaseEta ? ('Fin phase estimée : ' + phaseEta) : 'Fin phase estimée : à confirmer';

  const maxCourts = settings && settings.courts_count ? Number(settings.courts_count) : 6;
  const courts = [];
  for (let i = 1; i <= maxCourts; i++) courts.push(i);

  const playable = matches
    .filter(function(m) { return m.team_a && m.team_b && String(m.team_a).indexOf('À définir') === -1 && String(m.team_b).indexOf('À définir') === -1 && m.status !== 'done'; })
    .sort(function(a, b) {
      return Number(a.court || 999) - Number(b.court || 999) ||
        matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
        (a.id || 0) - (b.id || 0);
    });

  const nextToLaunchByCourt = courts
    .map(function(c) {
      return playable.find(function(m) { return Number(m.court) === Number(c) && !isPublicMatchLive(m); });
    })
    .filter(Boolean);

  const firstCall = nextToLaunchByCourt[0];
  const freeCourts = courts.filter(function(c) {
    return !playable.some(function(m) { return Number(m.court) === Number(c) && isPublicMatchLive(m); });
  });

  const callout = firstCall
    ? '<div class="public-callout is-urgent"><span>📢 Appel terrain ' + (firstCall.court || '-') + '</span><b>' + firstCall.team_a + ' vs ' + firstCall.team_b + '</b><em>Arbitre attendu : ' + (firstCall.referee_team || 'équipe à confirmer') + ' · Merci de vous présenter</em></div>'
    : (freeCourts.length
      ? '<div class="public-callout is-calm"><span>✅ Terrains disponibles</span><b>' + freeCourts.map(function(c){ return 'T' + c; }).join(' · ') + '</b><em>En attente de la prochaine rotation</em></div>'
      : '<div class="public-callout is-calm"><span>✅ Tous les matchs sont lancés</span><b>Matchs en cours</b><em>Prochaine rotation à confirmer</em></div>');

  const cards = courts.map(function(c) {
    const courtMatches = playable.filter(function(m) { return Number(m.court) === Number(c); });
    const liveMatch = courtMatches.find(isPublicMatchLive);
    const current = liveMatch || courtMatches[0];
    const next = courtMatches.find(function(m) { return current && m.id !== current.id && !isPublicMatchLive(m); });
    const isLive = !!liveMatch;
    const isFree = !liveMatch && !current;
    const statusText = isLive ? 'EN COURS' : (current ? 'À LANCER' : 'TERRAIN LIBRE');
    const statusClass = isLive ? 'is-live' : (current ? 'is-next' : 'is-free');

    let body = '';
    if (current) {
      const hasScore = current.score_a != null || current.score_b != null;
      const scoreA = current.score_a == null ? 0 : current.score_a;
      const scoreB = current.score_b == null ? 0 : current.score_b;
      body += '<div class="public-main-match">' +
        '<div class="public-team public-team-a">' + current.team_a + '</div>' +
        '<div class="public-vs">vs</div>' +
        '<div class="public-team public-team-b">' + current.team_b + '</div>' +
      '</div>';
      body += hasScore || isLive
        ? '<div class="public-scoreline premium"><span>' + scoreA + '</span><b>-</b><span>' + scoreB + '</span></div>'
        : '<div class="public-waiting">Match à lancer</div>';
      body += '<div class="public-ref premium-ref">Arbitre : ' + (current.referee_team || 'libre') + '</div>';
    } else {
      body += '<div class="public-free-panel"><b>Terrain disponible</b><span>Aucun match en attente</span></div>';
    }

    const nextHtml = next
      ? '<div class="public-next premium-next"><span>À suivre</span><b>' + next.team_a + ' vs ' + next.team_b + '</b><em>' + (computedScheduledTime(next) || 'Horaire à confirmer') + (next.referee_team ? ' · Arbitre : ' + next.referee_team : '') + '</em></div>'
      : '<div class="public-next premium-next is-empty"><span>À suivre</span><b>—</b><em>Aucun match programmé</em></div>';

    return '<div class="public-court-card premium-tv-card ' + statusClass + '">' +
      '<div class="public-court-top premium-court-top"><div><div class="public-court-title">Terrain ' + c + '</div><div class="public-court-subtitle">' + (current && computedScheduledTime(current) ? computedScheduledTime(current) : 'Rotation suivante') + '</div></div><div class="status-pill ' + statusClass + '">' + statusText + '</div></div>' +
      body + nextHtml +
    '</div>';
  }).join('');

  div.innerHTML = '<div class="public-tv premium-tv-screen">' +
    '<div class="public-tv-header premium-tv-header">' +
      '<div class="public-brand-block"><img src="club-logo.png" alt="CSM" class="public-logo"><div><div class="public-tv-title">Tournoi CSM Volleyball 91</div><div class="public-tv-subtitle">' + phase + ' · ' + phaseEtaLabel + '</div></div></div>' +
      '<div class="public-clock premium-clock">' + clock + '</div>' +
    '</div>' +
    callout +
    '<div class="public-courts premium-public-courts">' + cards + '</div>' +
  '</div>';
}

// v17.2a.6 - Outils admin visibles et indépendants du layout
function renderAdminAlwaysVisibleTools() {
  if (!adminUnlocked) return;
  const admin = document.getElementById('admin');
  if (!admin) return;
  let box = document.getElementById('adminToolsAlwaysVisible');
  if (!box) {
    box = document.createElement('div');
    box.id = 'adminToolsAlwaysVisible';
    box.className = 'admin-tools-always-visible';
    const msg = document.getElementById('adminMsg');
    if (msg && msg.parentNode) msg.parentNode.insertBefore(box, msg.nextSibling);
    else admin.insertBefore(box, admin.firstChild);
  }
  box.innerHTML = `
    <div class="admin-tools-title">
      <div>
        <p class="eyebrow dark">Actions rapides admin</p>
        <h3>Forfait / Reset match</h3>
      </div>
      <span class="admin-lock-badge">Visible après code keke</span>
    </div>
    <div class="admin-tools-buttons">
      <button class="danger admin-big-action" onclick="adminForfeitPromptFlow()">Forfait avec score choisi</button>
      <button class="admin-big-action" onclick="adminResetPromptFlow()">Reset match sécurisé</button>
    </div>
    <p class="small">Ces deux actions sont volontairement affichées ici, en haut de l’admin, pour éviter qu’elles soient cachées dans les panneaux.</p>
  `;
}


async function adminPausePromptFlow() {
  if (!adminUnlocked) return requestAdminAccess();
  const current = getTournamentPauseMinutes();
  const raw = prompt('Durée de pause à appliquer à la fin estimée de phase ?\nValeurs conseillées : 5, 10, 15 ou 20 minutes.\nMettre 0 pour annuler la pause.', current ? String(current) : '10');
  if (raw === null) return;
  const minutes = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(minutes) || minutes < 0) {
    alert('Durée invalide. Mets 0, 5, 10, 15 ou 20.');
    return;
  }

  // Tentative de sauvegarde partagée via Supabase si la colonne existe.
  // Si la colonne n'existe pas, fallback local sans bloquer le tournoi.
  let savedShared = false;
  try {
    const result = await client.from('settings').update({ pause_minutes: minutes }).eq('id', 1);
    savedShared = !result.error;
  } catch(e) {
    savedShared = false;
  }
  setLocalTournamentPauseMinutes(minutes);
  setTournamentPauseStartMs(minutes > 0 ? Date.now() : 0);
  if (settings) settings.pause_minutes = minutes;

  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = minutes > 0
    ? ('Pause tournoi appliquée : +' + minutes + ' min' + (savedShared ? ' ✅' : ' ✅ (local)'))
    : ('Pause tournoi annulée' + (savedShared ? ' ✅' : ' ✅ (local)'));
  renderPublicView();
  renderSubtitle();
}

function adminChooseMatchPrompt(label) {
  const eligible = matches
    .filter(m => m.team_a && m.team_b && m.team_a !== 'À définir' && m.team_b !== 'À définir')
    .sort((a,b) =>
      String(a.phase || '').localeCompare(String(b.phase || '')) ||
      Number(a.court || 999) - Number(b.court || 999) ||
      Number(a.match_order || 0) - Number(b.match_order || 0) ||
      String(a.scheduled_time || '').localeCompare(String(b.scheduled_time || '')) ||
      Number(a.id || 0) - Number(b.id || 0)
    );
  if (!eligible.length) {
    alert('Aucun match disponible.');
    return null;
  }
  const list = eligible.map((m, i) => `${i + 1}. ${m.phase || '-'} · T${m.court || '-'} · ${m.team_a} vs ${m.team_b} · ${m.status || 'pending'} (${m.score_a == null ? 0 : m.score_a}-${m.score_b == null ? 0 : m.score_b})`).join('\n');
  const raw = prompt(`${label}\n\nChoisis le numéro du match :\n\n${list}`);
  if (raw === null) return null;
  const idx = Number(raw) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= eligible.length) {
    alert('Numéro invalide.');
    return null;
  }
  return eligible[idx];
}

async function adminForfeitPromptFlow() {
  if (!adminUnlocked) return requestAdminAccess();
  const m = adminChooseMatchPrompt('FORFAIT ADMIN');
  if (!m) return;
  const winnerRaw = prompt(`Vainqueur ?\n1. ${m.team_a}\n2. ${m.team_b}`);
  if (winnerRaw === null) return;
  const winnerSide = String(winnerRaw).trim() === '2' ? 'b' : 'a';
  const defaultScore = isPointsBrassage_v2037(m) ? `${Math.max(brassageTarget_v2037(m), brassageWinByTwo_v2038(m) ? 2 : 1)}-0` : '15-0';
  const scoreRaw = prompt('Score à appliquer ?\nExemple : '+defaultScore, defaultScore);
  if (scoreRaw === null) return;
  const mm = String(scoreRaw).trim().match(/^(\d+)\s*[-:]\s*(\d+)$/);
  if (!mm) {
    alert('Format score invalide. Utilise par exemple 15-0.');
    return;
  }
  const winScore = Number(mm[1]);
  const loseScore = Number(mm[2]);
  if (winScore === loseScore) {
    alert('Score invalide : il faut un vainqueur.');
    return;
  }
  if (isPointsBrassage_v2037(m)) { const error = pointsFinalError_v2037(winScore,loseScore,m); if (error || winScore <= loseScore) { alert(error || 'Le score du vainqueur doit être supérieur à celui du perdant.'); return; } }
  const scoreA = winnerSide === 'a' ? winScore : loseScore;
  const scoreB = winnerSide === 'b' ? winScore : loseScore;
  const winner = winnerSide === 'a' ? m.team_a : m.team_b;
  const completedAt = new Date().toISOString();
  if (!confirm(`Confirmer forfait ?\n${m.team_a} ${scoreA} - ${scoreB} ${m.team_b}\nVainqueur : ${winner}`)) return;
  let result = await client.from('matches').update({ score_a: scoreA, score_b: scoreB, winner, status: 'done', completed_at: completedAt }).eq('id', m.id);
  if (result.error) result = await client.from('matches').update({ score_a: scoreA, score_b: scoreB, winner, status: 'done' }).eq('id', m.id);
  if (result.error) return alert('Erreur forfait : ' + result.error.message);
  saveLocalCompletedTime(m.id, completedAt);
  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = 'Forfait appliqué ✅';
  await loadData();
}

async function adminResetPromptFlow() {
  if (!adminUnlocked) return requestAdminAccess();

  const m = await chooseResetMatch_v20481();
  if (!m || !adminUnlocked || currentSection !== 'admin') return;

  const confirmText = prompt(`Sécurité reset\n\n${m.phase || '-'} · T${m.court || '-'}\n${m.team_a} ${m.score_a == null ? 0 : m.score_a} - ${m.score_b == null ? 0 : m.score_b} ${m.team_b}\n\nTape RESET pour confirmer.`, '');
  if (confirmText !== 'RESET') {
    alert('Reset annulé.');
    return;
  }

  const payload = {
    score_a: 0,
    score_b: 0,
    winner: null,
    status: 'pending',
    started_at: null,
    completed_at: null,
    ref_session_id: null
  };

  let result = await client.from('matches').update(payload).eq('id', m.id).eq('status',m.status).select('id').maybeSingle();
  if (!result.error && !result.data) return alert('Le match a changé. Actualise et réessaie.');
  if (result.error) return alert('Erreur reset match : ' + result.error.message);

  clearMatchRuntimeLocalState(m.id);
  if (String(activeScoreMatchId) === String(m.id)) activeScoreMatchId = null;
  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = 'Match réinitialisé ✅ Score 0-0, statut à lancer.';
  await loadData();
}


let pauseCountdownIntervalStarted = true;
setInterval(function() {
  if (getTournamentPauseMinutes && getTournamentPauseMinutes() > 0) {
    if (currentSection === 'publicView') renderPublicView();
  }
}, 10000);

/* v17.3j reprise refresh + anti double arbitre + validation score */
function volleyDeviceId() {
  const key = 'volley_device_id';
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id = 'dev_' + Date.now() + '_' + Math.random().toString(16).slice(2);
      localStorage.setItem(key, id);
    }
    return id;
  } catch(e) {
    return 'dev_session';
  }
}

function activeMatchStorageKey() { return 'volley_active_score_match_id'; }
function matchLockStorageKey(id) { return 'volley_match_lock_' + id; }
function matchCodeStorageKey(id) { return 'volley_match_code_' + id; }

function setLocalMatchSession(id, code) {
  try {
    localStorage.setItem(activeMatchStorageKey(), String(id));
    localStorage.setItem(matchLockStorageKey(id), volleyDeviceId());
    if (code) localStorage.setItem(matchCodeStorageKey(id), normalizeCode(code));
  } catch(e) {}
}

function clearLocalMatchSession(id) {
  try {
    localStorage.removeItem(activeMatchStorageKey());
    if (id != null) {
      localStorage.removeItem(matchLockStorageKey(id));
      localStorage.removeItem(matchCodeStorageKey(id));
    }
  } catch(e) {}
}

function hasLocalMatchSession(id) {
  try {
    return localStorage.getItem(matchLockStorageKey(id)) === volleyDeviceId();
  } catch(e) {
    return false;
  }
}

function restoreActiveScoreMatch() {
  try {
    if (activeScoreMatchId) return;
    const id = localStorage.getItem(activeMatchStorageKey());
    if (!id) return;
    const m = matches.find(function(x) { return String(x.id) === String(id); });
    if (m && isStartedForResume(m) && hasLocalMatchSession(m.id)) {
      activeScoreMatchId = m.id;
    }
  } catch(e) {}
}

function codeForMatch(m) {
  const memoryCode = normalizeCode(matchEditCodes[m.id]);
  if (memoryCode) return memoryCode;
  try { return normalizeCode(localStorage.getItem(matchCodeStorageKey(m.id))); } catch(e) { return ''; }
}

function canEditMatch(m) {
  return hasLocalMatchSession(m.id) && validateCodeForMatch(m, codeForMatch(m));
}

function askRefCodeForMatch(m) {
  const label = isBracketMatch(m)
    ? 'Code arbitre de l’équipe qui arbitre ce match'
    : `Code arbitre de ${m.referee_team || 'l’équipe arbitre'}`;
  const code = prompt(`${label} :`);
  if (code === null) return null;
  const clean = normalizeCode(code);
  if (!validateCodeForMatch(m, clean)) {
    alert(isBracketMatch(m) ? 'Code arbitre inconnu.' : 'Code arbitre incorrect pour ce match.');
    return null;
  }
  matchEditCodes[m.id] = clean;
  try { localStorage.setItem(matchCodeStorageKey(m.id), clean); } catch(e) {}
  return clean;
}

function validateFinalScore(m) {
  const a = Number(m.score_a == null ? 0 : m.score_a);
  const b = Number(m.score_b == null ? 0 : m.score_b);
  if (a === 0 && b === 0) {
    return 'Score invalide : le match est à 0-0. Saisis au moins un point avant de terminer.';
  }
  if (a === b) {
    return 'Score invalide : un match doit avoir un vainqueur, avec au moins 1 point d’écart.';
  }
  return '';
}

async function launchMatch(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;

  if (isDoneMatch(m)) {
    alert('Ce match est déjà terminé. Utilise l’admin si tu dois le corriger.');
    return;
  }

  // v17.3l : si le match est déjà lancé, on autorise une reprise depuis n’importe quel appareil
  // à condition de confirmer le code arbitre du match.
  if (isLiveMatchStatus(m)) {
    openLiveMatch(id);
    return;
  }

  const otherLive = activeMatchOnCourt(m.court, m.id);
  if (otherLive) {
    alert('Terrain ' + (m.court || '-') + ' déjà occupé par : ' + otherLive.team_a + ' vs ' + otherLive.team_b + '. Termine ou reset ce match avant d’en lancer un autre.');
    return;
  }

  const code = askRefCodeForMatch(m);
  if (!code) return;

  const startedAt = new Date().toISOString();
  const update = { status: 'live', started_at: startedAt };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(code);
    if (refTeam) update.referee_team = refTeam;
  }

  let result = await client.from('matches').update(update).eq('id', id);
  if (result.error) {
    const fallback = { status: 'live' };
    if (update.referee_team) fallback.referee_team = update.referee_team;
    result = await client.from('matches').update(fallback).eq('id', id);
  }
  if (result.error) {
    alert('Erreur lancement match : ' + result.error.message);
    return;
  }

  saveLocalStartedTime(id, startedAt);
  setLocalMatchSession(id, code);
  activeScoreMatchId = id;
  await loadData();
}

function openLiveMatch(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  if (isDoneMatch(m)) {
    alert('Ce match est terminé. Utilise l’admin si tu dois le corriger.');
    return;
  }

  // v17.3l : reprise de main autorisée depuis un autre appareil via le code arbitre.
  if (!canEditMatch(m)) {
    const code = askRefCodeForMatch(m);
    if (!code) return;
    if (isLiveMatchStatus(m) && !hasLocalMatchSession(m.id)) {
      const ok = confirm('Reprendre la saisie de ce match sur cet appareil ?\n\nSi un autre arbitre l’a encore ouvert, évitez de saisir à deux en même temps.');
      if (!ok) return;
    }
    setLocalMatchSession(m.id, code);
  }

  activeScoreMatchId = id;
  renderScoreSection();
}

async function finishMatch(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  const invalid = validateFinalScore(m);
  if (invalid) {
    alert(invalid);
    return;
  }
  const a = Number(m.score_a == null ? 0 : m.score_a);
  const b = Number(m.score_b == null ? 0 : m.score_b);
  if (!confirm(`Confirmer le score ?\n${m.team_a}: ${a}\n${m.team_b}: ${b}`)) return;
  const winner = a > b ? m.team_a : m.team_b;
  const completedAt = new Date().toISOString();
  let result = await client.from('matches').update({ status: 'done', winner: winner, completed_at: completedAt }).eq('id', id);
  if (result.error) {
    result = await client.from('matches').update({ status: 'done', winner: winner }).eq('id', id);
  }
  if (result.error) {
    alert('Erreur fin de match : ' + result.error.message);
    return;
  }
  saveLocalCompletedTime(id, completedAt);
  delete matchEditCodes[id];
  clearLocalMatchSession(id);
  if (String(activeScoreMatchId) === String(id)) activeScoreMatchId = null;
  await loadData();
}

const renderScoreSectionBase_v173j = renderScoreSection;
renderScoreSection = function() {
  restoreActiveScoreMatch();
  renderScoreSectionBase_v173j();
};

const loadDataBase_v173j = loadData;
loadData = async function() {
  await loadDataBase_v173j();
  restoreActiveScoreMatch();
  if (currentSection === 'score') renderScoreSection();
};

/* v17.3k chrono + prochain match */
function chronoDurationMinutes(m) {
  return phaseDuration_v2056(m);
}

function matchStartedMs(m) {
  const raw = getMatchStartedAt(m);
  const ms = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(ms) ? ms : 0;
}

function formatClockSeconds(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return mm + ':' + ss;
}

function chronoStateForMatch(m) {
  const start = matchStartedMs(m);
  const duration = chronoDurationMinutes(m) * 60000;
  if (!start || !duration) return { text: '--:--', ended: false, remainingMs: duration || 0 };
  const remaining = start + duration - Date.now();
  return { text: formatClockSeconds(remaining / 1000), ended: remaining <= 0, remainingMs: remaining };
}

function chronoWarning_v2045(remainingMs) {
  if (remainingMs <= 0) return {kind:'ended',text:'Temps écoulé'};
  if (remainingMs <= 30000) return {kind:'soon',text:'Fin · '+formatClockSeconds(Math.ceil(remainingMs/1000))};
  return {kind:'normal',text:formatClockSeconds(remainingMs/1000)};
}

function chronoHtml(m) {
  if (!m || !isLiveMatchStatus(m) || isDoneMatch(m)) return '';
  const start = matchStartedMs(m);
  const duration = chronoDurationMinutes(m);
  const state = chronoStateForMatch(m);
  const warning = start ? chronoWarning_v2045(state.remainingMs) : {kind:'normal',text:state.text};
  const cls = warning.kind === 'ended' ? ' match-chrono-ended' : warning.kind === 'soon' ? ' match-chrono-soon' : '';
  return `<div class="match-chrono${cls}" data-match-id="${m.id}" data-start-ms="${start}" data-duration-min="${duration}">
    <span class="chrono-label">Chrono</span>
    <strong class="chrono-value">${warning.text}</strong>
  </div>`;
}

function updateChronoDisplays() {
  document.querySelectorAll('.match-chrono').forEach(function(el) {
    const start = Number(el.getAttribute('data-start-ms') || 0);
    const duration = Number(el.getAttribute('data-duration-min') || chronoDurationMinutes());
    const value = el.querySelector('.chrono-value');
    if (!start || !value) return;
    const remaining = start + duration * 60000 - Date.now();
    const warning = chronoWarning_v2045(remaining);
    el.classList.toggle('match-chrono-ended', warning.kind === 'ended');
    el.classList.toggle('match-chrono-soon', warning.kind === 'soon');
    if (value.textContent !== warning.text) value.textContent = warning.text;
  });
}

function maybeWarnChronoEnded(m) {
  if (!m || !isLiveMatchStatus(m) || isDoneMatch(m)) return;
  const state = chronoStateForMatch(m);
  const key = 'volley_chrono_warned_' + m.id;
  if (state.ended) {
    try {
      if (localStorage.getItem(key) === '1') return;
      localStorage.setItem(key, '1');
    } catch(e) {}
    setTimeout(function() {
      if (activeScoreMatchId && String(activeScoreMatchId) === String(m.id)) {
        if (confirm('Temps écoulé pour ce match. Terminer le match maintenant ?')) {
          finishMatch(m.id);
        }
      }
    }, 100);
  }
}

// V20.64 : même ordre que la liste Saisie match, sans dépendances absentes.
function comparePlayableMatches_v2064(a,b) {
  const pa=isBracketMatch(a)?3:phasePlayOrderValue(a), pb=isBracketMatch(b)?3:phasePlayOrderValue(b);
  return pa-pb ||
    (pa===3?roundRank_v2026(a)-roundRank_v2026(b):matchSortTimeMinutes(a)-matchSortTimeMinutes(b)) ||
    Number(a.match_order||0)-Number(b.match_order||0) ||
    Number(a.court||0)-Number(b.court||0) ||
    Number(a.id||0)-Number(b.id||0);
}
function nextPendingMatchOnCourt(court) {
  const c=Number(court);
  if(!Number.isSafeInteger(c)||c<=0)return null;
  const rows=(matches||[]).filter(m=>m&&!isArchivedMatch_v173y(m)&&Number(m.court)===c);
  if(rows.some(isLiveMatchStatus))return null;
  return rows.filter(m=>m.status==='pending'&&isPlayableMatch(m)&&m.team_a!=='À définir'&&m.team_b!=='À définir')
    .sort(comparePlayableMatches_v2064)[0]||null;
}

function proposeNextMatchAfterFinish(finishedMatch) {
  const next = nextPendingMatchOnCourt(finishedMatch && finishedMatch.court);
  if (!next) return;
  const ref = isBracketMatch(next) ? 'arbitrage libre' : (next.referee_team || 'à définir');
  const msg = 'Terrain ' + (next.court || '-') + ' libre.\n\nLancer le prochain match ?\n' +
    (next.team_a || 'À définir') + ' vs ' + (next.team_b || 'À définir') + '\n' +
    'Arbitre attendu : ' + ref;
  setTimeout(function() {
    if (confirm(msg)) launchMatch(next.id);
  }, 250);
}

const renderMatchScoreboardBase_v173k = renderMatchScoreboard;
renderMatchScoreboard = function(m) {
  if (!m || isBracketMatch(m)) return renderMatchScoreboardBase_v173k(m);
  const html = `
    <div class="scoreboard-full scoreboard-polish-k">
      <div class="score-half team-a">
        <div class="team-title">${m.team_a}${serviceBall(m, 'a')}</div>
        <button class="score-action top-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'a', 1)"` : 'disabled'}>+</button>
        <div class="mega-score">${m.score_a == null ? 0 : m.score_a}</div>
        <button class="score-action bottom-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'a', -1)"` : 'disabled'}>−</button>
      </div>

      <div class="center-controls center-controls-k">
        <div class="mini-meta">T${m.court || '-'} · ${m.phase || ''}</div>
        ${chronoHtml(m)}
        ${canEditMatch(m) ? `<button class="danger finish-btn finish-btn-k" onclick="finishMatch(${m.id})">Terminer le match</button>` : lockedMatchHtml(m)}
      </div>

      <div class="score-half team-b">
        <div class="team-title">${m.team_b}${serviceBall(m, 'b')}</div>
        <button class="score-action top-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'b', 1)"` : 'disabled'}>+</button>
        <div class="mega-score">${m.score_b == null ? 0 : m.score_b}</div>
        <button class="score-action bottom-action" ${canEditMatch(m) ? `onclick="changePoint(${m.id}, 'b', -1)"` : 'disabled'}>−</button>
      </div>
    </div>
  `;
  setTimeout(function() { maybeWarnChronoEnded(m); updateChronoDisplays(); }, 50);
  return html;
};

const finishMatchBase_v173k = finishMatch;
finishMatch = async function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  await finishMatchBase_v173k(id);
  const stillLive = matches.find(function(x) { return String(x.id) === String(id) && !isDoneMatch(x); });
  if (m && !stillLive) proposeNextMatchAfterFinish(m);
};

setInterval(updateChronoDisplays, 1000);

/* v17.3p - chrono persistant + buzzer + prochain match renforcé */
function playTournamentBuzzer() {
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    const ctx = new AudioContextCtor();
    const now = ctx.currentTime;
    [0, 0.18, 0.36].forEach(function(offset) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(720, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.14);
    });
    setTimeout(function(){ try { ctx.close(); } catch(e) {} }, 900);
  } catch(e) {}
}

function startedAtForPersistentChrono(m) {
  const raw = getMatchStartedAt(m);
  if (raw) return raw;
  const fallback = localStorage.getItem('volley_match_started_at_' + (m && m.id));
  return fallback || '';
}

// Renforce la persistance : si Supabase n'a pas encore started_at, on s'appuie sur le cache local.
const matchStartedMsBase_v173p = matchStartedMs;
matchStartedMs = function(m) {
  const raw = startedAtForPersistentChrono(m);
  const ms = raw ? new Date(raw).getTime() : 0;
  if (Number.isFinite(ms) && ms > 0) return ms;
  return matchStartedMsBase_v173p ? matchStartedMsBase_v173p(m) : 0;
};

const maybeWarnChronoEndedBase_v173p = maybeWarnChronoEnded;
maybeWarnChronoEnded = function(m) {
  if (!m || !isLiveMatchStatus(m) || isDoneMatch(m)) return;
  const state = chronoStateForMatch(m);
  const key = 'volley_chrono_warned_' + m.id;
  if (!state.ended) return;
  try {
    if (localStorage.getItem(key) === '1') return;
    localStorage.setItem(key, '1');
  } catch(e) {}
  setTimeout(function() {
    playTournamentBuzzer();
    if (activeScoreMatchId && String(activeScoreMatchId) === String(m.id)) {
      if (confirm('⏱ Temps écoulé pour ce match.\n\nTerminer le match maintenant ?')) {
        finishMatch(m.id);
      }
    } else {
      alert('⏱ Temps écoulé sur le terrain ' + (m.court || '-') + '.');
    }
  }, 120);
};

const proposeNextMatchAfterFinishBase_v173p = proposeNextMatchAfterFinish;
proposeNextMatchAfterFinish = function(finishedMatch) {
  const next = nextPendingMatchOnCourt(finishedMatch && finishedMatch.court);
  if (!next) return;
  const ref = isBracketMatch(next) ? 'arbitrage libre' : (next.referee_team || 'à définir');
  const msg = '✅ Terrain ' + (next.court || '-') + ' libre.\n\n' +
    'Lancer le prochain match ?\n\n' +
    (next.team_a || 'À définir') + ' vs ' + (next.team_b || 'À définir') + '\n' +
    'Arbitre attendu : ' + ref;
  setTimeout(function() {
    // Une autre session peut avoir lancé ce terrain pendant le délai.
    const current=nextPendingMatchOnCourt(finishedMatch&&finishedMatch.court);
    if(!current||String(current.id)!==String(next.id))return;
    if (confirm(msg)) launchMatch(next.id);
  }, 350);
};

/* v17.3q - chrono démarre dès la saisie/reprise */
function ensureMatchChronoStarted(m) {
  if (!m || !m.id) return '';
  let raw = getMatchStartedAt(m);
  if (raw) {
    try { saveLocalStartedTime(m.id, raw); } catch(e) {}
    return raw;
  }
  raw = new Date().toISOString();
  try { saveLocalStartedTime(m.id, raw); } catch(e) {}
  try { localStorage.setItem('volley_match_started_at_' + m.id, raw); } catch(e) {}
  m.started_at = raw;
  return raw;
}

const launchMatchBase_v173q = launchMatch;
launchMatch = async function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (m && isLiveMatchStatus(m)) {
    ensureMatchChronoStarted(m);
  }
  await launchMatchBase_v173q(id);
  const refreshed = matches.find(function(x) { return String(x.id) === String(id); });
  if (refreshed && isLiveMatchStatus(refreshed)) {
    ensureMatchChronoStarted(refreshed);
    activeScoreMatchId = id;
    renderScoreSection();
  }
};

const openLiveMatchBase_v173q = openLiveMatch;
openLiveMatch = function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (m) ensureMatchChronoStarted(m);
  openLiveMatchBase_v173q(id);
  const active = matches.find(function(x) { return String(x.id) === String(id); });
  if (active) {
    ensureMatchChronoStarted(active);
    setTimeout(function(){ updateChronoDisplays(); maybeWarnChronoEnded(active); }, 50);
  }
};

const renderMatchScoreboardBase_v173q = renderMatchScoreboard;
renderMatchScoreboard = function(m) {
  if (m && isLiveMatchStatus(m) && !isDoneMatch(m)) ensureMatchChronoStarted(m);
  let html = renderMatchScoreboardBase_v173q(m);
  if (!m || isBracketMatch(m) || isDoneMatch(m)) return html;
  const chrono = chronoHtml(m);
  if (chrono && html.indexOf('match-chrono') === -1) {
    html = html.replace('<div class="mini-meta">', chrono + '<div class="mini-meta">');
  }
  setTimeout(function(){ updateChronoDisplays(); maybeWarnChronoEnded(m); }, 50);
  return html;
};

/* v17.3r - chrono stable : ne se réinitialise plus à chaque point */
function stableStartedAtKeys(id) {
  return [
    'match_started_at_' + id,
    'volley_match_started_at_' + id,
    (typeof matchStartStorageKey === 'function' ? matchStartStorageKey(id) : 'volley_match_start_' + id)
  ];
}

function getStableLocalStartedAt(id) {
  try {
    const keys = stableStartedAtKeys(id);
    for (let i = 0; i < keys.length; i++) {
      const v = localStorage.getItem(keys[i]);
      if (v) return v;
    }
  } catch(e) {}
  return '';
}

function setStableLocalStartedAt(id, value) {
  if (!id || !value) return;
  try {
    stableStartedAtKeys(id).forEach(function(k) {
      localStorage.setItem(k, value);
    });
  } catch(e) {}
}

const getMatchStartedAtBase_v173r = getMatchStartedAt;
getMatchStartedAt = function(m) {
  if (!m) return '';
  const id = m.id;
  const local = id ? getStableLocalStartedAt(id) : '';
  if (local) return local;
  const raw = m.started_at || m.start_actual || m.startedAt || '';
  if (raw && id) setStableLocalStartedAt(id, raw);
  return raw || (getMatchStartedAtBase_v173r ? getMatchStartedAtBase_v173r(m) : '');
};

ensureMatchChronoStarted = function(m) {
  if (!m || !m.id) return '';
  let raw = getStableLocalStartedAt(m.id);
  if (raw) {
    m.started_at = raw;
    return raw;
  }
  raw = m.started_at || m.start_actual || m.startedAt || '';
  if (!raw) raw = new Date().toISOString();
  setStableLocalStartedAt(m.id, raw);
  m.started_at = raw;
  return raw;
};

const saveLocalStartedTimeBase_v173r = saveLocalStartedTime;
saveLocalStartedTime = function(id, value) {
  setStableLocalStartedAt(id, value);
  if (saveLocalStartedTimeBase_v173r) saveLocalStartedTimeBase_v173r(id, value);
};

/* v17.3s - chrono ultra-stable par match actif, y compris nouveau match */
window.__volleyChronoStarts = window.__volleyChronoStarts || {};

function chronoMemoryKey(id) {
  return 'm_' + String(id);
}

function readAnyStartedAtForMatch(m) {
  if (!m || !m.id) return '';
  const id = m.id;
  const mem = window.__volleyChronoStarts[chronoMemoryKey(id)];
  if (mem) return mem;

  const candidates = [
    'volley_chrono_started_at_' + id,
    'match_started_at_' + id,
    'volley_match_started_at_' + id,
    'volley_match_start_' + id
  ];
  try {
    if (typeof matchStartStorageKey === 'function') candidates.push(matchStartStorageKey(id));
  } catch(e) {}

  try {
    for (let i = 0; i < candidates.length; i++) {
      const v = localStorage.getItem(candidates[i]);
      if (v) {
        window.__volleyChronoStarts[chronoMemoryKey(id)] = v;
        return v;
      }
    }
  } catch(e) {}

  const raw = m.started_at || m.start_actual || m.startedAt || '';
  if (raw) {
    writeStartedAtEverywhere(id, raw);
    return raw;
  }
  return '';
}

function writeStartedAtEverywhere(id, value) {
  if (!id || !value) return;
  window.__volleyChronoStarts[chronoMemoryKey(id)] = value;
  const keys = [
    'volley_chrono_started_at_' + id,
    'match_started_at_' + id,
    'volley_match_started_at_' + id,
    'volley_match_start_' + id
  ];
  try {
    if (typeof matchStartStorageKey === 'function') keys.push(matchStartStorageKey(id));
  } catch(e) {}
  try { keys.forEach(function(k) { localStorage.setItem(k, value); }); } catch(e) {}
}

function ensureStableChronoForMatch(m) {
  if (!m || !m.id || isPointsBrassage_v2037(m)) return '';
  let started = readAnyStartedAtForMatch(m);
  if (!started) started = new Date().toISOString();
  writeStartedAtEverywhere(m.id, started);
  m.started_at = started;
  return started;
}

getMatchStartedAt = function(m) {
  return readAnyStartedAtForMatch(m);
};

ensureMatchChronoStarted = function(m) {
  return ensureStableChronoForMatch(m);
};

saveLocalStartedTime = function(id, value) {
  writeStartedAtEverywhere(id, value);
};

matchStartedMs = function(m) {
  const raw = readAnyStartedAtForMatch(m);
  const ms = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(ms) ? ms : 0;
};

const changePointBase_v173s = changePoint;
const pointWrites_v2037 = new Set();
changePoint = async function(id, side, delta) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (isPointsBrassage_v2037(m)) {
    const key = String(id);
    if (!isLiveMatchStatus(m) || !canEditMatch(m) || pointWrites_v2037.has(key)) return;
    if (!['a','b'].includes(side) || ![-1,1].includes(delta)) return;
    const a = Number(m.score_a || 0), b = Number(m.score_b || 0);
    if (delta > 0 && pointsReached_v2038(a,b,m)) return;
    if (delta < 0 && (side === 'a' ? a : b) <= 0) return;
    pointWrites_v2037.add(key);
    try { await changePointBase_v173s(m.id, side, delta); }
    finally { pointWrites_v2037.delete(key); }
    return;
  }
  if (m) ensureStableChronoForMatch(m);
  await changePointBase_v173s(id, side, delta);
  const refreshed = matches.find(function(x) { return String(x.id) === String(id); });
  if (refreshed) ensureStableChronoForMatch(refreshed);
  setTimeout(updateChronoDisplays, 30);
};

const addPointBase_v173s = typeof addPoint === 'function' ? addPoint : null;
if (addPointBase_v173s) {
  addPoint = async function(id, side) {
    const m = matches.find(function(x) { return String(x.id) === String(id); });
    if (isPointsBrassage_v2037(m)) return changePoint(id, side, 1);
    if (m) ensureStableChronoForMatch(m);
    await addPointBase_v173s(id, side);
    const refreshed = matches.find(function(x) { return String(x.id) === String(id); });
    if (refreshed) ensureStableChronoForMatch(refreshed);
    setTimeout(updateChronoDisplays, 30);
  };
}

/* v17.3t - reset complet : purge reprise/chrono après reset */
function clearStartedAtEverywhere(id) {
  if (!id) return;
  try {
    if (window.__volleyChronoStarts) delete window.__volleyChronoStarts[chronoMemoryKey(id)];
  } catch(e) {}
  const keys = [
    'volley_chrono_started_at_' + id,
    'match_started_at_' + id,
    'volley_match_started_at_' + id,
    'volley_match_start_' + id,
    'volley_started_time_' + id
  ];
  try {
    if (typeof matchStartStorageKey === 'function') keys.push(matchStartStorageKey(id));
  } catch(e) {}
  try { keys.forEach(function(k) { localStorage.removeItem(k); }); } catch(e) {}
}

function clearMatchRuntimeLocalState(id) {
  clearStartedAtEverywhere(id);
  try { clearLocalMatchSession(id); } catch(e) {}
  try { clearLocalCompletedTime(id); } catch(e) {}
  try { delete matchEditCodes[id]; } catch(e) {}
}

// Important : un ancien cache local ne doit plus suffire à faire apparaître un match en "Reprendre".
// La reprise est réservée aux matchs réellement live, ou à un score déjà saisi.
isStartedForResume = function(m) {
  if (!m || !m.team_a || !m.team_b || isDoneMatch(m)) return false;
  return isLiveMatchStatus(m) || hasScoreStarted(m);
};

resetScores = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Reset complet de tous les scores ?\n\nLes scores, vainqueurs, statuts live et chronos de reprise seront remis à zéro.')) return;

  const fullPayload = {
    score_a: 0,
    score_b: 0,
    winner: null,
    status: 'pending',
    started_at: null,
    completed_at: null
  };

  let result = await client.from('matches').update(fullPayload).neq('id', 0);
  if (result.error) {
    result = await client.from('matches').update({
      score_a: 0,
      score_b: 0,
      winner: null,
      status: 'pending'
    }).neq('id', 0);
  }

  if (result.error) {
    document.getElementById('adminMsg').innerText = 'Erreur reset : ' + result.error.message;
    return;
  }

  matches.forEach(function(m) { clearMatchRuntimeLocalState(m.id); });
  try { localStorage.removeItem(activeMatchStorageKey()); } catch(e) {}
  activeScoreMatchId = null;

  document.getElementById('adminMsg').innerText = 'Reset complet effectué ✅ Scores 0-0, statuts à jouer, chronos/reprises purgés.';
  await loadData();
};

/* v17.3u - reset revient au Brassage 1 + scoring points aussi pour les tableaux */
function phasePlayOrderValue(m) {
  const p = String(m && m.phase ? m.phase : '').toLowerCase();
  if (p.includes('brassage 1')) return 1;
  if (p.includes('brassage 2')) return 2;
  if (p.includes('tableau principal')) return 3;
  if (p.includes('consolante')) return 4;
  if (p.includes('tableau')) return 3;
  return 9;
}

function tournamentPlaySort(a, b) {
  return phasePlayOrderValue(a) - phasePlayOrderValue(b) ||
    matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
    Number(a.court || 0) - Number(b.court || 0) ||
    (a.match_order || 0) - (b.match_order || 0) ||
    Number(a.id || 0) - Number(b.id || 0);
}

nextPlayableMatches = function(limit = 6) {
  return matches
    .filter(isPlayableMatch)
    .sort(tournamentPlaySort)
    .slice(0, limit);
};

function renderPointScoreboard_v173u(m) {
  const locked = !canEditMatch(m);
  return `
    <div class="scoreboard-full scoreboard-polish-k">
      <div class="score-half team-a">
        <div class="team-title">${m.team_a}${serviceBall(m, 'a')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', 1)"`}>+</button>
        <div class="mega-score">${m.score_a == null ? 0 : m.score_a}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', -1)"`}>−</button>
      </div>

      <div class="center-controls center-controls-k">
        ${chronoHtml(m)}
        <div class="mini-meta">T${m.court || '-'} · ${m.phase || ''}${m.round ? ' · ' + m.round : ''}</div>
        ${locked ? lockedMatchHtml(m) : `<button class="danger finish-btn finish-btn-k" onclick="finishMatch(${m.id})">Terminer le match</button>`}
      </div>

      <div class="score-half team-b">
        <div class="team-title">${m.team_b}${serviceBall(m, 'b')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', 1)"`}>+</button>
        <div class="mega-score">${m.score_b == null ? 0 : m.score_b}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', -1)"`}>−</button>
      </div>
    </div>
  `;
}

const renderMatchScoreboardBase_v173u = renderMatchScoreboard;
renderMatchScoreboard = function(m) {
  if (m && isBracketMatch(m) && !isDoneMatch(m)) {
    if (isLiveMatchStatus(m)) ensureMatchChronoStarted(m);
    const html = renderPointScoreboard_v173u(m);
    setTimeout(function(){ updateChronoDisplays(); maybeWarnChronoEnded(m); }, 50);
    return html;
  }
  return renderMatchScoreboardBase_v173u(m);
};

async function propagateBracketResult_v173u(m, winner, loser) {
  if (!m || !isBracketMatch(m)) return;

  if (m.next_match_order) {
    const next = matches.find(x => String(x.bracket) === String(m.bracket) && Number(x.match_order) === Number(m.next_match_order));
    if (next) {
      const payload = {};
      if (m.next_slot === 'A') payload.team_a = winner;
      if (m.next_slot === 'B') payload.team_b = winner;
      if (Object.keys(payload).length) await client.from('matches').update(payload).eq('id', next.id);
    }
  }

  if (m.loser_next_match_order) {
    const nextLoser = matches.find(x => String(x.bracket) === String(m.bracket) && Number(x.match_order) === Number(m.loser_next_match_order));
    if (nextLoser) {
      const payload = {};
      if (m.loser_next_slot === 'A') payload.team_a = loser;
      if (m.loser_next_slot === 'B') payload.team_b = loser;
      if (Object.keys(payload).length) await client.from('matches').update(payload).eq('id', nextLoser.id);
    }
  }
}

finishMatch = async function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;

  const invalid = validateFinalScore(m);
  if (invalid) {
    alert(invalid);
    return;
  }

  const a = Number(m.score_a == null ? 0 : m.score_a);
  const b = Number(m.score_b == null ? 0 : m.score_b);
  if (!confirm(`Confirmer le score ?\n${m.team_a}: ${a}\n${m.team_b}: ${b}`)) return;

  const winner = a > b ? m.team_a : m.team_b;
  const loser = a > b ? m.team_b : m.team_a;
  const completedAt = new Date().toISOString();
  const payloadDone = { status: 'done', winner: winner, completed_at: completedAt };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(codeForMatch(m));
    if (refTeam) payloadDone.referee_team = refTeam;
  }

  let result = await client.from('matches').update(payloadDone).eq('id', id);
  if (result.error) {
    const fallback = { status: 'done', winner: winner };
    if (payloadDone.referee_team) fallback.referee_team = payloadDone.referee_team;
    result = await client.from('matches').update(fallback).eq('id', id);
  }
  if (result.error) {
    alert('Erreur fin de match : ' + result.error.message);
    return;
  }

  await propagateBracketResult_v173u(m, winner, loser);
  saveLocalCompletedTime(id, completedAt);
  delete matchEditCodes[id];
  clearLocalMatchSession(id);
  clearStartedAtEverywhere(id);
  if (String(activeScoreMatchId) === String(id)) activeScoreMatchId = null;

  await loadData();
  proposeNextMatchAfterFinish(m);
};

/* v17.3v - reset tournoi propre : suppression des anciens tableaux + planning par ordre de phase */
const renderPlanningBase_v173v = typeof renderPlanning === 'function' ? renderPlanning : null;
// v20.42 — Filtres de lecture du planning, sans modifier les données.
function planningStatus_v2042(m) {
  return isDoneMatch(m) ? 'done' : isLiveMatchStatus(m) ? 'live' : 'pending';
}
function planningRows_v2042() {
  // Même génération B2 que les classements et les historiques.
  const b2 = window.uniquePhaseMatches ? window.uniquePhaseMatches('Brassage 2') : (matches || []).filter(m => m.phase === 'Brassage 2');
  return [...(matches || []).filter(m => m && m.phase !== 'Brassage 2'), ...b2].filter(m => !isArchivedMatch_v173y(m));
}
function filterPlanningRows_v2042(rows, phase, court, status, scope, favorite) {
  return rows.filter(m => {
    if (phase && m.phase !== phase) return false;
    if (court && String(m.court) !== court) return false;
    if (status && planningStatus_v2042(m) !== status) return false;
    if (scope && favorite) {
      const playing = m.team_a === favorite || m.team_b === favorite;
      const refereeing = m.referee_team === favorite;
      if (scope === 'playing') return playing;
      if (scope === 'refereeing') return refereeing;
      return playing || refereeing;
    }
    return true;
  });
}
function resetPlanningFilters_v2042() {
  for (const id of ['phaseFilter','courtFilter','planningStatusFilter','planningFavoriteFilter']) {
    const el = document.getElementById(id); if (el) el.value = '';
  }
  renderPlanning();
}
renderPlanning = function() {
  const div = document.getElementById('planningView');
  if (!div) return;
  const value = id => document.getElementById(id)?.value || '';
  const favorite = document.getElementById('favoriteTeamOpen')?.dataset.historyTeam || '';
  const scope = document.getElementById('planningFavoriteFilter');
  const hint = document.getElementById('planningFavoriteHint');
  if (scope) {
    scope.disabled = !favorite;
    if (!favorite) scope.value = '';
  }
  if (hint) hint.hidden = !!favorite;
  const rows = planningRows_v2042();
  const list = filterPlanningRows_v2042(rows, value('phaseFilter'), value('courtFilter'), value('planningStatusFilter'), scope?.value || '', favorite).sort(tournamentPlaySort);
  const count = document.getElementById('planningFilterCount');
  const summary = `${list.length} match${list.length === 1 ? '' : 's'} affiché${list.length === 1 ? '' : 's'} sur ${rows.length}`;
  if (count && count.textContent !== summary) count.textContent = summary;
  if (!list.length) {
    div.innerHTML = '<p class="planning-empty">' + (rows.length ? 'Aucun match ne correspond à ces filtres.' : 'Aucun match programmé pour le moment.') + '</p>';
    return;
  }
  div.innerHTML = `<div class="table-scroll"><table>
    <tr><th>Heure</th><th>Terrain</th><th>Phase</th><th>Poule</th><th>Match</th><th>Arbitre</th><th>Score</th><th>Statut</th></tr>
    ${list.map(m => {
      const state = planningStatus_v2042(m);
      return `<tr>
      <td>${escapeHtml(computedScheduledTime(m) || '')}</td>
      <td>T${escapeHtml(m.court || '-')}</td>
      <td>${escapeHtml(m.phase || '-')}</td>
      <td>${escapeHtml(m.pool || '-')}</td>
      <td>#${escapeHtml(m.id)} ${teamHistoryLink_v2029(m.team_a)} vs ${teamHistoryLink_v2029(m.team_b)}</td>
      <td>${m.referee_team ? teamHistoryLink_v2029(m.referee_team, true) : '-'}</td>
      <td>${scoreText(m)}</td>
      <td><span class="planning-status is-${state}">${state === 'done' ? 'Terminé' : state === 'live' ? 'En cours' : 'À venir'}</span></td>
    </tr>`; }).join('')}
  </table></div>`;
};

resetScores = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Reset complet du tournoi ?\n\nLes scores/chronos seront remis à zéro et les anciens tableaux seront supprimés pour repartir sur Brassage 1.')) return;

  // 1) Supprimer les tableaux déjà générés, sinon ils restent en base et réapparaissent dans Planning.
  let deleteResult = await client.from('matches').delete().in('phase', ['Tableau principal','Consolante']);
  if (deleteResult.error) {
    document.getElementById('adminMsg').innerText = 'Erreur suppression anciens tableaux : ' + deleteResult.error.message;
    return;
  }

  // 2) Remettre les matchs de brassage à zéro.
  const fullPayload = {
    score_a: 0,
    score_b: 0,
    winner: null,
    status: 'pending',
    started_at: null,
    completed_at: null
  };

  let result = await client.from('matches').update(fullPayload).in('phase', ['Brassage 1','Brassage 2']);
  if (result.error) {
    result = await client.from('matches').update({
      score_a: 0,
      score_b: 0,
      winner: null,
      status: 'pending'
    }).in('phase', ['Brassage 1','Brassage 2']);
  }

  if (result.error) {
    document.getElementById('adminMsg').innerText = 'Erreur reset : ' + result.error.message;
    return;
  }

  matches.forEach(function(m) { clearMatchRuntimeLocalState(m.id); });
  try { localStorage.removeItem(activeMatchStorageKey()); } catch(e) {}
  activeScoreMatchId = null;

  document.getElementById('adminMsg').innerText = 'Reset complet effectué ✅ Anciens tableaux supprimés, Brassage 1/2 remis à 0-0.';
  await loadData();
};

/* v17.3x - reset tournoi dur renforcé : purge vérifiée + cache bust */
async function deleteAllMatchesHard_v173x(adminMsg) {
  // 1) Tentative la plus fiable : supprimer par identifiants déjà chargés à l'écran.
  const ids = [...new Set((matches || []).map(m => m.id).filter(id => id !== null && id !== undefined))];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    if (!chunk.length) continue;
    const byId = await client.from('matches').delete().in('id', chunk);
    if (byId.error) throw new Error('suppression par id : ' + byId.error.message);
  }

  // 2) Sécurité : supprimer aussi par phases connues, au cas où des lignes n'étaient pas chargées localement.
  const phases = ['Brassage 1', 'Brassage 2', 'Tableau principal', 'Consolante'];
  const byPhase = await client.from('matches').delete().in('phase', phases);
  if (byPhase.error) throw new Error('suppression par phase : ' + byPhase.error.message);

  // 3) Sécurité ultime : supprimer toute ligne restante avec un id non nul.
  // Certains navigateurs avaient encore l'ancien script en cache, d'où ce reset renforcé et vérifié.
  const byAnyId = await client.from('matches').delete().not('id', 'is', null);
  if (byAnyId.error) throw new Error('suppression globale : ' + byAnyId.error.message);

  // 4) Vérification réelle en base : si des lignes restent, on ne ment pas à l'utilisateur.
  const check = await client.from('matches').select('id, phase, team_a, team_b').limit(5);
  if (check.error) throw new Error('vérification après suppression : ' + check.error.message);
  if (check.data && check.data.length) {
    const sample = check.data.map(m => `#${m.id} ${m.phase || '-'} ${m.team_a || '?'} vs ${m.team_b || '?'}`).join(' / ');
    throw new Error('des matchs restent en base après suppression : ' + sample);
  }
}

function clearAllVolleyLocalStorage_v173x() {
  try {
    Object.keys(localStorage).forEach(function(k) {
      if (k.indexOf('volley_') === 0 || k.indexOf('match_started_at_') === 0) localStorage.removeItem(k);
    });
  } catch(e) {}
}

resetScores = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Reset complet DUR du tournoi ?\n\nCela supprime TOUS les matchs en base, purge les chronos/reprises, puis recrée uniquement le Brassage 1.')) return;

  const adminMsg = document.getElementById('adminMsg');
  if (adminMsg) adminMsg.innerText = 'Reset dur en cours : suppression des anciens matchs...';

  try {
    (matches || []).forEach(function(m) { clearMatchRuntimeLocalState(m.id); });
    clearAllVolleyLocalStorage_v173x();
  } catch(e) {}
  activeScoreMatchId = null;

  try {
    await deleteAllMatchesHard_v173x(adminMsg);
  } catch (e) {
    if (adminMsg) adminMsg.innerText = 'Reset bloqué ❌ ' + e.message;
    alert('Reset bloqué : ' + e.message + '\n\nLes anciens matchs n’ont pas été supprimés, donc je ne recrée pas Brassage 1 par-dessus pour éviter les doublons.');
    return;
  }

  if (adminMsg) adminMsg.innerText = 'Anciens matchs supprimés ✅ Recréation Brassage 1...';

  const rows = generateBrassage1Rows();
  const ins = await client.from('matches').insert(rows);
  if (ins.error) {
    if (adminMsg) adminMsg.innerText = 'Erreur régénération Brassage 1 : ' + ins.error.message;
    return;
  }

  await loadData();
  try {
    const phaseFilter = document.getElementById('phaseFilter');
    if (phaseFilter) phaseFilter.value = 'Brassage 1';
    renderPlanning();
  } catch(e) {}
  if (adminMsg) adminMsg.innerText = 'Reset dur effectué ✅ Seul Brassage 1 existe maintenant.';
};

/* v17.3y - reset compatible RLS : archivage logique si le DELETE Supabase est bloqué */
function isArchivedMatch_v173y(m) {
  return !m || m.phase === 'Archive' || m.phase === '__ARCHIVE__' || m.status === 'archived' || m.status === 'reset_archived';
}

function activeMatchesOnly_v173y(list) {
  return (list || []).filter(function(m) { return !isArchivedMatch_v173y(m); });
}

// On surcharge le chargement pour ne jamais afficher les anciennes lignes archivées.
let loadInFlight_v2051=null, loadAgain_v2051=false, loadErrorShown_v2051='';
loadData = function() {
  if(loadInFlight_v2051){loadAgain_v2051=true;return loadInFlight_v2051;}
  loadInFlight_v2051=(async()=>{
    let ok=false;
    do {
      loadAgain_v2051=false;
      try {
        if(navigator.onLine===false){window.csmPointSyncRead_v2051?.(false);return false;}
        const {data:s,error:se}=await client.from('settings').select('*').eq('id',1).single();
        const {data:t,error:te}=await client.from('teams').select('*').order('id');
        const {data:m,error:me}=await client.from('matches').select('*').order('scheduled_time').order('court');
        ok=!se&&!te&&!me;
        if(ok){settings=s;teams=t||[];const rows=activeMatchesOnly_v173y(m||[]);matches=window.csmPointMerge_v2051?window.csmPointMerge_v2051(rows):rows;if(!teams.length&&!matches.length){activeScoreMatchId=null;matchEditCodes={};const dialog=document.getElementById('teamHistoryDialog');if(dialog?.open)dialog.close();}}
        if(settings)renderAll();
        if(typeof ensureVisibleSection==='function')ensureVisibleSection();
        window.csmPointSyncRead_v2051?.(ok);
        if(ok)loadErrorShown_v2051='';else if(currentSection!=='score'){const msg=(se||te||me)?.message||'Connexion indisponible';if(msg!==loadErrorShown_v2051){loadErrorShown_v2051=msg;alert('Actualisation incomplète : '+msg+'. Dernières données disponibles conservées.');}}
      }catch(e){ok=false;window.csmPointSyncRead_v2051?.(false);console.warn('Actualisation interrompue',e);}
    }while(loadAgain_v2051&&navigator.onLine!==false);
    return ok;
  })().finally(()=>{loadInFlight_v2051=null;});
  return loadInFlight_v2051;
};

async function archiveAllMatchesForReset_v173y() {
  // Le DELETE peut être silencieusement bloqué par les règles Supabase/RLS.
  // L'UPDATE est autorisé dans ton appli : on archive donc les anciennes lignes et l'UI les ignore.
  const upd = await client.from('matches').update({
    phase: 'Archive',
    status: 'done',
    score_a: null,
    score_b: null,
    winner: null,
    started_at: null,
    completed_at: null
  }).neq('id', 0);
  if (upd.error) throw new Error('archivage des anciens matchs : ' + upd.error.message);

  const check = await client.from('matches').select('id, phase, team_a, team_b').neq('phase', 'Archive').limit(5);
  if (check.error) throw new Error('vérification archivage : ' + check.error.message);
  if (check.data && check.data.length) {
    const sample = check.data.map(m => `#${m.id} ${m.phase || '-'} ${m.team_a || '?'} vs ${m.team_b || '?'}`).join(' / ');
    throw new Error('des matchs actifs restent visibles après archivage : ' + sample);
  }
}

resetScores = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Reset complet du tournoi ?\n\nLes anciens matchs seront archivés, les chronos/reprises purgés, puis Brassage 1 sera recréé seul.')) return;

  const adminMsg = document.getElementById('adminMsg');
  if (adminMsg) adminMsg.innerText = 'Reset complet en cours : archivage des anciens matchs...';

  try {
    (matches || []).forEach(function(m) { if (typeof clearMatchRuntimeLocalState === 'function') clearMatchRuntimeLocalState(m.id); });
    if (typeof clearAllVolleyLocalStorage_v173x === 'function') clearAllVolleyLocalStorage_v173x();
  } catch(e) {}
  activeScoreMatchId = null;

  try {
    await archiveAllMatchesForReset_v173y();
  } catch (e) {
    if (adminMsg) adminMsg.innerText = 'Reset bloqué ❌ ' + e.message;
    alert('Reset bloqué : ' + e.message + '\n\nJe ne recrée pas Brassage 1 par-dessus pour éviter les doublons.');
    return;
  }

  if (adminMsg) adminMsg.innerText = 'Anciens matchs archivés ✅ Recréation Brassage 1...';
  const rows = generateBrassage1Rows();
  const ins = await client.from('matches').insert(rows);
  if (ins.error) {
    if (adminMsg) adminMsg.innerText = 'Erreur régénération Brassage 1 : ' + ins.error.message;
    alert('Erreur régénération Brassage 1 : ' + ins.error.message);
    return;
  }

  await loadData();
  try {
    const phaseFilter = document.getElementById('phaseFilter');
    if (phaseFilter) phaseFilter.value = 'Brassage 1';
    renderPlanning();
  } catch(e) {}
  if (adminMsg) adminMsg.innerText = 'Reset complet effectué ✅ Seul Brassage 1 est affiché.';
};

// Même logique pour le bouton de régénération Brassage 1 : on archive l'ancien B1 au lieu de dépendre d'un DELETE.
regenerateBrassage1 = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Régénérer Brassage 1 ? Les matchs Brassage 1 existants seront archivés.')) return;
  const upd = await client.from('matches').update({ phase: 'Archive', status: 'done', score_a: null, score_b: null, winner: null }).eq('phase', 'Brassage 1');
  if (upd.error) {
    document.getElementById('adminMsg').innerText = 'Erreur archivage Brassage 1 : ' + upd.error.message;
    return;
  }
  const rows = generateBrassage1Rows();
  const { error } = await client.from('matches').insert(rows);
  document.getElementById('adminMsg').innerText = error ? error.message : 'Brassage 1 régénéré ✅';
  await loadData();
};

/* v17.3z - correction reset archive sans colonne completed_at */
async function archiveAllMatchesForReset_v173z() {
  // Supabase indique que completed_at n'existe pas dans la table matches.
  // On n'utilise donc que des colonnes déjà présentes dans l'app : phase/status/score/winner.
  const upd = await client.from('matches').update({
    phase: 'Archive',
    status: 'done',
    score_a: 0,
    score_b: 0,
    winner: null
  }).neq('id', 0);
  if (upd.error) throw new Error('archivage des anciens matchs : ' + upd.error.message);

  const check = await client.from('matches').select('id, phase, team_a, team_b').neq('phase', 'Archive').limit(5);
  if (check.error) throw new Error('vérification archivage : ' + check.error.message);
  if (check.data && check.data.length) {
    const sample = check.data.map(m => `#${m.id} ${m.phase || '-'} ${m.team_a || '?'} vs ${m.team_b || '?'}`).join(' / ');
    throw new Error('des matchs actifs restent visibles après archivage : ' + sample);
  }
}

resetScores = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Reset complet du tournoi ?\n\nLes anciens matchs seront archivés, les chronos/reprises purgés, puis Brassage 1 sera recréé seul.')) return;

  const adminMsg = document.getElementById('adminMsg');
  if (adminMsg) adminMsg.innerText = 'Reset complet en cours : archivage des anciens matchs...';

  try {
    (matches || []).forEach(function(m) { if (typeof clearMatchRuntimeLocalState === 'function') clearMatchRuntimeLocalState(m.id); });
    if (typeof clearAllVolleyLocalStorage_v173x === 'function') clearAllVolleyLocalStorage_v173x();
  } catch(e) {}
  activeScoreMatchId = null;

  try {
    await archiveAllMatchesForReset_v173z();
  } catch (e) {
    if (adminMsg) adminMsg.innerText = 'Reset bloqué ❌ ' + e.message;
    alert('Reset bloqué : ' + e.message + '\n\nJe ne recrée pas Brassage 1 par-dessus pour éviter les doublons.');
    return;
  }

  if (adminMsg) adminMsg.innerText = 'Anciens matchs archivés ✅ Recréation Brassage 1...';
  const rows = generateBrassage1Rows();
  const ins = await client.from('matches').insert(rows);
  if (ins.error) {
    if (adminMsg) adminMsg.innerText = 'Erreur régénération Brassage 1 : ' + ins.error.message;
    alert('Erreur régénération Brassage 1 : ' + ins.error.message);
    return;
  }

  await loadData();
  try {
    const phaseFilter = document.getElementById('phaseFilter');
    if (phaseFilter) phaseFilter.value = 'Brassage 1';
    renderPlanning();
  } catch(e) {}
  if (adminMsg) adminMsg.innerText = 'Reset complet effectué ✅ Seul Brassage 1 est affiché.';
};

regenerateBrassage1 = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Régénérer Brassage 1 ? Les matchs Brassage 1 existants seront archivés.')) return;
  const upd = await client.from('matches').update({ phase: 'Archive', status: 'done', score_a: 0, score_b: 0, winner: null }).eq('phase', 'Brassage 1');
  if (upd.error) {
    document.getElementById('adminMsg').innerText = 'Erreur archivage Brassage 1 : ' + upd.error.message;
    return;
  }
  const rows = generateBrassage1Rows();
  const { error } = await client.from('matches').insert(rows);
  document.getElementById('adminMsg').innerText = error ? error.message : 'Brassage 1 régénéré ✅';
  await loadData();
};

/* v18.1 - génération B2 après test B1 + timeline robuste */
function phaseDone_v181(phase) {
  const list = (matches || []).filter(m => m.phase === phase && m.team_a && m.team_b);
  return list.length > 0 && list.every(m => m.status === 'done' && m.score_a !== null && m.score_b !== null);
}

function activePhaseRows_v181(phase) {
  return (matches || []).filter(m => m.phase === phase && m.team_a && m.team_b);
}

currentPhaseName = function() {
  const live = (matches || []).find(m => m.status === 'live' && m.team_a && m.team_b);
  if (live) return live.phase || 'Phase en cours';

  const pending = (matches || [])
    .filter(m => m.status !== 'done' && m.team_a && m.team_b)
    .sort(tournamentPlaySort || function(a,b) { return matchSortTimeMinutes(a)-matchSortTimeMinutes(b); });
  if (pending.length) return pending[0].phase || 'Phase en cours';

  // Cas important après le bouton de test : B1 est terminé mais B2 n'existe pas encore.
  // On affiche alors l'étape suivante au lieu de "Tournoi terminé".
  if (phaseDone_v181('Brassage 1') && activePhaseRows_v181('Brassage 2').length === 0) return 'Brassage 2';
  if (phaseDone_v181('Brassage 2') && activePhaseRows_v181('Tableau principal').length === 0 && activePhaseRows_v181('Consolante').length === 0) return 'Tableaux';

  return 'Tournoi terminé';
};

renderTimeline = function(phase) {
  const phases = ['Brassage 1', 'Brassage 2', 'Tableaux'];
  let activeIndex = phases.indexOf(phase);
  if (phase === 'Tableau principal' || phase === 'Consolante') activeIndex = 2;
  if (activeIndex < 0 && phase !== 'Tournoi terminé' && phase!=='Tournoi non généré') activeIndex = 2;
  if (phase === 'Tournoi terminé') activeIndex = phases.length;
  return phases.map(function(p, index) {
    const active = index === activeIndex;
    const done = index < activeIndex;
    const cls = 'timeline-step timeline-premium-step ' + (active ? 'active' : '') + (done ? ' done' : '');
    return '<span class="' + cls + '"><span class="timeline-index">' + (index + 1) + '</span><span class="timeline-label">' + p + '</span></span>';
  }).join('<span class="timeline-connector"></span>');
};

async function archivePhase_v181(phase) {
  const upd = await client.from('matches').update({
    phase: 'Archive',
    status: 'done',
    score_a: 0,
    score_b: 0,
    winner: null
  }).eq('phase', phase);
  if (upd.error) throw new Error('archivage ' + phase + ' : ' + upd.error.message);
}

async function generateBrassage2Silent_v181() {
  const b1Matches = (matches || []).filter(m => m.phase === 'Brassage 1' && m.team_a && m.team_b);
  if (b1Matches.length !== 36) throw new Error('il faut 36 matchs en Brassage 1, trouvés ' + b1Matches.length);
  const unfinished = b1Matches.filter(m => m.status !== 'done' || m.score_a === null || m.score_b === null);
  if (unfinished.length) throw new Error(unfinished.length + ' match(s) de Brassage 1 ne sont pas terminés');

  const rankings = {};
  ['A','B','C','D','E','F'].forEach(function(pool) {
    rankings[pool] = getPhasePoolRanking('Brassage 1', pool);
    if (rankings[pool].length !== 4) throw new Error('Poule ' + pool + ' invalide : ' + rankings[pool].length + ' équipes classées');
  });

  const b2Pools = [
    { name:'G', court:1, source:[['A',1],['B',2],['C',3],['D',4]] },
    { name:'H', court:2, source:[['B',1],['C',2],['D',3],['E',4]] },
    { name:'I', court:3, source:[['C',1],['D',2],['E',3],['F',4]] },
    { name:'J', court:4, source:[['D',1],['E',2],['F',3],['A',4]] },
    { name:'K', court:5, source:[['E',1],['F',2],['A',3],['B',4]] },
    { name:'L', court:6, source:[['F',1],['A',2],['B',3],['C',4]] }
  ];

  const startB2 = getBrassage2StartTime();
  let rows = [];
  b2Pools.forEach(function(p) {
    const poolTeams = p.source.map(function(src) { return rankings[src[0]][src[1]-1].name; });
    rows.push.apply(rows, generateRoundRobinRows('Brassage 2', p.name, p.court, poolTeams, startB2));
  });
  rows = withAccessCodes(assignBalancedRefsInPools(rows, previousRefCounts('Brassage 1')), 37);

  // DELETE peut être bloqué par RLS : on archive l'ancien B2 et l'UI ignore Archive.
  await archivePhase_v181('Brassage 2');
  const ins = await client.from('matches').insert(rows);
  if (ins.error) throw new Error('création Brassage 2 : ' + ins.error.message);
  return rows.length;
}

generateBrassage2 = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Générer le Brassage 2 ? Les matchs Brassage 2 existants seront archivés.')) return;
  const adminMsg = document.getElementById('adminMsg');
  try {
    const count = await generateBrassage2Silent_v181();
    if (adminMsg) adminMsg.innerText = 'Brassage 2 généré ✅ ' + count + ' matchs créés.';
    await loadData();
  } catch(e) {
    if (adminMsg) adminMsg.innerText = 'Impossible de générer Brassage 2 : ' + e.message;
    alert('Impossible de générer Brassage 2 : ' + e.message);
  }
};

const fillRandomMissingResults_base_v181 = fillRandomMissingResults;
fillRandomMissingResults = async function(phase) {
  await fillRandomMissingResults_base_v181(phase);

  // Après le bouton de test "Remplir B1", on enchaîne directement sur la génération B2
  // pour éviter un dashboard vide / tournoi terminé.
  if (phase === 'Brassage 1') {
    await loadData();
    const hasB2 = activePhaseRows_v181('Brassage 2').length > 0;
    if (!hasB2 && phaseDone_v181('Brassage 1')) {
      const adminMsg = document.getElementById('adminMsg');
      try {
        const count = await generateBrassage2Silent_v181();
        if (adminMsg) adminMsg.innerText += ' Brassage 2 généré automatiquement ✅ (' + count + ' matchs).';
        await loadData();
      } catch(e) {
        if (adminMsg) adminMsg.innerText += ' Génération B2 bloquée : ' + e.message;
      }
    }
  }
};

/* v19.1 FINAL - Reset propre sans archives, patch placé tout en bas pour écraser les anciennes surcharges */
window.CSM_BUILD = 'v19.1-reset-hard-clean-2026-05-27';

async function hardDeleteEveryMatch_v191() {
  // On ne se base pas sur la variable locale `matches`, car elle peut filtrer les archives côté navigateur.
  const sel = await client.from('matches').select('id');
  if (sel.error) throw new Error('lecture des matchs avant suppression : ' + sel.error.message);
  const ids = (sel.data || []).map(function(r){ return r.id; }).filter(function(id){ return id !== null && id !== undefined; });

  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const del = await client.from('matches').delete().in('id', chunk);
    if (del.error) throw new Error('suppression matches : ' + del.error.message);
  }

  // Vérification réelle : si la base contient encore des lignes, on affiche les phases restantes.
  const check = await client.from('matches').select('phase', { count: 'exact', head: false });
  if (check.error) throw new Error('vérification après suppression : ' + check.error.message);
  if ((check.data || []).length > 0) {
    const phases = Array.from(new Set((check.data || []).map(function(m){ return m.phase || '-'; })));
    throw new Error('suppression bloquée : il reste encore ' + (check.data || []).length + ' match(s) en base pour ' + phases.join(', '));
  }
}

resetScores = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Reset complet du tournoi ?\n\nTous les matchs seront supprimés de la base, puis le Brassage 1 sera recréé.')) return;

  const adminMsg = document.getElementById('adminMsg');
  if (adminMsg) adminMsg.innerText = 'Reset complet en cours... suppression totale des matchs en base.';

  try {
    try {
      (matches || []).forEach(function(m) { if (typeof clearMatchRuntimeLocalState === 'function') clearMatchRuntimeLocalState(m.id); });
      if (typeof clearAllVolleyLocalStorage_v173x === 'function') clearAllVolleyLocalStorage_v173x();
      localStorage.removeItem(activeMatchStorageKey());
    } catch(e) {}
    activeScoreMatchId = null;

    await hardDeleteEveryMatch_v191();

    if (adminMsg) adminMsg.innerText = 'Base vide ✅ vérification des équipes...';
    await ensureConfiguredTeamsInDb();
    if (adminMsg) adminMsg.innerText = 'Base vide ✅ création du Brassage 1...';
    const rows = generateBrassage1Rows();
    const ins = await client.from('matches').insert(rows);
    if (ins.error) throw new Error('création Brassage 1 : ' + ins.error.message);

    await loadData();
    try {
      const phaseFilter = document.getElementById('phaseFilter');
      if (phaseFilter) phaseFilter.value = 'Brassage 1';
      renderPlanning();
    } catch(e) {}
    if (adminMsg) adminMsg.innerText = 'Reset complet OK ✅ 36 matchs Brassage 1 créés. Build ' + window.CSM_BUILD;
  } catch(e) {
    if (adminMsg) adminMsg.innerText = 'Reset bloqué ❌ ' + e.message;
    alert('Reset bloqué : ' + e.message);
  }
};

async function cleanPhase_v191(phases) {
  const list = Array.isArray(phases) ? phases : [phases];
  const sel = await client.from('matches').select('id').in('phase', list);
  if (sel.error) throw new Error('lecture phase à nettoyer : ' + sel.error.message);
  const ids = (sel.data || []).map(function(r){ return r.id; });
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    if (!chunk.length) continue;
    const del = await client.from('matches').delete().in('id', chunk);
    if (del.error) throw new Error('suppression phase ' + list.join('/') + ' : ' + del.error.message);
  }
}

// Sécurise les doubles générations de Brassage 2 : on nettoie toujours l'ancien B2 avant insertion.
if (typeof generateBrassage2Silent_v181 === 'function') {
  const generateBrassage2Silent_before_v191 = generateBrassage2Silent_v181;
  generateBrassage2Silent_v181 = async function() {
    await cleanPhase_v191('Brassage 2');
    const result = await generateBrassage2Silent_before_v191();
    return result;
  };
}

// Bouton visible admin : idem, pas de double B2.
generateBrassage2 = async function() {
  if (!adminUnlocked) return;
  if (!confirm('Générer le Brassage 2 ?\n\nLes éventuels anciens matchs Brassage 2 seront supprimés puis recréés.')) return;
  const adminMsg = document.getElementById('adminMsg');
  try {
    if (adminMsg) adminMsg.innerText = 'Nettoyage ancien Brassage 2...';
    await cleanPhase_v191('Brassage 2');
    if (typeof generateBrassage2Silent_v190 === 'function') {
      const count = await generateBrassage2Silent_v190();
      if (adminMsg) adminMsg.innerText = 'Brassage 2 généré ✅ ' + count + ' matchs créés.';
    } else if (typeof generateBrassage2Silent_v181 === 'function') {
      const count = await generateBrassage2Silent_v181();
      if (adminMsg) adminMsg.innerText = 'Brassage 2 généré ✅ ' + count + ' matchs créés.';
    } else {
      throw new Error('fonction de génération B2 introuvable');
    }
    await loadData();
  } catch(e) {
    if (adminMsg) adminMsg.innerText = 'Impossible de générer Brassage 2 : ' + e.message;
    alert('Impossible de générer Brassage 2 : ' + e.message);
  }
};

// Marque visuelle discrète pour vérifier que le bon build tourne.
setTimeout(function(){
  try {
    const adminMsg = document.getElementById('adminMsg');
    if (adminMsg && !adminMsg.innerText) adminMsg.innerText = 'Build ' + window.CSM_BUILD + ' chargé.';
  } catch(e) {}
}, 1500);

/* v19.2 - suppression via RPC Supabase (contourne les blocages RLS côté navigateur)
   IMPORTANT : créer d'abord la fonction SQL public.csm_delete_matches(p_phase text). */
window.CSM_BUILD = 'v19.2-rpc-delete-reset-2026-05-27';

async function rpcDeleteMatches_v192(phase) {
  const payload = (phase === undefined || phase === null) ? { p_phase: null } : { p_phase: phase };
  const res = await client.rpc('csm_delete_matches', payload);
  if (res.error) throw new Error('RPC csm_delete_matches : ' + res.error.message);
  return res.data || 0;
}

hardDeleteEveryMatch_v191 = async function() {
  await rpcDeleteMatches_v192(null);
  const check = await client.from('matches').select('id,phase', { count: 'exact', head: false });
  if (check.error) throw new Error('vérification après suppression : ' + check.error.message);
  if ((check.data || []).length > 0) {
    const phases = Array.from(new Set((check.data || []).map(function(m){ return m.phase || '-'; })));
    throw new Error('suppression bloquée : il reste encore ' + (check.data || []).length + ' match(s) en base pour ' + phases.join(', '));
  }
};

cleanPhase_v191 = async function(phases) {
  const list = Array.isArray(phases) ? phases : [phases];
  for (const ph of list) {
    await rpcDeleteMatches_v192(ph);
  }
  const check = await client.from('matches').select('id,phase').in('phase', list);
  if (check.error) throw new Error('vérification nettoyage phase : ' + check.error.message);
  if ((check.data || []).length > 0) {
    throw new Error('nettoyage incomplet : ' + (check.data || []).length + ' match(s) restent pour ' + list.join(', '));
  }
};

setTimeout(function(){
  try {
    const adminMsg = document.getElementById('adminMsg');
    if (adminMsg && (!adminMsg.innerText || adminMsg.innerText.indexOf('Build') === 0)) {
      adminMsg.innerText = 'Build ' + window.CSM_BUILD + ' chargé.';
    }
  } catch(e) {}
}, 1800);

/* v19.3 - reset via RPC reset_tournament_matches() créée dans Supabase */
window.CSM_BUILD = 'v19.3-rpc-reset-tournament-matches-2026-05-27';

async function rpcResetTournamentMatches_v193() {
  const res = await client.rpc('reset_tournament_matches');
  if (res.error) throw new Error('RPC reset_tournament_matches : ' + res.error.message);
  return res.data || 0;
}

hardDeleteEveryMatch_v191 = async function() {
  await rpcResetTournamentMatches_v193();
  const check = await client.from('matches').select('id,phase', { count: 'exact', head: false });
  if (check.error) throw new Error('vérification après suppression : ' + check.error.message);
  if ((check.data || []).length > 0) {
    const phases = Array.from(new Set((check.data || []).map(function(m){ return m.phase || '-'; })));
    throw new Error('suppression bloquée : il reste encore ' + (check.data || []).length + ' match(s) en base pour ' + phases.join(', '));
  }
};

// Nettoyage de phase : on garde un DELETE client simple pour éviter de dépendre d'une 2e fonction SQL.
// Le reset complet, lui, passe bien par la RPC SECURITY DEFINER ci-dessus.
cleanPhase_v191 = async function(phases) {
  const list = Array.isArray(phases) ? phases : [phases];
  const del = await client.from('matches').delete().in('phase', list);
  if (del.error) throw new Error('suppression phase ' + list.join('/') + ' : ' + del.error.message);
};

setTimeout(function(){
  try {
    const adminMsg = document.getElementById('adminMsg');
    if (adminMsg && (!adminMsg.innerText || adminMsg.innerText.indexOf('Build') === 0)) {
      adminMsg.innerText = 'Build ' + window.CSM_BUILD + ' chargé.';
    }
  } catch(e) {}
}, 2200);

/* v19.8 - compact responsive score UI */
window.CSM_BUILD = 'v19.8-compact-score-responsive-2026-05-27';

/* v19.10 - Service indicator with fixed reserved slot to prevent score/layout jumps */
const serviceBall_v1910_previous = serviceBall;
serviceBall = function(m, side) {
  const total = (m.score_a == null ? 0 : Number(m.score_a)) + (m.score_b == null ? 0 : Number(m.score_b));
  const isServing = total > 0 && servingSide(m) === side;
  return isServing
    ? '<span class="service-ball" title="Au service">🏐</span>'
    : '<span class="service-ball service-ball-placeholder" aria-hidden="true">🏐</span>';
};

window.CSM_BUILD = 'v19.10-mobile-score-clean';

/* v19.11 - no chrono on bracket/tableau matches: tableaux are played to 25 points */
const chronoHtml_base_v1911 = chronoHtml;
chronoHtml = function(m) {
  if (m && typeof isBracketMatch === 'function' && isBracketMatch(m)) return '';
  return chronoHtml_base_v1911(m);
};

const maybeWarnChronoEnded_base_v1911 = maybeWarnChronoEnded;
maybeWarnChronoEnded = function(m) {
  if (m && typeof isBracketMatch === 'function' && isBracketMatch(m)) return;
  return maybeWarnChronoEnded_base_v1911(m);
};

const ensureMatchChronoStarted_base_v1911 = ensureMatchChronoStarted;
ensureMatchChronoStarted = function(m) {
  if (m && typeof isBracketMatch === 'function' && isBracketMatch(m)) return;
  return ensureMatchChronoStarted_base_v1911(m);
};

window.CSM_BUILD = 'v19.11-no-chrono-tableaux';

/* v19.12 - tableaux: no chrono + mixed principal/consolante launch order */
function isTimedMatch_v1912(m) {
  return isTimedScoreMatch_v1919(m);
}

// Un match de tableau se joue aux points, sans chrono.
const chronoHtml_base_v1912 = chronoHtml;
chronoHtml = function(m) {
  if (!isTimedMatch_v1912(m)) return '';
  return chronoHtml_base_v1912(m);
};

const maybeWarnChronoEnded_base_v1912 = maybeWarnChronoEnded;
maybeWarnChronoEnded = function(m) {
  if (!isTimedMatch_v1912(m)) return;
  return maybeWarnChronoEnded_base_v1912(m);
};

const ensureMatchChronoStarted_base_v1912 = ensureMatchChronoStarted;
ensureMatchChronoStarted = function(m) {
  if (!isTimedMatch_v1912(m)) return '';
  return ensureMatchChronoStarted_base_v1912(m);
};

function renderPointScoreboardNoChrono_v1912(m) {
  const locked = !canEditMatch(m);
  return `
    <div class="scoreboard-full scoreboard-polish-k scoreboard-tableau-nochrono">
      <div class="score-half team-a">
        <div class="team-title">${m.team_a}${serviceBall(m, 'a')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', 1)"`}>+</button>
        <div class="mega-score">${m.score_a == null ? 0 : m.score_a}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', -1)"`}>−</button>
      </div>

      <div class="center-controls center-controls-k center-controls-nochrono">
        <div class="mini-meta">T${m.court || '-'} · ${m.phase || ''}${m.round ? ' · ' + m.round : ''}</div>
        <div class="mini-meta mini-meta-rule">Match en ${bracketTarget_v2057(m)} points</div>
        ${locked ? lockedMatchHtml(m) : `<button class="danger finish-btn finish-btn-k" onclick="finishMatch(${m.id})">Terminer le match</button>`}
      </div>

      <div class="score-half team-b">
        <div class="team-title">${m.team_b}${serviceBall(m, 'b')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', 1)"`}>+</button>
        <div class="mega-score">${m.score_b == null ? 0 : m.score_b}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', -1)"`}>−</button>
      </div>
    </div>
  `;
}

const renderMatchScoreboard_base_v1912 = renderMatchScoreboard;
renderMatchScoreboard = function(m) {
  if (m && isBracketMatch(m) && !isDoneMatch(m)) {
    return renderPointScoreboardNoChrono_v1912(m);
  }
  return renderMatchScoreboard_base_v1912(m);
};

const validateFinalScore_base_v1912 = validateFinalScore;
validateFinalScore = function(m) {
  if (isPointsBrassage_v2037(m)) return pointsFinalError_v2037(Number(m.score_a || 0), Number(m.score_b || 0),m);
  const base = validateFinalScore_base_v1912(m);
  if (base) return base;
  if (m && isBracketMatch(m)) {
    const a = Number(m.score_a == null ? 0 : m.score_a);
    const b = Number(m.score_b == null ? 0 : m.score_b);
    if (Math.max(a, b) < bracketTarget_v2057(m)) return `Match de tableau : le vainqueur doit atteindre ${bracketTarget_v2057(m)} points.`;
  }
  return '';
};

function bracketMixedSequence_v1912(m) {
  const bracket = String(m && m.bracket || '').toLowerCase();
  const phase = String(m && m.phase || '').toLowerCase();
  const round = String(m && m.round || '').toLowerCase();
  const order = Number(m && m.match_order || 0);
  const isCons = bracket.includes('consolante') || phase.includes('consolante');
  const isMain = bracket.includes('principal') || phase.includes('tableau principal');

  if (isMain && round.includes('1/8')) {
    if (order >= 1 && order <= 4) return 300 + (order - 1);       // P1 à P4
    if (order >= 5 && order <= 8) return 306 + (order - 5);       // P5 à P8
    return 399 + order;
  }
  if (isCons && round.includes('quart')) {
    if (order >= 101 && order <= 102) return 304 + (order - 101); // C101-C102 après P1-P4
    if (order >= 103 && order <= 104) return 310 + (order - 103); // C103-C104 après P5-P8
    return 399 + order;
  }
  if (isMain && round.includes('quart')) return 400 + (order - 9);
  if (isCons && round.includes('demi')) return 404 + (order - 105);
  if (isMain && round.includes('demi')) return 500 + (order - 13);
  if (isCons && round.includes('finale')) return 502;
  if (isMain && (round.includes('3e') || round.includes('place'))) return 600;
  if (isMain && round.includes('finale')) return 601;
  return 900 + order;
}

function tournamentPlaySort_v1912(a, b) {
  const pa = phasePlayOrderValue(a);
  const pb = phasePlayOrderValue(b);
  if (pa !== pb) return pa - pb;
  if (isBracketMatch(a) || isBracketMatch(b)) {
    return bracketMixedSequence_v1912(a) - bracketMixedSequence_v1912(b) ||
      Number(a.court || 0) - Number(b.court || 0) ||
      Number(a.id || 0) - Number(b.id || 0);
  }
  return matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
    Number(a.court || 0) - Number(b.court || 0) ||
    Number(a.match_order || 0) - Number(b.match_order || 0) ||
    Number(a.id || 0) - Number(b.id || 0);
}

nextPlayableMatches = function(limit = 6) {
  return matches
    .filter(function(m) { return isPlayableMatch(m) && m.team_a !== 'À définir' && m.team_b !== 'À définir'; })
    .sort(tournamentPlaySort_v1912)
    .slice(0, limit);
};

window.CSM_BUILD = 'v19.12-no-chrono-tableaux-mix-principal-consolante';

/* v19.13 - équilibrage tableaux 16 principal + 8 consolante
   Objectif lancement initial sur 6 terrains : T1-T4 Principal 1-4, T5-T6 Consolante 1-2.
   Vague suivante : T1-T4 Principal 5-8, T5-T6 Consolante 3-4.
*/
function bracketBalancedSequence_v1913(m) {
  const bracket = String(m && m.bracket || '').toLowerCase();
  const phase = String(m && m.phase || '').toLowerCase();
  const round = String(m && m.round || '').toLowerCase();
  const order = Number(m && m.match_order || 0);
  const isCons = bracket.includes('consolante') || phase.includes('consolante');
  const isMain = bracket.includes('principal') || phase.includes('tableau principal');

  // Vague 1 : 4 principaux + 2 consolantes
  if (isMain && round.includes('1/8') && order >= 1 && order <= 4) return 300 + (order - 1);
  if (isCons && round.includes('quart') && order >= 101 && order <= 102) return 304 + (order - 101);

  // Vague 2 : 4 principaux + 2 consolantes
  if (isMain && round.includes('1/8') && order >= 5 && order <= 8) return 306 + (order - 5);
  if (isCons && round.includes('quart') && order >= 103 && order <= 104) return 310 + (order - 103);

  // Ensuite on alterne dès que les équipes sont connues
  if (isMain && round.includes('quart')) return 400 + (order - 9);
  if (isCons && round.includes('demi')) return 404 + (order - 105);
  if (isMain && round.includes('demi')) return 500 + (order - 13);
  if (isCons && round.includes('finale')) return 502;
  if (isMain && (round.includes('3e') || round.includes('place'))) return 600;
  if (isMain && round.includes('finale')) return 601;
  return 900 + order;
}

function balancedCourtForBracket_v1913(row) {
  const bracket = String(row && row.bracket || '').toLowerCase();
  const phase = String(row && row.phase || '').toLowerCase();
  const round = String(row && row.round || '').toLowerCase();
  const order = Number(row && row.match_order || 0);
  const isCons = bracket.includes('consolante') || phase.includes('consolante');
  const isMain = bracket.includes('principal') || phase.includes('tableau principal');

  // 1/8 principal : P1-P4 sur T1-T4, puis P5-P8 sur T1-T4 vague suivante
  if (isMain && round.includes('1/8')) {
    if (order >= 1 && order <= 4) return order;
    if (order >= 5 && order <= 8) return order - 4;
  }
  // Consolante quarts : C1-C2 sur T5-T6, puis C3-C4 sur T5-T6 vague suivante
  if (isCons && round.includes('quart')) {
    if (order === 101) return 5;
    if (order === 102) return 6;
    if (order === 103) return 5;
    if (order === 104) return 6;
  }
  // Tours suivants : on répartit proprement sans saturer un seul terrain
  if (isMain && round.includes('quart')) return ((order - 9) % 4) + 1;
  if (isCons && round.includes('demi')) return order === 105 ? 5 : 6;
  if (isMain && round.includes('demi')) return order === 13 ? 1 : 2;
  if (isCons && round.includes('finale')) return 5;
  if (isMain && (round.includes('3e') || round.includes('place'))) return 3;
  if (isMain && round.includes('finale')) return 1;
  return Number(row && row.court || 1) || 1;
}

const bracketRowsFromRanking_base_v1913 = bracketRowsFromRanking;
bracketRowsFromRanking = function(ranking) {
  return bracketRowsFromRanking_base_v1913(ranking).map(function(row) {
    return Object.assign({}, row, { court: balancedCourtForBracket_v1913(row) });
  });
};

function tournamentPlaySort_v1913(a, b) {
  const pa = phasePlayOrderValue(a);
  const pb = phasePlayOrderValue(b);
  if (pa !== pb) return pa - pb;
  if (isBracketMatch(a) || isBracketMatch(b)) {
    return bracketBalancedSequence_v1913(a) - bracketBalancedSequence_v1913(b) ||
      Number(a.court || 0) - Number(b.court || 0) ||
      Number(a.id || 0) - Number(b.id || 0);
  }
  return matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
    Number(a.court || 0) - Number(b.court || 0) ||
    Number(a.match_order || 0) - Number(b.match_order || 0) ||
    Number(a.id || 0) - Number(b.id || 0);
}

nextPlayableMatches = function(limit = 6) {
  return matches
    .filter(function(m) { return isPlayableMatch(m) && m.team_a !== 'À définir' && m.team_b !== 'À définir'; })
    .sort(tournamentPlaySort_v1913)
    .slice(0, limit);
};

window.CSM_BUILD = 'v19.13-equilibrage-tableaux-principal-consolante';

/* v19.15 - vrai équilibrage affichage/lancement tableaux
   Correction : l'ancien tri classait Tableau principal avant Consolante via phasePlayOrderValue,
   donc les 6 cartes affichées étaient toutes en principal. Pour les matchs de tableau,
   on trie maintenant d'abord par séquence équilibrée : P1-P4, C1-C2, P5-P8, C3-C4.
*/
function isBracketMatch_v1914(m) {
  const phase = String(m && m.phase || '').toLowerCase();
  const bracket = String(m && m.bracket || '').toLowerCase();
  return phase.includes('tableau principal') || phase.includes('consolante') || bracket.includes('principal') || bracket.includes('consolante');
}

function tournamentPlaySort_v1914(a, b) {
  const ab = isBracketMatch_v1914(a);
  const bb = isBracketMatch_v1914(b);

  // Pendant les tableaux, Principal et Consolante doivent être mélangés selon la séquence terrain.
  if (ab && bb) {
    return bracketBalancedSequence_v1913(a) - bracketBalancedSequence_v1913(b) ||
      Number(a.court || 0) - Number(b.court || 0) ||
      Number(a.match_order || 0) - Number(b.match_order || 0) ||
      Number(a.id || 0) - Number(b.id || 0);
  }

  // Hors tableau, on garde la logique normale de phase.
  const pa = phasePlayOrderValue(a);
  const pb = phasePlayOrderValue(b);
  if (pa !== pb) return pa - pb;

  return matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
    Number(a.court || 0) - Number(b.court || 0) ||
    Number(a.match_order || 0) - Number(b.match_order || 0) ||
    Number(a.id || 0) - Number(b.id || 0);
}

nextPlayableMatches = function(limit = 6) {
  return matches
    .filter(function(m) { return isPlayableMatch(m) && m.team_a !== 'À définir' && m.team_b !== 'À définir'; })
    .sort(tournamentPlaySort_v1914)
    .slice(0, limit);
};

// Le tableau public utilise aussi l'ordre équilibré, pas l'ordre terrain brut.
if (typeof renderPublicView === 'function') {
  const renderPublicView_base_v1914 = renderPublicView;
  // On ne réécrit pas tout l'écran public ici pour éviter une régression visuelle.
  // Le point critique pour la saisie organisateur est nextPlayableMatches ci-dessus.
}

window.CSM_BUILD = 'v19.15-equilibrage-tableaux-reel';

/* v19.16 - correction uniquement header live : la fin estimée du bandeau doit utiliser l'estimation dynamique réelle, pas l'heure théorique du premier créneau. */
function headerEstimatedPhaseEndMinutes_v1916(phase) {
  if (!phase || phase === 'Tournoi terminé') return null;
  const list = matches.filter(function(m) { return m.phase === phase && m.team_a && m.team_b; });
  if (!list.length) return null;

  const remaining = list.filter(function(m) { return m.status !== 'done'; });
  if (!remaining.length) return (typeof plannedPhaseEndMinutes === 'function') ? plannedPhaseEndMinutes(phase) : null;

  const live = remaining.filter(function(m) { return m.status === 'live'; });
  const pending = remaining.filter(function(m) { return m.status !== 'live'; });
  const courts = Math.max(1, Number(settings && settings.courts_count ? settings.courts_count : 6));
  const slot = slotStepMinutes(phase);
  const pause = (typeof getTournamentPauseMinutes === 'function') ? getTournamentPauseMinutes() : 0;
  const waves = (live.length ? 1 : 0) + Math.ceil(pending.length / courts);
  const dynamicEnd = nowMinutesOfDay() + Math.max(1, waves) * slot + pause;
  const plannedEnd = (typeof plannedPhaseEndMinutes === 'function') ? plannedPhaseEndMinutes(phase) : null;
  return plannedEnd == null ? dynamicEnd : Math.max(plannedEnd, dynamicEnd);
}

function headerEstimatedPhaseEnd_v1916(phase) {
  const end = headerEstimatedPhaseEndMinutes_v1916(phase);
  return end == null ? '-' : timeFromMinutesOfDay(end);
}

renderSubtitle = function() {
  if (!settings) return;
  const el = document.getElementById('subtitle');
  if (!el) return;
  const phase = currentPhaseName();
  if (!phase || phase === 'Tournoi terminé') {
    el.innerHTML = 'Phase en cours : aucun match à venir<br>' + getTournamentTeamCount() + ' équipes · ' + settings.courts_count + ' terrains';
    return;
  }
  const startLabel = (settings && settings.start_time) ? settings.start_time : '09:30';
  const endLabel = headerEstimatedPhaseEnd_v1916(phase);
  el.innerHTML = 'Phase en cours : ' + phase + ' · début ' + startLabel + ' théorique · fin estimée ' + endLabel + '<br>' +
    getTournamentTeamCount() + ' équipes · ' + settings.courts_count + ' terrains';
};

window.CSM_BUILD = 'v19.16-header-fin-estimee-dynamique';

/* v19.17 - FIX CIBLÉ HEADER : force le bandeau bleu à utiliser la même estimation dynamique que la carte dashboard.
   Objectif : supprimer définitivement l'ancien calcul théorique qui affichait 09:42. */
function renderSubtitle_v1917_forced() {
  if (!settings) return;
  const el = document.getElementById('subtitle');
  if (!el) return;
  const phase = (typeof currentPhaseName === 'function') ? currentPhaseName() : '';
  if (!matches.length || !phase || phase === 'Tournoi terminé') {
    el.innerHTML = 'Phase en cours : aucun match à venir<br>' +
      activeTeams().length + ' équipes · ' + (settings.courts_count || '-') + ' terrains';
    return;
  }
  const startLabel = (settings && settings.start_time) ? settings.start_time : '09:30';
  // IMPORTANT : même source que la carte "Fin estimée phase".
  const endLabel = (typeof estimatedPhaseEnd === 'function') ? estimatedPhaseEnd(phase) : '-';
  el.innerHTML = 'Phase en cours : ' + phase + ' · début ' + startLabel + ' théorique · fin estimée ' + endLabel + '<br>' +
    getTournamentTeamCount() + ' équipes · ' + (settings.courts_count || '-') + ' terrains';
}

renderSubtitle = renderSubtitle_v1917_forced;

if (typeof renderAll === 'function') {
  const renderAll_base_v1917 = renderAll;
  renderAll = function() {
    renderAll_base_v1917();
    renderSubtitle_v1917_forced();
  };
}

// Corrige aussi l'affichage déjà rendu sans attendre une action utilisateur.
setTimeout(renderSubtitle_v1917_forced, 100);
setTimeout(renderSubtitle_v1917_forced, 800);
setInterval(renderSubtitle_v1917_forced, 30000);
window.CSM_BUILD = 'v19.17-header-fin-estimee-forcee';

/* v19.18 - reset match recalcul classement + libellés sécurité
   Bug corrigé : un match reseté gardait parfois un score 0-0 compté dans le classement.
   Désormais, reset match = score_a/score_b à null + status pending ; le classement ne compte que les matchs terminés.
*/

poolStats = function(phase, pool) {
  const teamNames = new Set();
  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
    if (m.team_a && m.team_a !== 'À définir') teamNames.add(m.team_a);
    if (m.team_b && m.team_b !== 'À définir') teamNames.add(m.team_b);
  });

  const stats = {};
  [...teamNames].forEach(name => stats[name] = { mj:0, v:0, d:0, diff:0, pm:0, pe:0, score:0 });

  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
    // IMPORTANT : seuls les matchs vraiment terminés doivent impacter le classement.
    if (m.status !== 'done') return;
    if (m.score_a === null || m.score_a === undefined || m.score_b === null || m.score_b === undefined) return;
    if (!stats[m.team_a] || !stats[m.team_b]) return;

    const scoreA = Number(m.score_a);
    const scoreB = Number(m.score_b);
    const da = scoreA - scoreB;
    const db = scoreB - scoreA;

    stats[m.team_a].mj++; stats[m.team_b].mj++;
    stats[m.team_a].pm += scoreA; stats[m.team_a].pe += scoreB; stats[m.team_a].diff += da;
    stats[m.team_b].pm += scoreB; stats[m.team_b].pe += scoreA; stats[m.team_b].diff += db;

    if (scoreA > scoreB) {
      stats[m.team_a].v++; stats[m.team_a].score += 10000 + da;
      stats[m.team_b].d++; stats[m.team_b].score += db;
    } else if (scoreB > scoreA) {
      stats[m.team_b].v++; stats[m.team_b].score += 10000 + db;
      stats[m.team_a].d++; stats[m.team_a].score += da;
    }
  });

  return Object.entries(stats).sort((a,b) => b[1].score - a[1].score || b[1].diff - a[1].diff || b[1].pm - a[1].pm);
};

renderAdminMatchReset = function() {
  const div = document.getElementById('resetMatchAdmin');
  if (!div || !adminUnlocked) return;

  const eligible = matches
    .filter(m => m.team_a && m.team_b && m.team_a !== 'À définir' && m.team_b !== 'À définir')
    .sort((a,b) =>
      String(a.phase || '').localeCompare(String(b.phase || '')) ||
      Number(a.court || 999) - Number(b.court || 999) ||
      Number(a.match_order || 0) - Number(b.match_order || 0) ||
      String(a.scheduled_time || '').localeCompare(String(b.scheduled_time || '')) ||
      Number(a.id || 0) - Number(b.id || 0)
    );

  if (!eligible.length) {
    div.innerHTML = '<div class="card">Aucun match disponible à réinitialiser.</div>';
    return;
  }

  div.innerHTML = `
    <div class="forfeit-admin-grid">
      <label><span>Réinitialiser un seul match</span>
        <select id="resetMatchSelect">
          ${eligible.map(m => `<option value="${m.id}">${m.phase || '-'} · T${m.court || '-'} · ${m.team_a} vs ${m.team_b} · ${m.status || 'pending'} ${m.score_a != null || m.score_b != null ? `(${m.score_a == null ? 0 : m.score_a}-${m.score_b == null ? 0 : m.score_b})` : ''}</option>`).join('')}
        </select>
      </label>
      <button class="danger" onclick="adminResetMatch()">Réinitialiser ce match uniquement</button>
    </div>
  `;
};

adminResetMatch = async function() {
  if (!adminUnlocked) return;
  const select = document.getElementById('resetMatchSelect');
  if (!select) return;
  const m = matches.find(x => String(x.id) === String(select.value));
  if (!m) return;

  if (!confirm(`Réinitialiser CE MATCH UNIQUEMENT ?\n\n${m.phase || '-'} · Terrain ${m.court || '-'}\n${m.team_a} vs ${m.team_b}\n\nSeul ce match repassera à jouer.\nLe classement sera recalculé sans ce résultat.`)) return;

  const fullPayload = {
    score_a: null,
    score_b: null,
    winner: null,
    status: 'pending',
    started_at: null,
    completed_at: null
  };

  let result = await client.from('matches').update(fullPayload).eq('id', m.id);
  if (result.error) {
    result = await client.from('matches').update({
      score_a: null,
      score_b: null,
      winner: null,
      status: 'pending'
    }).eq('id', m.id);
  }

  if (result.error) {
    alert('Erreur reset match : ' + result.error.message);
    return;
  }

  clearLocalCompletedTime(m.id);
  if (activeScoreMatchId === m.id) activeScoreMatchId = null;
  delete matchEditCodes[m.id];
  const msg = document.getElementById('adminMsg');
  if (msg) msg.innerText = 'Match réinitialisé ✅ Classement recalculé.';
  await loadData();
};

if (typeof resetScores === 'function') {
  const resetScores_base_v1918 = resetScores;
  resetScores = async function() {
    if (!confirm('⚠️ RÉINITIALISER TOUT LE TOURNOI ?\n\nCela efface TOUS les matchs, scores et phases générées, puis recrée uniquement le Brassage 1.\n\nLes noms des équipes sont conservés.')) return;
    return resetScores_base_v1918();
  };
}

window.CSM_BUILD = 'v19.18-reset-match-classement-fix';

/* v19.19 - corrections usage terrain : verrouillage match, onglet actif, chrono manuel, noms longs */
window.CSM_BUILD = 'v19.19-verrou-chrono-manuel-ui';

function setActiveNavButton_v1919(id) {
  try {
    document.querySelectorAll('.nav-grid button').forEach(function(btn) {
      btn.classList.remove('nav-active');
      btn.removeAttribute('aria-current');
      const onclick = btn.getAttribute('onclick') || '';
      if (onclick.indexOf("show('" + id + "')") >= 0 || onclick.indexOf('show("' + id + '")') >= 0) {
        btn.classList.add('nav-active');
      }
      if (id === 'admin' && onclick.indexOf('requestAdminAccess') >= 0) btn.classList.add('nav-active');
      if (btn.classList.contains('nav-active')) btn.setAttribute('aria-current', 'page');
    });
    const liveLink = document.getElementById('liveCsmLink');
    if (liveLink) {
      liveLink.classList.toggle('nav-active', id === 'publicView');
      if (id === 'publicView') liveLink.setAttribute('aria-current', 'page');
      else liveLink.removeAttribute('aria-current');
    }
  } catch(e) {}
}

const show_base_v1919 = show;
show = function(id) {
  show_base_v1919(id);
  setActiveNavButton_v1919(currentSection || 'publicView');
};

const requestAdminAccess_base_v1919 = requestAdminAccess;
requestAdminAccess = function() {
  requestAdminAccess_base_v1919();
  if (currentSection === 'admin') setActiveNavButton_v1919('admin');
};

function isBrassageMatch_v2037(m) {
  return !!m && (m.phase === 'Brassage 1' || m.phase === 'Brassage 2');
}
// V20.57 : seuil commun aux tableaux principal et consolante, indépendant des brassages.
const bracketRounds_v2058 = [{"round": "Barrage", "key": "bracket_target_barrage", "id": "cfgBracketBarrage"}, {"round": "1/8 finale", "key": "bracket_target_eighth", "id": "cfgBracketEighth"}, {"round": "Quart", "key": "bracket_target_quarter", "id": "cfgBracketQuarter"}, {"round": "Demi", "key": "bracket_target_semi", "id": "cfgBracketSemi"}, {"round": "3e place", "key": "bracket_target_third", "id": "cfgBracketThird"}, {"round": "Finale", "key": "bracket_target_final", "id": "cfgBracketFinal"}];
function bracketTarget_v2057(m=null,cfg=settings) {
  const rule=bracketRounds_v2058.find(r=>r.round===m?.round);
  const n=Number((rule ? cfg?.[rule.key] : null) ?? cfg?.bracket_target_points ?? 25);
  return Number.isInteger(n) && n>=1 && n<=99 ? n : 25;
}
function bracketStarted_v2057(m) {
  return !isArchivedMatch_v173y(m) && isBracketMatch(m) && (normalizeMatchStatus(m)!=='pending' || Number(m.score_a||0)!==0 || Number(m.score_b||0)!==0 || !!m.started_at || !!m.completed_at || !!m.winner || !!m.ref_session_id);
}
function isB2_v2056(m) { return (typeof m === 'string' ? m : m?.phase) === 'Brassage 2'; }
function phaseSetting_v2056(m, oldKey, newKey, cfg=settings) {
  return isB2_v2056(m) ? (cfg?.[newKey] ?? cfg?.[oldKey]) : cfg?.[oldKey];
}
function brassageMode_v2037(m) {
  return phaseSetting_v2056(m,'brassage_mode','brassage2_mode') === 'points' ? 'points' : 'time';
}
function brassageTarget_v2037(m) {
  const n = Number(phaseSetting_v2056(m,'brassage_target_points','brassage2_target_points'));
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : 15;
}
function phaseDuration_v2056(m) {
  const n = Number(phaseSetting_v2056(m,'match_duration','brassage2_duration'));
  return Number.isInteger(n) && n > 0 ? n : 12;
}
function phaseBreak_v2056(m) {
  const raw = phaseSetting_v2056(m,'break_duration','brassage2_break');
  const n=Number(raw ?? 3); return Number.isInteger(n) && n>=0 ? n : 3;
}
function isPointsBrassage_v2037(m) {
  return isBrassageMatch_v2037(m) && brassageMode_v2037(m) === 'points';
}
function isTimedScoreMatch_v1919(m) {
  return isBrassageMatch_v2037(m) && !isPointsBrassage_v2037(m);
}
function brassageWinByTwo_v2038(m) {
  return phaseSetting_v2056(m,'brassage_win_by_two','brassage2_win_by_two') === true;
}
function pointsReached_v2038(a,b,m) {
  const target = brassageTarget_v2037(m);
  return Math.max(a,b) >= target && (!brassageWinByTwo_v2038(m) || Math.abs(a-b) >= 2);
}
function pointsFinalError_v2037(a,b,m) {
  const target = brassageTarget_v2037(m);
  const high = Math.max(a,b), low = Math.min(a,b);
  const validNumbers = Number.isSafeInteger(a) && Number.isSafeInteger(b) && a >= 0 && b >= 0;
  if (brassageWinByTwo_v2038(m)) {
    // Un set s'arrête dès le premier score gagnant : pas de plafond après égalité.
    if (!validNumbers || high !== Math.max(target, low + 2)) {
      return `Match en ${target} points avec 2 points d’écart : le vainqueur doit atteindre ${target} et avoir 2 points d’avance au minimum. En cas d’égalité proche du but, le jeu continue jusqu’à 2 points d’écart.`;
    }
  } else if (!validNumbers || high !== target || a === b) {
    return `Match en ${target} points : un seul score doit atteindre exactement ${target}, l’autre doit être inférieur.`;
  }
  return '';
}

function hasChronoStarted_v1919(m) {
  return !!(m && getMatchStartedAt(m));
}

// Important : le chrono ne démarre plus automatiquement à l'ouverture de la saisie.
ensureMatchChronoStarted = function(m) {
  if (!m || !m.id) return '';
  const raw = getMatchStartedAt(m);
  if (raw) {
    try { saveLocalStartedTime(m.id, raw); } catch(e) {}
  }
  return raw || '';
};

async function startMatchChrono(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  if (!canEditMatch(m)) {
    alert('Saisie verrouillée : seul l’appareil qui a lancé le match peut démarrer le chrono.');
    return;
  }
  if (!isTimedScoreMatch_v1919(m)) return;
  if (hasChronoStarted_v1919(m)) return;

  const startedAt = new Date().toISOString();
  let result = await client.from('matches').update({ started_at: startedAt }).eq('id', id);
  if (result.error) {
    alert('Erreur démarrage chrono : ' + result.error.message);
    return;
  }
  saveLocalStartedTime(id, startedAt);
  try { localStorage.setItem('volley_match_started_at_' + id, startedAt); } catch(e) {}
  activeScoreMatchId = id;
  await loadData();
}

// Verrouillage strict : si un match est en cours sur un autre appareil, personne d'autre ne peut l'ouvrir.
launchMatch = async function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;

  if (isDoneMatch(m)) {
    alert('Ce match est déjà terminé. Utilise l’admin si tu dois le corriger.');
    return;
  }

  if (isLiveMatchStatus(m)) {
    if (hasLocalMatchSession(m.id)) {
      activeScoreMatchId = m.id;
      renderScoreSection();
      return;
    }
    alert('Ce match est déjà en cours sur un autre appareil.\n\nPour le libérer, il faut passer par Admin > Reset match sécurisé.');
    return;
  }

  const otherLive = activeMatchOnCourt(m.court, m.id);
  if (otherLive) {
    alert('Terrain ' + (m.court || '-') + ' déjà occupé par : ' + otherLive.team_a + ' vs ' + otherLive.team_b + '.\n\nTermine ce match ou utilise Admin > Reset match sécurisé.');
    return;
  }

  const code = askRefCodeForMatch(m);
  if (!code) return;

  const update = { status: 'live' };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(code);
    if (refTeam) update.referee_team = refTeam;
  }

  let result = await client.from('matches').update(update).eq('id', id);
  if (result.error) {
    alert('Erreur lancement match : ' + result.error.message);
    return;
  }

  setLocalMatchSession(id, code);
  activeScoreMatchId = id;
  await loadData();
};

openLiveMatch = function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  if (isDoneMatch(m)) {
    alert('Ce match est terminé. Utilise l’admin si tu dois le corriger.');
    return;
  }
  if (isLiveMatchStatus(m) && !hasLocalMatchSession(m.id)) {
    alert('Ce match est déjà en cours sur un autre appareil.\n\nPour le libérer, il faut passer par Admin > Reset match sécurisé.');
    return;
  }
  if (!canEditMatch(m)) {
    const code = askRefCodeForMatch(m);
    if (!code) return;
    setLocalMatchSession(m.id, code);
  }
  activeScoreMatchId = m.id;
  renderScoreSection();
};

renderResumeMatchesCard = function(list) {
  if (!list || !list.length) return '';
  return `<div class="card live-matches-card force-resume-card">
    <div class="section-title-row"><b>Matchs en cours</b><span>${list.length}</span></div>
    <div class="resume-match-list">
      ${list.map(function(m) {
        const score = `${Number(m.score_a || 0)} - ${Number(m.score_b || 0)}`;
        const local = hasLocalMatchSession(m.id);
        return `<button class="small-btn resume-live-btn resume-match-btn ${local ? '' : 'resume-locked'}" ${local ? `onclick="openLiveMatch(${m.id})"` : 'disabled'}>
          <span class="resume-court">Terrain ${m.court || '-'}</span>
          <span class="resume-teams team-name-fit">${m.team_a} vs ${m.team_b}</span>
          <span class="resume-score">${score}</span>
          <span class="resume-action">${local ? 'Reprendre' : 'Occupé'}</span>
        </button>`;
      }).join('')}
    </div>
  </div>`;
};

function renderTimedScoreboard_v1919(m) {
  const locked = !canEditMatch(m);
  const chronoStarted = hasChronoStarted_v1919(m);
  const centerAction = locked
    ? lockedMatchHtml(m)
    : (chronoStarted
        ? `${chronoHtml(m)}<button class="danger finish-btn finish-btn-k" onclick="finishMatch(${m.id})">Terminer le match</button>`
        : `<button class="start-chrono-btn finish-btn-k" onclick="startMatchChrono(${m.id})">Démarrer le chrono</button>`);

  return `
    <div class="scoreboard-full scoreboard-polish-k scoreboard-v1919">
      <div class="score-half team-a">
        <div class="team-title team-name-fit">${m.team_a}${serviceBall(m, 'a')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', 1)"`}>+</button>
        <div class="mega-score">${m.score_a == null ? 0 : m.score_a}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', -1)"`}>−</button>
      </div>

      <div class="center-controls center-controls-k">
        <div class="mini-meta">T${m.court || '-'} · ${m.phase || ''}</div>
        ${centerAction}
      </div>

      <div class="score-half team-b">
        <div class="team-title team-name-fit">${m.team_b}${serviceBall(m, 'b')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', 1)"`}>+</button>
        <div class="mega-score">${m.score_b == null ? 0 : m.score_b}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', -1)"`}>−</button>
      </div>
    </div>
  `;
}

/* v20.45 — Indication de balle de match, sans modifier la validation. */
function matchPointState_v2045(m) {
  if (!m || !isLiveMatchStatus(m) || isDoneMatch(m)) return null;
  if (!isPointsBrassage_v2037(m) && !isBracketMatch(m)) return null;
  const a = Number(m.score_a || 0), b = Number(m.score_b || 0);
  if (![a,b].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  if (!validateFinalScore(m)) return {kind:'final', text:'Score final à valider'};
  if (isPointsBrassage_v2037(m) && pointsReached_v2038(a,b,m)) return {kind:'correction',text:'Corriger le score'};
  const winsA = !validateFinalScore({...m, score_a:a+1, score_b:b});
  const winsB = !validateFinalScore({...m, score_a:a, score_b:b+1});
  if (winsA && winsB) return {kind:'both', text:'Balle de match — les deux équipes'};
  if (winsA) return {kind:'a', text:'Balle de match — '+m.team_a};
  if (winsB) return {kind:'b', text:'Balle de match — '+m.team_b};
  return null;
}
function matchPointHtml_v2045(m, fallback = '') {
  const state = matchPointState_v2045(m);
  if (!state && !fallback) return '';
  return `<div class="mini-meta match-point-indicator${state ? ' is-'+state.kind : ''}" role="status">${escapeHtml(state ? state.text : fallback)}</div>`;
}

function renderBracketPointScoreboard_v1919(m) {
  const locked = !canEditMatch(m);
  return `
    <div class="scoreboard-full scoreboard-polish-k scoreboard-tableau-nochrono scoreboard-v1919">
      <div class="score-half team-a">
        <div class="team-title team-name-fit">${m.team_a}${serviceBall(m, 'a')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', 1)"`}>+</button>
        <div class="mega-score">${m.score_a == null ? 0 : m.score_a}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'a', -1)"`}>−</button>
      </div>

      <div class="center-controls center-controls-k center-controls-nochrono">
        <div class="mini-meta">T${m.court || '-'} · ${m.phase || ''}${m.round ? ' · ' + m.round : ''}</div>
        <div class="mini-meta mini-meta-rule">Match en ${bracketTarget_v2057(m)} points</div>
        ${matchPointHtml_v2045(m)}
        ${locked ? lockedMatchHtml(m) : `<button class="danger finish-btn finish-btn-k" onclick="finishMatch(${m.id})">Terminer le match</button>`}
      </div>

      <div class="score-half team-b">
        <div class="team-title team-name-fit">${m.team_b}${serviceBall(m, 'b')}</div>
        <button class="score-action top-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', 1)"`}>+</button>
        <div class="mega-score">${m.score_b == null ? 0 : m.score_b}</div>
        <button class="score-action bottom-action" ${locked ? 'disabled' : `onclick="changePoint(${m.id}, 'b', -1)"`}>−</button>
      </div>
    </div>
  `;
}

function renderBrassagePointScoreboard_v2037(m) {
  const locked = !canEditMatch(m) || isDoneMatch(m);
  const target = brassageTarget_v2037(m);
  const a = Number(m.score_a || 0), b = Number(m.score_b || 0);
  const advantage = brassageWinByTwo_v2038(m);
  const reached = pointsReached_v2038(a,b,m);
  const canFinish = !pointsFinalError_v2037(a,b,m);
  const status = canFinish ? 'Score final à valider' : reached ? 'Corriger le score' : advantage && Math.min(a,b) >= target-1 ? '2 points d’écart nécessaires' : 'Premier à '+target+' points';
  return `<div class="scoreboard-full scoreboard-polish-k scoreboard-tableau-nochrono scoreboard-v1919">
    ${['a','b'].map(side => {
      const score = side === 'a' ? a : b;
      return `<div class="score-half team-${side}">
        <div class="team-title team-name-fit">${escapeHtml(m['team_'+side])}${serviceBall(m,side)}</div>
        <button class="score-action top-action" ${locked || reached ? 'disabled' : `onclick="changePoint(${m.id}, '${side}', 1)"`}>+</button>
        <div class="mega-score">${score}</div>
        <button class="score-action bottom-action" ${locked || score <= 0 ? 'disabled' : `onclick="changePoint(${m.id}, '${side}', -1)"`}>−</button>
      </div>`;
    }).join('<div class="center-controls center-controls-k center-controls-nochrono">'+
      `<div class="mini-meta">T${m.court || '-'} · ${escapeHtml(m.phase)}</div>
       <div class="mini-meta mini-meta-rule">Match en ${target} points${advantage ? ' · 2 pts d’écart' : ''}</div>
       ${matchPointHtml_v2045(m, status)}
       ${locked ? lockedMatchHtml(m) : `<button class="danger finish-btn finish-btn-k" ${canFinish ? `onclick="finishMatch(${m.id})"` : 'disabled'}>Terminer le match</button>`}
       </div>`)}</div>`;
}
renderMatchScoreboard = function(m) {
  if (!m) return '';
  if (isPointsBrassage_v2037(m)) return renderBrassagePointScoreboard_v2037(m);
  if (isBracketMatch(m) && !isDoneMatch(m)) {
    const html = renderBracketPointScoreboard_v1919(m);
    setTimeout(function(){ updateChronoDisplays(); }, 50);
    return html;
  }
  const html = renderTimedScoreboard_v1919(m);
  setTimeout(function(){ updateChronoDisplays(); if (hasChronoStarted_v1919(m)) maybeWarnChronoEnded(m); }, 50);
  return html;
};

setTimeout(function(){ setActiveNavButton_v1919(currentSection || 'publicView'); }, 500);

/* v19.20 - verrouillage serveur réel + build marker */
const BUILD_VERSION_V1920 = 'v19.20-lock-server';

function showBuildMarker_v1920() {
  try {
    const el = document.querySelector('#buildVersion, .build-version, [data-build-version]');
    if (el) el.textContent = BUILD_VERSION_V1920;
  } catch(e) {}
}

async function fetchFreshMatch_v1920(id) {
  try {
    const res = await client.from('matches').select('*').eq('id', id).single();
    if (res && !res.error && res.data) return res.data;
  } catch(e) {}
  return matches.find(function(x) { return String(x.id) === String(id); }) || null;
}

// Verrouillage strict réellement multi-appareils :
// même si un autre téléphone a une liste non rafraîchie, l'UPDATE ne passe que si le match n'est pas déjà live/done en base.
launchMatch = async function(id) {
  let m = await fetchFreshMatch_v1920(id);
  if (!m) return;

  if (isDoneMatch(m)) {
    alert('Ce match est déjà terminé. Utilise l’admin si tu dois le corriger.');
    await loadData();
    return;
  }

  if (isLiveMatchStatus(m)) {
    if (hasLocalMatchSession(m.id)) {
      activeScoreMatchId = m.id;
      renderScoreSection();
      return;
    }
    alert('Ce match est déjà en cours sur un autre appareil.\n\nPour le libérer, il faut passer par Admin > Reset match sécurisé.');
    await loadData();
    return;
  }

  const freshOtherLive = matches.find(function(x) {
    return Number(x.court) === Number(m.court) && String(x.id) !== String(m.id) && x.team_a && x.team_b && isLiveMatchStatus(x);
  });
  if (freshOtherLive) {
    alert('Terrain ' + (m.court || '-') + ' déjà occupé par : ' + freshOtherLive.team_a + ' vs ' + freshOtherLive.team_b + '.\n\nTermine ce match ou utilise Admin > Reset match sécurisé.');
    await loadData();
    return;
  }

  const code = askRefCodeForMatch(m);
  if (!code) return;

  const update = { status: 'live' };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(code);
    if (refTeam) update.referee_team = refTeam;
  }

  const result = await client
    .from('matches')
    .update(update)
    .eq('id', id)
    .neq('status', 'live')
    .neq('status', 'done')
    .select('id,status')
    .maybeSingle();

  if (result.error) {
    alert('Erreur lancement match : ' + result.error.message);
    await loadData();
    return;
  }

  if (!result.data) {
    alert('Ce match vient d’être pris par un autre appareil.\n\nActualisation de la liste.');
    await loadData();
    return;
  }

  setLocalMatchSession(id, code);
  activeScoreMatchId = id;
  await loadData();
};

openLiveMatch = function(id) {
  const m = matches.find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  if (isDoneMatch(m)) {
    alert('Ce match est terminé. Utilise l’admin si tu dois le corriger.');
    return;
  }
  if (isLiveMatchStatus(m) && !hasLocalMatchSession(m.id)) {
    alert('Ce match est déjà en cours sur un autre appareil.\n\nPour le libérer, il faut passer par Admin > Reset match sécurisé.');
    loadData();
    return;
  }
  if (!canEditMatch(m)) {
    const code = askRefCodeForMatch(m);
    if (!code) return;
    setLocalMatchSession(m.id, code);
  }
  activeScoreMatchId = m.id;
  renderScoreSection();
};

setTimeout(showBuildMarker_v1920, 300);

/* v19.21 - verrou terrain réel côté base : impossible de lancer un match sur un terrain déjà en cours */
window.CSM_BUILD = 'v19.21-terrain-lock-db';

async function fetchLiveMatchOnCourt_v1921(court, exceptId) {
  if (!court) return null;
  try {
    const res = await client
      .from('matches')
      .select('id, phase, court, team_a, team_b, status')
      .eq('court', Number(court))
      .eq('status', 'live')
      .neq('id', exceptId)
      .limit(1);
    if (res && !res.error && res.data && res.data.length) return res.data[0];
  } catch(e) {}
  return null;
}

const launchMatch_before_v1921 = launchMatch;
launchMatch = async function(id) {
  let m = await fetchFreshMatch_v1920(id);
  if (!m) return;

  if (isDoneMatch(m)) {
    alert('Ce match est déjà terminé. Utilise l’admin si tu dois le corriger.');
    await loadData();
    return;
  }

  if (isLiveMatchStatus(m)) {
    if (hasLocalMatchSession(m.id)) {
      activeScoreMatchId = m.id;
      renderScoreSection();
      return;
    }
    alert('Ce match est déjà en cours sur un autre appareil.\n\nPour le libérer, il faut passer par Admin > Reset match sécurisé.');
    await loadData();
    return;
  }

  // Vérification serveur, pas seulement la liste locale : bloque vraiment un terrain déjà occupé.
  const courtBusy = await fetchLiveMatchOnCourt_v1921(m.court, m.id);
  if (courtBusy) {
    alert('Terrain ' + (m.court || '-') + ' déjà en cours : ' + courtBusy.team_a + ' vs ' + courtBusy.team_b + '.\n\nTermine ce match ou utilise Admin > Reset match sécurisé avant d’en lancer un autre sur ce terrain.');
    await loadData();
    return;
  }

  const code = askRefCodeForMatch(m);
  if (!code) return;

  // Re-vérification juste avant l’UPDATE pour éviter le double-clic ou 2 appareils simultanés.
  const courtBusyAfterCode = await fetchLiveMatchOnCourt_v1921(m.court, m.id);
  if (courtBusyAfterCode) {
    alert('Terrain ' + (m.court || '-') + ' vient d’être pris par : ' + courtBusyAfterCode.team_a + ' vs ' + courtBusyAfterCode.team_b + '.');
    await loadData();
    return;
  }

  const update = { status: 'live' };
  if (isBracketMatch(m)) {
    const refTeam = teamNameFromRefCode(code);
    if (refTeam) update.referee_team = refTeam;
  }

  const result = await client
    .from('matches')
    .update(update)
    .eq('id', id)
    .neq('status', 'live')
    .neq('status', 'done')
    .select('id,status')
    .maybeSingle();

  if (result.error) {
    alert('Erreur lancement match : ' + result.error.message);
    await loadData();
    return;
  }

  if (!result.data) {
    alert('Ce match vient d’être pris par un autre appareil.\n\nActualisation de la liste.');
    await loadData();
    return;
  }

  setLocalMatchSession(id, code);
  activeScoreMatchId = id;
  await loadData();
};

setTimeout(function(){
  try {
    const adminMsg = document.getElementById('adminMsg');
    if (adminMsg && (!adminMsg.innerText || adminMsg.innerText.indexOf('Build') === 0)) {
      adminMsg.innerText = 'Build ' + window.CSM_BUILD + ' chargé.';
    }
  } catch(e) {}
}, 500);


/* v20.0 - Poules adaptatives 22-26, niveaux équipes, classement ratio, B2 serpentin */
const BUILD_V20 = 'v20.0-adaptive-poules-levels-ratio-serpentin';
function teamLevel(name){
  const t = teams.find(x => String(x.name) === String(name));
  return (t && (t.level || t.team_level || t.niveau)) ? String(t.level || t.team_level || t.niveau) : '';
}
function levelShort(level){
  const l = String(level || '').toLowerCase();
  if (!l) return '';
  if (l.startsWith('reg') || l.includes('rég')) return 'REG';
  if (l.startsWith('dep') || l.includes('dép')) return 'DEP';
  if (l.startsWith('nat')) return 'NAT';
  if (l.startsWith('loi')) return 'LOISIR';
  return String(level).toUpperCase();
}
function teamDisplay(name){
  const lvl = levelShort(teamLevel(name));
  if (!name || name === 'À définir') return name || 'À définir';
  return `${escapeHtml(name)}${lvl ? ` <span class="team-level-badge">${escapeHtml(lvl)}</span>` : ''}`;
}
function teamText(name){
  const lvl = levelShort(teamLevel(name));
  return `${name || ''}${lvl ? ' ('+lvl+')' : ''}`;
}
function registeredCount_v2060(cfg=settings){const n=Number(cfg?.teams_count);return n>0?n:teams.length;}
function registeredTeams_v2060(cfg=settings){return sortedTeams_v207().slice(0,registeredCount_v2060(cfg));}
function absentCount_v2060(cfg=settings){return registeredTeams_v2060(cfg).filter(t=>t.absent===true).length;}
function getTournamentTeamCount(){return registeredCount_v2060()-absentCount_v2060();}
function activeTeams(){
  const count = getTournamentTeamCount();
  return [...teams].sort((a,b)=>Number(a.id||0)-Number(b.id||0)).slice(0, count);
}
async function ensureConfiguredTeamsInDb(){
  const desired = registeredCount_v2060();
  const existingIds = new Set((teams || []).map(t => Number(t.id)));
  const missing = [];
  for (let id = 1; id <= desired; id++) {
    if (!existingIds.has(id)) {
      missing.push({ id, name: defaultTeamNameByIndex(id), level: 'Loisir', initial_pool: poolLabelForTeamIndex(id, desired) });
    }
  }
  if (missing.length) {
    const ins = await client.from('teams').insert(missing);
    if (ins.error) throw new Error('création équipe(s) manquante(s) : ' + ins.error.message);
  }
  // On recharge toujours les équipes pour que la génération utilise exactement l'état base.
  const ref = await client.from('teams').select('*').order('id');
  if (ref.error) throw new Error('rechargement équipes : ' + ref.error.message);
  teams = ref.data || [];
  return activeTeams();
}
function formatConfig_v2059(cfg=settings){
  const n=Number(cfg?.teams_count??(teams.length||24))-(cfg?._effective2060?0:absentCount_v2060(cfg)), courts=Number(cfg?.courts_count??6);
  const oldCompatible=n>=18&&n<=30&&n>=3*courts&&n<=5*courts;
  const autoPools=Math.max(1,Math.min(courts,Math.floor(n/3),oldCompatible?courts:Math.round(n/4)));
  const pools=Number(cfg?.csm_pool_count??autoPools);
  const cons=cfg?.csm_consolante!==false;
  const autoMain=n<=10?4:n<=16?8:n<=21?12:n<=32?16:24;
  const main=cons?Number(cfg?.csm_main_count??autoMain):n;
  return {n,courts,pools,cons,main};
}
function validateFormat_v2059(cfg){
  const {n,courts,pools,cons,main}=formatConfig_v2059(cfg);
  if(!Number.isInteger(Number(cfg?.teams_count))||Number(cfg.teams_count)<8||Number(cfg.teams_count)>40||!Number.isInteger(n)||n<8||n>40||!Number.isInteger(courts)||courts<1||courts>12)return 'Indique 8 à 40 équipes et 1 à 12 terrains.';
  if(!Number.isInteger(pools)||pools<1||pools>courts||Math.floor(n/pools)<3||Math.ceil(n/pools)>8)return 'Choisis un nombre de poules adapté : 3 à 8 équipes par poule et au maximum une poule par terrain.';
  if(cfg?.csm_main_count!=null&&(!Number.isInteger(Number(cfg.csm_main_count))||Number(cfg.csm_main_count)<2||Number(cfg.csm_main_count)>38))return 'Le nombre de qualifiés doit être compris entre 2 et 38.';
  if(cons&&(!Number.isInteger(main)||main<2||main>n-2))return 'Chaque tableau doit comporter au moins deux équipes.';
  return '';
}
function poolSizesForCount(count, courtCount){
  const cfg={...settings,teams_count:Number(count),_effective2060:true,courts_count:Number(courtCount||settings?.courts_count||6)};
  const {n,pools}=formatConfig_v2059(cfg);
  if(!Number.isInteger(pools)||pools<1||pools>n)return [];
  const base=Math.floor(n/pools),extra=n%pools;
  return Array.from({length:pools},(_,i)=>base+(i<extra?1:0));
}
function expectedRoundRobinMatchesForSizes(sizes){
  return sizes.reduce((sum,s)=>sum + (s*(s-1))/2, 0);
}
function expectedBrassageMatches(){
  return expectedRoundRobinMatchesForSizes(poolSizesForCount(getTournamentTeamCount(), Number(settings && settings.courts_count) || 6));
}
function completedMatch(m){
  return m && m.status === 'done' && m.score_a !== null && m.score_b !== null;
}
function roundRobinPairs(n){
  if(n===3)return [[0,1],[1,2],[0,2]];
  if(n===4)return [[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]];
  if(n===5)return [[0,1],[2,3],[0,2],[1,4],[0,3],[2,4],[0,4],[1,2],[1,3],[3,4]];
  const rotation=Array.from({length:n},(_,i)=>i);if(n%2)rotation.push(-1);
  const pairs=[];for(let r=0;r<rotation.length-1;r++){
    for(let i=0;i<rotation.length/2;i++){const a=rotation[i],b=rotation[rotation.length-1-i];if(a>=0&&b>=0)pairs.push([a,b]);}
    rotation.splice(1,0,rotation.pop());
  }return pairs;
}
function generateRoundRobinRows(phase, poolName, court, poolTeams, startTime) {
  const pairs = roundRobinPairs(poolTeams.length);
  const slotStep = slotStepMinutes(phase);
  return pairs.map((pair, slot) => ({
    phase,
    pool: poolName,
    court,
    scheduled_time: addMinutes(startTime, slot * slotStep),
    team_a: poolTeams[pair[0]],
    team_b: poolTeams[pair[1]],
    referee_team: null,
    score_a: null,
    score_b: null,
    winner: null,
    status: 'pending'
  }));
}
function statEmpty(){ return { mj:0, v:0, d:0, pm:0, pe:0, diff:0, winPct:0, ratio:0, score:0 }; }
function addMatchToStats(stats, m){
  if (!completedMatch(m)) return;
  if (!stats[m.team_a]) stats[m.team_a] = statEmpty();
  if (!stats[m.team_b]) stats[m.team_b] = statEmpty();
  const a=Number(m.score_a), b=Number(m.score_b);
  stats[m.team_a].mj++; stats[m.team_b].mj++;
  stats[m.team_a].pm += a; stats[m.team_a].pe += b; stats[m.team_a].diff += a-b;
  stats[m.team_b].pm += b; stats[m.team_b].pe += a; stats[m.team_b].diff += b-a;
  if (a>b) { stats[m.team_a].v++; stats[m.team_b].d++; }
  if (b>a) { stats[m.team_b].v++; stats[m.team_a].d++; }
}
function finalizeStats(s){
  s.winPct = s.mj ? s.v / s.mj : 0;
  s.ratio = s.pe > 0 ? s.pm / s.pe : (s.pm > 0 ? 999 : 0);
  s.score = Math.round(s.winPct * 1000000) + Math.round(s.ratio * 1000) + s.pm;
  return s;
}
function fmtRatio(v){
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}
function compareStats(a,b){
  const sa=a[1], sb=b[1];
  return (sb.winPct - sa.winPct) || (sb.ratio - sa.ratio) || (sb.pm - sa.pm) || (sb.diff - sa.diff) || String(a[0]).localeCompare(String(b[0]));
}
function poolStats(phase, pool) {
  const teamNames = new Set();
  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => { teamNames.add(m.team_a); teamNames.add(m.team_b); });
  const stats = {}; [...teamNames].forEach(name => stats[name] = statEmpty());
  matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => addMatchToStats(stats,m));
  Object.values(stats).forEach(finalizeStats);
  return Object.entries(stats).sort(compareStats);
}
function aggregatePhaseStats(phase) {
  const stats = {}; activeTeams().forEach(t => stats[t.name] = statEmpty());
  matches.filter(m => m.phase === phase).forEach(m => addMatchToStats(stats,m));
  Object.values(stats).forEach(finalizeStats);
  return stats;
}
function phaseGlobalRanking(phase){
  const stats = aggregatePhaseStats(phase);
  return Object.entries(stats).map(([name,s]) => ({ name, ...s })).sort((a,b)=>
    (b.winPct-a.winPct) || (b.ratio-a.ratio) || (b.pm-a.pm) || (b.diff-a.diff) || teamNumberFromName(a.name)-teamNumberFromName(b.name) || String(a.name).localeCompare(String(b.name))
  );
}
function globalRanking() {
  const b2 = aggregatePhaseStats('Brassage 2');
  const b1 = aggregatePhaseStats('Brassage 1');
  return activeTeams().map(t => ({
    name: t.name,
    b2WinPct: b2[t.name]?.winPct || 0,
    b2Ratio: b2[t.name]?.ratio || 0,
    b2Pm: b2[t.name]?.pm || 0,
    b1WinPct: b1[t.name]?.winPct || 0,
    b1Ratio: b1[t.name]?.ratio || 0,
    b1Pm: b1[t.name]?.pm || 0
  })).sort((a,b) => {
    // Tri tableaux cohérent avec ce qui est affiché à l'écran :
    // 1) B2 %V affiché, 2) B2 ratio affiché à 2 décimales,
    // 3) B1 %V affiché, 4) B1 ratio affiché à 2 décimales,
    // puis points marqués. Cela évite qu'un écart invisible (ex: 1.494 vs 1.486,
    // tous deux affichés R1.49) empêche le départage B1.
    const pct = v => Math.round((Number(v) || 0) * 100);
    const rat = v => Math.round((Number(v) || 0) * 100); // 2 décimales
    return (pct(b.b2WinPct) - pct(a.b2WinPct)) ||
      (rat(b.b2Ratio) - rat(a.b2Ratio)) ||
      (pct(b.b1WinPct) - pct(a.b1WinPct)) ||
      (rat(b.b1Ratio) - rat(a.b1Ratio)) ||
      ((Number(b.b2Pm) || 0) - (Number(a.b2Pm) || 0)) ||
      ((Number(b.b1Pm) || 0) - (Number(a.b1Pm) || 0)) ||
      (teamNumberFromName(a.name) - teamNumberFromName(b.name)) ||
      String(a.name).localeCompare(String(b.name));
  }).map((r,idx)=>({ ...r, rank:idx+1, b2Score:`${Math.round(r.b2WinPct*100)}% · R${fmtRatio(r.b2Ratio)}`, b1Score:`${Math.round(r.b1WinPct*100)}% · R${fmtRatio(r.b1Ratio)}` }));
}
// Les équipes d'une génération B2 valide appartiennent chacune à une seule poule.
// Réutiliser les statistiques et les rangs du moteur global évite deux règles de tri concurrentes.
function standingsB2PoolRows_v2034(pool, phaseRows, stats, ranks) {
  const names = new Set();
  phaseRows.filter(m => m.pool === pool).forEach(m => {
    if (m.team_a && m.team_a !== 'À définir') names.add(m.team_a);
    if (m.team_b && m.team_b !== 'À définir') names.add(m.team_b);
  });
  return [...names].map(name => [name, Object.prototype.hasOwnProperty.call(stats, name) ? stats[name] : statEmpty()])
    .sort((a,b) => (ranks.get(a[0]) ?? Infinity) - (ranks.get(b[0]) ?? Infinity) || String(a[0]).localeCompare(String(b[0])));
}
function renderStandings() {
  const div = document.getElementById('standingsView'); if (!div) return;
  const phases = [...new Set(matches.map(m => m.phase))].filter(p => String(p).includes('Brassage'));
  // v20.34 : le B2 affiche exactement la génération et le tri du moteur Tableaux.
  const b2Rows = phases.includes('Brassage 2') ? window.uniquePhaseMatches('Brassage 2') : [];
  const b2Stats = phases.includes('Brassage 2') ? aggregatePhaseStats('Brassage 2') : {};
  const b2Ranks = new Map((phases.includes('Brassage 2') ? globalRanking() : []).map(r => [r.name, r.rank]));
  let html = '';
  phases.forEach(phase => {
    const isB2 = phase === 'Brassage 2';
    const phaseRows = isB2 ? b2Rows : matches.filter(m => m.phase === phase);
    const pools = [...new Set(phaseRows.map(m => m.pool))].sort();
    const criteria = isB2
      ? 'Classement : %V B2, ratio B2, %V B1, ratio B1, PM B2, PM B1 (tri identique aux Tableaux ; % et ratios arrondis)'
      : 'Classement : % victoires, ratio points marqués/encaissés, puis points marqués';
    html += `<div class="ranking-phase"><div class="ranking-phase-title"><span>${phase}</span><small>${criteria}</small></div><div class="ranking-grid">`;
    pools.forEach(pool => {
      const statsRows = isB2
        ? standingsB2PoolRows_v2034(pool, b2Rows, b2Stats, b2Ranks)
        : poolStats(phase, pool);
      const topThree = statsRows.slice(0,3).map(([name,s],i) => `<div class="ranking-podium-item rank-${i+1}"><span class="ranking-medal">${i===0?'🥇':i===1?'🥈':'🥉'}</span><strong>${teamHistoryLink_v2029(name)}</strong><small>${Math.round(s.winPct*100)}% · Ratio ${fmtRatio(s && s.ratio)}</small></div>`).join('');
      const rows = statsRows.map(([name,s],i) => `<tr class="rank-row ${i<3?'rank-highlight':''}"><td><span class="rank-badge">${i+1}</span></td><td class="team-cell"><b>${teamHistoryLink_v2029(name)}</b></td><td class="score-cell">${Math.round(s.winPct*100)}%</td><td>${fmtRatio(s && s.ratio)}</td><td>${s.mj}</td><td>${s.v}</td><td>${s.d}</td><td>${s.pm}</td></tr>`).join('');
      html += `<section class="ranking-card"><div class="ranking-card-head"><h3>Poule ${pool}</h3><span>${statsRows.length} équipes</span></div><div class="ranking-podium">${topThree}</div><div class="table-scroll"><table class="ranking-table"><tr><th>#</th><th>Équipe</th><th>%V</th><th>Ratio</th><th>MJ</th><th>V</th><th>D</th><th>PM</th></tr>${rows}</table></div></section>`;
    });
    html += `</div></div>`;
  });
  div.innerHTML = html ? '<p class="team-history-hint">Clique sur une équipe pour consulter son historique de matchs.</p>' + html : '<div class="card">Aucun classement disponible.</div>';
}
function levelWeightForB1(level){
  const l = levelShort(level);
  if (l === 'NAT') return 4;
  if (l === 'REG') return 3;
  if (l === 'DEP') return 2;
  return 1; // Loisir
}
function balancedPoolsByLevelForB1(list, sizes){
  const pools = sizes.map((size, idx) => ({ idx, size, teams: [] }));
  const teamsByLevel = [...list].sort((a,b) =>
    levelWeightForB1(b.level) - levelWeightForB1(a.level) || Number(a.id||0) - Number(b.id||0)
  );
  for (const team of teamsByLevel) {
    const lvl = levelShort(team.level) || 'LOISIR';
    const candidates = pools.filter(p => p.teams.length < p.size);
    candidates.sort((a,b) => {
      const aSame = a.teams.filter(t => (levelShort(t.level)||'LOISIR') === lvl).length;
      const bSame = b.teams.filter(t => (levelShort(t.level)||'LOISIR') === lvl).length;
      if (aSame !== bSame) return aSame - bSame;
      const aLoad = a.teams.length / a.size;
      const bLoad = b.teams.length / b.size;
      if (aLoad !== bLoad) return aLoad - bLoad;
      return a.idx - b.idx;
    });
    candidates[0].teams.push(team);
  }
  return pools.map(p => p.teams);
}
function generateBrassage1Rows() {
  const rows = [];
  const invalid=validateFormat_v2059(settings);if(invalid)throw new Error(invalid);
  const count = getTournamentTeamCount();
  const list = activeTeams();
  if (list.length < count) throw new Error(`Il manque ${count-list.length} équipe(s) dans la table teams. Clique sur Sauvegarder noms et niveaux ou vérifie les droits INSERT de la table teams.`);
  const sizes = poolSizesForCount(count, Number(settings && settings.courts_count) || 6);
  const poolNames = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const pools = balancedPoolsByLevelForB1(list, sizes);
  pools.forEach((poolTeamsObj, pIdx) => {
    const poolTeams = poolTeamsObj.map(t => t.name);
    rows.push(...generateRoundRobinRows('Brassage 1', poolNames[pIdx], pIdx+1, poolTeams, settings.start_time));
  });
  return withAccessCodes(assignBalancedRefsInPools(rows, {}), 1);
}
function serpentinePoolsFromRanking(ranking, sizes){
  const pools = sizes.map(()=>[]); let seed=0;
  const max = Math.max(...sizes);
  for(let row=0; row<max; row++){
    const order = row % 2 === 0 ? [...pools.keys()] : [...pools.keys()].reverse();
    for(const pi of order){
      if(seed >= ranking.length) break;
      if(pools[pi].length < sizes[pi]) pools[pi].push(ranking[seed++].name || ranking[seed-1]);
    }
  }
  return pools;
}
async function generateBrassage2() {
  if (!adminUnlocked) return;
  const expected = expectedBrassageMatches();
  const b1Matches = matches.filter(m => m.phase === 'Brassage 1');
  if (b1Matches.length !== expected) { document.getElementById('adminMsg').innerText = `Impossible : il faut ${expected} matchs en Brassage 1, trouvés ${b1Matches.length}.`; return; }
  const unfinished = b1Matches.filter(m => !completedMatch(m));
  if (unfinished.length) { document.getElementById('adminMsg').innerText = `Impossible : ${unfinished.length} match(s) de Brassage 1 ne sont pas terminés.`; return; }
  if (!confirm('Générer le Brassage 2 en serpentin ? Les matchs Brassage 2 existants seront supprimés.')) return;
  const ranking = phaseGlobalRanking('Brassage 1');
  const sizes = poolSizesForCount(getTournamentTeamCount(), Number(settings && settings.courts_count) || 6);
  const pools = serpentinePoolsFromRanking(ranking, sizes);
  const startB2 = getBrassage2StartTime();
  const poolNames = ['G','H','I','J','K','L','M','N'];
  let rows=[];
  pools.forEach((poolTeams, idx) => rows.push(...generateRoundRobinRows('Brassage 2', poolNames[idx], idx+1, poolTeams, startB2)));
  rows = withAccessCodes(assignBalancedRefsInPools(rows, previousRefCounts('Brassage 1')), matches.filter(m=>m.phase==='Brassage 1').length + 1);
  await client.from('matches').delete().eq('phase', 'Brassage 2');
  const { error } = await client.from('matches').insert(rows);
  document.getElementById('adminMsg').innerText = error ? error.message : `Brassage 2 généré ✅ Serpentin B1, ${rows.length} matchs créés.`;
  await loadData();
}
function safeSeed(ranking, idx){ return ranking[idx-1] && ranking[idx-1].name ? ranking[idx-1].name : 'À définir'; }
function bracketRowsFromRanking(ranking) {
  const rows=[]; const courtsCount=Math.max(1, Number(settings?.courts_count || 6));
  const courtFor = order => ((Number(order || 1)-1)%courtsCount)+1;
  const safeRow = row => Object.assign({ court:courtFor(row.match_order || rows.length+1), scheduled_time:null, status:'pending', referee_team:null, access_code:null, score_a:null, score_b:null, winner:null }, row);
  const mainPairs = [[1,16],[8,9],[5,12],[4,13],[3,14],[6,11],[7,10],[2,15]];
  mainPairs.forEach((p,idx)=>rows.push(safeRow({ phase:'Tableau principal', bracket:'Principal', round:'1/8 finale', match_order:idx+1, team_a:safeSeed(ranking,p[0]), team_b:safeSeed(ranking,p[1]), next_match_order:9+Math.floor(idx/2), next_slot:idx%2===0?'A':'B' })));
  for(let i=0;i<4;i++) rows.push(safeRow({ phase:'Tableau principal', bracket:'Principal', round:'Quart', match_order:9+i, team_a:'À définir', team_b:'À définir', next_match_order:13+Math.floor(i/2), next_slot:i%2===0?'A':'B' }));
  for(let i=0;i<2;i++) rows.push(safeRow({ phase:'Tableau principal', bracket:'Principal', round:'Demi', match_order:13+i, team_a:'À définir', team_b:'À définir', next_match_order:15, next_slot:i===0?'A':'B', loser_next_match_order:16, loser_next_slot:i===0?'A':'B' }));
  rows.push(safeRow({ phase:'Tableau principal', bracket:'Principal', round:'Finale', match_order:15, team_a:'À définir', team_b:'À définir' }));
  rows.push(safeRow({ phase:'Tableau principal', bracket:'Principal', round:'3e place', match_order:16, team_a:'À définir', team_b:'À définir' }));
  const cons = ranking.slice(16).map(r=>r.name);
  const seed = i => cons[i-1] || 'À définir';
  if (cons.length >= 9) {
    const extra = cons.length - 8;
    for(let e=0;e<extra;e++){
      const high = 8-extra+1+e; const low = cons.length-e;
      rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Barrage', match_order:100+e, team_a:seed(high), team_b:seed(low), next_match_order:101+e, next_slot: high===8?'B':'A' }));
    }
    const qPairs = [[1,8],[4,5],[3,6],[2,7]];
    qPairs.forEach((p,idx)=>rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:101+idx, team_a: p[0] <= 8-extra ? seed(p[0]) : 'À définir', team_b: p[1] <= 8-extra ? seed(p[1]) : 'À définir', next_match_order:105+Math.floor(idx/2), next_slot:idx%2===0?'A':'B' })));
  } else if (cons.length === 8) {
    [[1,8],[4,5],[3,6],[2,7]].forEach((p,idx)=>rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:101+idx, team_a:seed(p[0]), team_b:seed(p[1]), next_match_order:105+Math.floor(idx/2), next_slot:idx%2===0?'A':'B' })));
  } else if (cons.length === 7) {
    // Consolante 7 équipes : 1er exempt directement en demi, 3 quarts joués, 2 demies visibles.
    // Q1 : 4 vs 5 -> Demi 105 slot B
    // Q2 : 3 vs 6 -> Demi 106 slot A
    // Q3 : 2 vs 7 -> Demi 106 slot B
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:101, team_a:seed(4), team_b:seed(5), next_match_order:105, next_slot:'B' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:102, team_a:seed(3), team_b:seed(6), next_match_order:106, next_slot:'A' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:103, team_a:seed(2), team_b:seed(7), next_match_order:106, next_slot:'B' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Demi', match_order:105, team_a:seed(1), team_b:'À définir', next_match_order:107, next_slot:'A' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Demi', match_order:106, team_a:'À définir', team_b:'À définir', next_match_order:107, next_slot:'B' }));
  } else if (cons.length === 6) {
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:101, team_a:seed(4), team_b:seed(5), next_match_order:105, next_slot:'B' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Quart', match_order:102, team_a:seed(3), team_b:seed(6), next_match_order:106, next_slot:'B' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Demi', match_order:105, team_a:seed(1), team_b:'À définir', next_match_order:107, next_slot:'A' }));
    rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Demi', match_order:106, team_a:seed(2), team_b:'À définir', next_match_order:107, next_slot:'B' }));
  }
  if (cons.length >= 8) {
    for(let i=0;i<2;i++) rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Demi', match_order:105+i, team_a:'À définir', team_b:'À définir', next_match_order:107, next_slot:i===0?'A':'B' }));
  }
  if (cons.length >= 2) rows.push(safeRow({ phase:'Consolante', bracket:'Consolante', round:'Finale', match_order:107, team_a:'À définir', team_b:'À définir' }));
  return rows;
}
async function generateBrackets() {
  if (!adminUnlocked) return;
  const expected = expectedBrassageMatches();
  const b2Matches = matches.filter(m => m.phase === 'Brassage 2');
  if (b2Matches.length !== expected) { document.getElementById('adminMsg').innerText = `Impossible : il faut ${expected} matchs en Brassage 2, trouvés ${b2Matches.length}.`; return; }
  const unfinished = b2Matches.filter(m => !completedMatch(m));
  if (unfinished.length) { document.getElementById('adminMsg').innerText = `Impossible : ${unfinished.length} match(s) de Brassage 2 ne sont pas terminés.`; return; }
  if (!confirm('Générer les tableaux ? Les tableaux existants seront supprimés.')) return;
  const rows = bracketRowsFromRanking(globalRanking());
  await client.from('matches').delete().in('phase', ['Tableau principal','Consolante']);
  const { error } = await client.from('matches').insert(rows);
  document.getElementById('adminMsg').innerText = error ? error.message : `Tableaux générés ✅ ${rows.length} matchs créés.`;
  await loadData();
}
function renderAdmin() {
  ensureAdminPriorityTools(); if (!settings) return;
  document.getElementById('cfgStart').value = settings.start_time || '09:30';
  document.getElementById('cfgDuration').value = settings.match_duration || 12;
  document.getElementById('cfgBreak').value = settings.break_duration || 3;
  document.getElementById('cfgRoundBreak').value = settings.break_between_rounds || 15;
  document.getElementById('cfgCourts').value = settings.courts_count || 6;
  const cfgTeams = document.getElementById('cfgTeams'); if (cfgTeams) cfgTeams.value = registeredCount_v2060();
  const div = document.getElementById('teamsAdmin');
  if (div) {
    const desired = registeredCount_v2060();
    const rows = Array.from({ length: desired }, (_, i) => teamRowForAdmin(i + 1));
    const hiddenCount = Math.max(0, teams.length - desired);
    div.innerHTML = `${hiddenCount ? `<div class="admin-info">${hiddenCount} équipe(s) au-delà de la configuration sont masquées et ne seront pas utilisées.</div>` : ''}` +
      rows.map(t => {
        const poolLabel = poolLabelForTeamIndex(Number(t.id), desired);
        return `<div class="team-edit team-edit-level ${t.__new ? 'team-edit-new' : ''}"><span>${poolLabel}${String(t.id).padStart(2,'0')}</span><input data-team-id="${t.id}" data-team-new="${t.__new ? '1' : '0'}" data-team-pool="${poolLabel}" value="${escapeAttr(t.name)}" /><select data-team-level-id="${t.id}"><option value="Loisir" ${levelShort(t.level)==='LOISIR'?'selected':''}>Loisir</option><option value="Dép" ${levelShort(t.level)==='DEP'?'selected':''}>Dép</option><option value="Rég" ${levelShort(t.level)==='REG'?'selected':''}>Rég</option><option value="Nat" ${levelShort(t.level)==='NAT'?'selected':''}>Nat</option></select></div>`;
      }).join('');
  }
  renderAdminForfeit(); renderAdminMatchReset(); renderAdminScoreCorrections();
}
async function saveSettings() {
  if (!adminUnlocked) return false;
  const el=id=>document.getElementById(id);
  const readNum=id=>el(id).value.trim()===''?NaN:Number(el(id).value);
  const payload = {start_time:el('cfgStart').value, break_between_rounds:readNum('cfgRoundBreak'), courts_count:readNum('cfgCourts'), updated_at:new Date().toISOString()};
  if(el('cfgTeams'))payload.teams_count=readNum('cfgTeams');
  if(!payload.start_time || !Number.isInteger(payload.break_between_rounds)||payload.break_between_rounds<0){alert('Vérifie les paramètres généraux du tournoi.');return false;}
  Object.assign(payload,readFormatFields_v2059());
  const formatError=validateFormat_v2059(payload);if(formatError){alert(formatError);return false;}
  const structureChanged=['teams_count','courts_count','csm_pool_count','csm_main_count','csm_consolante'].some(k=>(payload[k]??null)!==(settings[k]??(k==='csm_consolante'?true:null)));
  if(structureChanged){
    const fresh=await client.from('matches').select('*');if(fresh.error){alert('Impossible de vérifier le tournoi : '+fresh.error.message);return false;}
    const active=(fresh.data||[]).filter(m=>!isArchivedMatch_v173y(m));
    if(active.some(matchStarted_v2059)){alert('Le tournoi a déjà commencé. Sauvegarde le tournoi et effectue un reset complet avant de modifier sa structure.');return false;}
    if(active.length&&!confirm('Cette nouvelle structure nécessite de régénérer le planning non commencé. Les inscriptions sont conservées. Continuer ?'))return false;
  }
  const finalTarget=readNum('cfgBracketTarget');
  if(!Number.isInteger(finalTarget)||finalTarget<1||finalTarget>99){alert('Phases finales : indique un nombre entier de points entre 1 et 99.');return false;}
  payload.bracket_target_points=finalTarget;
  let bracketChanged=finalTarget!==bracketTarget_v2057();
  for(const r of bracketRounds_v2058){
    const target=readNum(r.id);
    if(!Number.isInteger(target)||target<1||target>99){alert('Phases finales : indique un nombre entier de points entre 1 et 99 pour chaque tour.');return false;}
    payload[r.key]=target;
    if(target!==bracketTarget_v2057({round:r.round}))bracketChanged=true;
  }
  if(bracketChanged){
    const fresh=await client.from('matches').select('*');
    if(fresh.error){alert('Impossible de vérifier les phases finales : '+fresh.error.message);return false;}
    if((fresh.data||[]).some(bracketStarted_v2057)){alert('Les phases finales ont déjà commencé : leur nombre de points ne peut plus être modifié.');return false;}
  }
  const changed=[];
  for(const phase of ['Brassage 1','Brassage 2']) {
    const b2=isB2_v2056(phase), suffix=b2?'2':'';
    const mode=el('cfgBrassageMode'+suffix).value,target=mode==='points'?readNum('cfgBrassageTarget'+suffix):brassageTarget_v2037(phase),advantage=mode==='points'?el('cfgBrassageWinByTwo'+suffix).checked:brassageWinByTwo_v2038(phase),duration=readNum('cfgDuration'+suffix),pause=readNum('cfgBreak'+suffix);
    if(!['time','points'].includes(mode)||!Number.isInteger(target)||target<1||target>99||!Number.isInteger(duration)||duration<1||!Number.isInteger(pause)||pause<0){alert(phase+' : vérifie les points (1 à 99), la durée positive et la pause (0 ou plus).');return false;}
    if(mode!==brassageMode_v2037(phase)||(mode==='points'&&(target!==brassageTarget_v2037(phase)||advantage!==brassageWinByTwo_v2038(phase)))||duration!==phaseDuration_v2056(phase)||pause!==phaseBreak_v2056(phase))changed.push(phase);
    Object.assign(payload,b2?{brassage2_mode:mode,brassage2_target_points:target,brassage2_win_by_two:advantage,brassage2_duration:duration,brassage2_break:pause}:{brassage_mode:mode,brassage_target_points:target,brassage_win_by_two:advantage,match_duration:duration,break_duration:pause});
  }
  if(changed.length){
    const fresh=await client.from('matches').select('phase,status,score_a,score_b').in('phase',changed);
    if(fresh.error){alert('Impossible de vérifier les matchs : '+fresh.error.message);return false;}
    const started=(fresh.data||[]).find(m=>isLiveMatchStatus(m)||isDoneMatch(m)||Number(m.score_a||0)||Number(m.score_b||0));
    if(started){alert(started.phase+' a déjà commencé : ses règles et ses durées ne peuvent plus être modifiées. L’autre brassage reste configurable tant qu’il n’a pas commencé.');return false;}
  }
  const {error}=await client.from('settings').update(payload).eq('id',1);
  document.getElementById('adminMsg').innerText=error?error.message:(structureChanged?'Configuration sauvegardée. Lance « Générer le Brassage 1 » pour actualiser le planning.':'Configuration sauvegardée ✅');if(error)return false;await loadData();return true;
}
async function saveTeams() {
  if (!adminUnlocked) return;
  const inputs = [...document.querySelectorAll('[data-team-id]')];
  for (const input of inputs) {
    const id = Number(input.dataset.teamId);
    const sel = document.querySelector(`[data-team-level-id="${id}"]`);
    const poolLabel = input.dataset.teamPool || poolLabelForTeamIndex(id, registeredCount_v2060());
    const payload = { id, name: input.value || defaultTeamNameByIndex(id), initial_pool: poolLabel };
    if (sel) payload.level = sel.value;
    const exists = teams.some(t => Number(t.id) === id);
    const result = exists
      ? await client.from('teams').update(payload).eq('id', id)
      : await client.from('teams').insert(payload);
    if (result.error) { document.getElementById('adminMsg').innerText = 'Erreur sauvegarde équipe : ' + result.error.message; return; }
  }
  document.getElementById('adminMsg').innerText = 'Noms et niveaux équipes sauvegardés ✅'; await loadData();
}
function renderPlanning() {
  const div = document.getElementById('planningView'); if (!div) return;
  const courtEl=document.getElementById('courtFilter'); const court=courtEl?courtEl.value:'';
  const phaseEl=document.getElementById('phaseFilter'); const phase=phaseEl?phaseEl.value:'';
  let list=[...matches]; if(court) list=list.filter(m=>String(m.court)===court); if(phase) list=list.filter(m=>m.phase===phase);
  list.sort((a,b)=>(matchSortTimeMinutes(a)-matchSortTimeMinutes(b)) || Number(a.court)-Number(b.court) || (a.id||0)-(b.id||0));
  div.innerHTML=`<table><tr><th>Heure</th><th>Terrain</th><th>Phase</th><th>Poule</th><th>Match</th><th>Arbitre</th><th>Score</th><th>Statut</th></tr>${list.map(m=>`<tr><td>${computedScheduledTime(m)}</td><td>T${m.court}</td><td>${m.phase}</td><td>${m.pool||'-'}</td><td>#${m.id} ${teamHistoryLink_v2029(m.team_a)} vs ${teamHistoryLink_v2029(m.team_b)}</td><td>${m.referee_team?teamHistoryLink_v2029(m.referee_team, true):'-'}</td><td>${scoreText(m)}</td><td>${statusText(m)}</td></tr>`).join('')}</table>`;
}
console.log(BUILD_V20);

/* v20.4 - niveaux visibles dans Tableaux + Écran public */
function renderBrackets() {
  const rankDiv = document.getElementById('globalRankingView');
  const bracketDiv = document.getElementById('bracketsView');
  if (!rankDiv || !bracketDiv) return;

  const ranking = globalRanking();
  const topSeeds = ranking.slice(0,3).map((r,i) => `
    <div class="global-top-card rank-${i+1}">
      <span class="ranking-medal">${i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
      <strong>${teamDisplay(r.name)}</strong>
      <small>B2 ${r.b2Score} · B1 ${r.b1Score}</small>
    </div>
  `).join('');
  rankDiv.innerHTML = `<section class="global-ranking-card">
    <div class="ranking-phase-title"><span>Classement tableaux</span><small>Tri : B2 prioritaire, puis B1 en cas d'égalité</small></div>
    <div class="global-top3">${topSeeds}</div>
    <div class="table-scroll"><table class="ranking-table global-ranking-table">
      <tr><th>Rang</th><th>Équipe</th><th>B1</th><th>B2</th></tr>
      ${ranking.map((r,i) => `<tr class="rank-row ${i < 3 ? 'rank-highlight' : ''}"><td><span class="rank-badge">${i+1}</span></td><td class="team-cell"><b>${teamDisplay(r.name)}</b></td><td>${r.b1Score}</td><td class="score-cell">${r.b2Score}</td></tr>`).join('')}
    </table></div>
  </section>`;

  const bracketMatches = matches.filter(m => m.bracket).sort((a,b) =>
    (a.bracket || '').localeCompare(b.bracket || '') ||
    (a.match_order || 0) - (b.match_order || 0)
  );

  if (!bracketMatches.length) {
    bracketDiv.innerHTML = '<div class="card">Aucun tableau généré pour le moment.</div>';
    return;
  }

  const groups = {};
  bracketMatches.forEach(m => {
    const key = `${m.bracket} — ${m.round}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(m);
  });

  bracketDiv.innerHTML = Object.entries(groups).map(([title, list]) => `
    <div class="bracket-title">${escapeHtml(title)}</div>
    ${list.map(m => `<div class="card">
      <span class="seed">Match ${m.match_order} · Terrain ${m.court || '-'} · ${computedScheduledTime(m) || 'Horaire à définir'}</span><br>
      <b>${teamDisplay(m.team_a || 'À définir')}</b> vs <b>${teamDisplay(m.team_b || 'À définir')}</b><br>
      Gagnant : ${m.winner ? teamDisplay(m.winner) : '-'} · ${statusText(m)}
    </div>`).join('')}
  `).join('');
}

function renderPublicView() {
  const div = document.getElementById('publicViewContent');
  if (!div) return;

  const now = new Date();
  const clock = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const phase = currentPhaseName ? currentPhaseName() : (settings && settings.current_phase ? settings.current_phase : 'Tournoi');
  const phaseEta = estimatedPhaseEnd(phase);
  const phaseEtaLabel = phaseEta ? ('Fin phase estimée : ' + phaseEta) : 'Fin phase estimée : à confirmer';
  // Deux informations utiles auparavant dans la vue d’ensemble, sans bloc répété.
  const delay=phaseDelayMinutes(phase),pause=getTournamentPauseMinutes();
  const phaseMeta=[phase,phaseEtaLabel,...(delay>0?['Retard : +'+delay+' min']:[]),...(pause>0?['Pause tournoi : '+getPauseCountdownLabel()]:[])].join(' · ');

  const maxCourts = settings && settings.courts_count ? Number(settings.courts_count) : 6;
  const courts = [];
  for (let i = 1; i <= maxCourts; i++) courts.push(i);

  const playable = matches
    .filter(function(m) { return m.team_a && m.team_b && String(m.team_a).indexOf('À définir') === -1 && String(m.team_b).indexOf('À définir') === -1 && m.status !== 'done'; })
    .sort(function(a, b) {
      return Number(a.court || 999) - Number(b.court || 999) ||
        matchSortTimeMinutes(a)-matchSortTimeMinutes(b) ||
        (a.id || 0) - (b.id || 0);
    });

  const nextToLaunchByCourt = courts
    .map(function(c) {
      return playable.find(function(m) { return Number(m.court) === Number(c) && !isPublicMatchLive(m); });
    })
    .filter(Boolean);

  const firstCall = nextToLaunchByCourt[0];
  const freeCourts = courts.filter(function(c) {
    return !playable.some(function(m) { return Number(m.court) === Number(c) && isPublicMatchLive(m); });
  });

  const callout = firstCall
    ? '<div class="public-callout is-urgent"><span>📢 Appel terrain ' + (firstCall.court || '-') + '</span><b>' + teamDisplay(firstCall.team_a) + ' vs ' + teamDisplay(firstCall.team_b) + '</b><em>Arbitre attendu : ' + (firstCall.referee_team ? teamPlainDisplay(firstCall.referee_team) : 'équipe à confirmer') + ' · Merci de vous présenter</em></div>'
    : (freeCourts.length
      ? '<div class="public-callout is-calm"><span>✅ Terrains disponibles</span><b>' + freeCourts.map(function(c){ return 'T' + c; }).join(' · ') + '</b><em>En attente de la prochaine rotation</em></div>'
      : '<div class="public-callout is-calm"><span>✅ Tous les matchs sont lancés</span><b>Matchs en cours</b><em>Prochaine rotation à confirmer</em></div>');

  const cards = courts.map(function(c) {
    const courtMatches = playable.filter(function(m) { return Number(m.court) === Number(c); });
    const liveMatch = courtMatches.find(isPublicMatchLive);
    const current = liveMatch || courtMatches[0];
    const next = courtMatches.find(function(m) { return current && m.id !== current.id && !isPublicMatchLive(m); });
    const isLive = !!liveMatch;
    const statusTextPublic = isLive ? 'EN COURS' : (current ? 'À LANCER' : 'TERRAIN LIBRE');
    const statusClass = isLive ? 'is-live' : (current ? 'is-next' : 'is-free');

    let body = '';
    if (current) {
      const hasScore = current.score_a != null || current.score_b != null;
      const scoreA = current.score_a == null ? 0 : current.score_a;
      const scoreB = current.score_b == null ? 0 : current.score_b;
      body += '<div class="public-main-match">' +
        '<div class="public-team public-team-a">' + teamDisplay(current.team_a) + '</div>' +
        '<div class="public-vs">vs</div>' +
        '<div class="public-team public-team-b">' + teamDisplay(current.team_b) + '</div>' +
      '</div>';
      body += hasScore || isLive
        ? '<div class="public-scoreline premium"><span>' + scoreA + '</span><b>-</b><span>' + scoreB + '</span></div>'
        : '<div class="public-waiting">Match à lancer</div>';
      body += '<div class="public-ref premium-ref">Arbitre : ' + (current.referee_team ? teamPlainDisplay(current.referee_team) : 'libre') + '</div>';
    } else {
      body += '<div class="public-free-panel"><b>Terrain disponible</b><span>Aucun match en attente</span></div>';
    }

    const nextHtml = next
      ? '<div class="public-next premium-next"><span>À suivre</span><b>' + teamDisplay(next.team_a) + ' vs ' + teamDisplay(next.team_b) + '</b><em>' + (computedScheduledTime(next) || 'Horaire à confirmer') + (next.referee_team ? ' · Arbitre : ' + teamPlainDisplay(next.referee_team) : '') + '</em></div>'
      : '<div class="public-next premium-next is-empty"><span>À suivre</span><b>—</b><em>Aucun match programmé</em></div>';

    return '<div class="public-court-card premium-tv-card ' + statusClass + '">' +
      '<div class="public-court-top premium-court-top"><div><div class="public-court-title">Terrain ' + c + '</div><div class="public-court-subtitle">' + (current && computedScheduledTime(current) ? computedScheduledTime(current) : 'Rotation suivante') + '</div></div><div class="status-pill ' + statusClass + '">' + statusTextPublic + '</div></div>' +
      body + nextHtml +
    '</div>';
  }).join('');

  div.innerHTML = '<div class="public-tv premium-tv-screen">' +
    '<div class="public-tv-header premium-tv-header">' +
      '<div class="public-brand-block"><img src="club-logo.png" alt="CSM" class="public-logo"><div><div class="public-tv-title">Tournoi CSM Volleyball 91</div><div class="public-tv-subtitle">' + escapeHtml(phaseMeta) + '</div></div></div>' +
      '<div class="public-clock premium-clock">' + escapeHtml(clock) + '</div>' +
    '</div>' +
    callout +
    '<div class="public-courts premium-public-courts">' + cards + '</div>' +
  '</div>';
}
window.CSM_BUILD = 'v20.6-b1-equilibre-niveaux';
console.log(window.CSM_BUILD);

/* v20.7 - fix création équipe sans id + reset sans double popup */
window.CSM_BUILD = 'v20.7-teams-auto-reset-single-popup';

function sortedTeams_v207(){
  return [...(teams || [])].sort((a,b)=>Number(a.id||0)-Number(b.id||0));
}

activeTeams = function(){
  return registeredTeams_v2060().filter(t=>t.absent!==true);
};

teamRowForAdmin = function(index){
  const sorted = sortedTeams_v207();
  const existing = sorted[index - 1];
  const desired = registeredCount_v2060();
  if (existing) return { ...existing, __index:index, __new:false };
  return { id:null, __index:index, name:'', level:'', initial_pool:poolLabelForTeamIndex(index, desired), __new:true };
};

ensureConfiguredTeamsInDb = async function(){
  const desired = registeredCount_v2060();
  let sorted = sortedTeams_v207();
  const missingCount = Math.max(0, desired - sorted.length);
  if (missingCount > 0) {
    const rows = [];
    for (let i = 0; i < missingCount; i++) {
      const idx = sorted.length + i + 1;
      rows.push({ name: defaultTeamNameByIndex(idx), level: 'Loisir', initial_pool: poolLabelForTeamIndex(idx, desired) });
    }
    const ins = await client.from('teams').insert(rows);
    if (ins.error) throw new Error('création équipe(s) manquante(s) : ' + ins.error.message);
  }
  const ref = await client.from('teams').select('*').order('id');
  if (ref.error) throw new Error('rechargement équipes : ' + ref.error.message);
  teams = ref.data || [];
  return activeTeams();
};

renderAdmin = function() {
  ensureAdminPriorityTools(); if (!settings) return;
  document.getElementById('cfgStart').value = settings.start_time || '09:30';
  document.getElementById('cfgDuration').value = settings.match_duration || 12;
  document.getElementById('cfgBreak').value = settings.break_duration || 3;
  document.getElementById('cfgRoundBreak').value = settings.break_between_rounds || 15;
  document.getElementById('cfgCourts').value = settings.courts_count || 6;
  const cfgTeams = document.getElementById('cfgTeams'); if (cfgTeams) cfgTeams.value = registeredCount_v2060();
  const div = document.getElementById('teamsAdmin');
  if (div) {
    const desired = registeredCount_v2060();
    const sorted = sortedTeams_v207();
    const rows = Array.from({ length: desired }, (_, i) => teamRowForAdmin(i + 1));
    const hiddenCount = Math.max(0, sorted.length - desired);
    div.innerHTML = `${hiddenCount ? `<div class="admin-info">${hiddenCount} équipe(s) au-delà de la configuration sont masquées et ne seront pas utilisées.</div>` : ''}` +
      rows.map(t => {
        const idx = Number(t.__index || t.id);
        const poolLabel = poolLabelForTeamIndex(idx, desired);
        const realId = t.id == null ? '' : String(t.id);
        return `<div class="team-edit team-edit-level ${t.__new ? 'team-edit-new' : ''}"><span>${poolLabel}${String(idx).padStart(2,'0')}</span><input data-team-index="${idx}" data-team-real-id="${escapeAttr(realId)}" data-team-new="${t.__new ? '1' : '0'}" data-team-pool="${poolLabel}" placeholder="Nom de l’équipe" value="${escapeAttr(t.name)}" /><select data-team-level-index="${idx}"><option value="" ${!t.level?'selected':''}>Choisir le niveau</option><option value="Loisir" ${levelShort(t.level)==='LOISIR'?'selected':''}>Loisir</option><option value="Dép" ${levelShort(t.level)==='DEP'?'selected':''}>Dép</option><option value="Rég" ${levelShort(t.level)==='REG'?'selected':''}>Rég</option><option value="Nat" ${levelShort(t.level)==='NAT'?'selected':''}>Nat</option></select></div>`;
      }).join('');
  }
  renderAdminForfeit(); renderAdminMatchReset(); renderAdminScoreCorrections();
};

saveTeams = async function() {
  if (!adminUnlocked) return;
  const inputs = [...document.querySelectorAll('[data-team-index]')];
  const names = new Set();
  for (const input of inputs) {
    const name=input.value.trim(), level=document.querySelector(`[data-team-level-index="${input.dataset.teamIndex}"]`)?.value;
    const canonical=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(!name||canonical==='a definir'||name.length>120||/[<>\x00-\x1f\x7f]/.test(name)||!['Loisir','Dép','Rég','Nat'].includes(level)||names.has(canonical)){
      alert('Renseigne tous les noms et niveaux, sans doublons, avant de sauvegarder les inscriptions.');return false;
    }
    names.add(canonical);
  }
  for (const input of inputs) {
    const idx = Number(input.dataset.teamIndex);
    const realId = input.dataset.teamRealId ? Number(input.dataset.teamRealId) : null;
    const sel = document.querySelector(`[data-team-level-index="${idx}"]`);
    const poolLabel = input.dataset.teamPool || poolLabelForTeamIndex(idx, registeredCount_v2060());
    const payload = { name: input.value.trim(), initial_pool: poolLabel };
    if (sel) payload.level = sel.value;
    const result = realId
      ? await client.from('teams').update(payload).eq('id', realId)
      : await client.from('teams').insert(payload);
    if (result.error) { document.getElementById('adminMsg').innerText = 'Erreur sauvegarde équipe : ' + result.error.message; await loadData(); return false; }
    window.adminDraftCommit_v2047?.('team:' + (realId ? 'id:' + realId : 'new:' + idx));
  }
  document.getElementById('adminMsg').innerText = 'Noms et niveaux équipes sauvegardés ✅'; await loadData(); return true;
};

let tournamentMutationBusy_v2063=false;
function tournamentAdminAvailable_v2063(){
  if(!adminUnlocked||tournamentMutationBusy_v2063)return false;
  if(window.csmPointHasPending_v2051?.()){alert('Des points sont encore en attente sur cet appareil. Vérifie leur synchronisation.');return false;}
  if(!window.adminDraftCanRestore_v2049?.()){alert('Enregistre ou annule les saisies Admin avant cette opération.');return false;}
  return true;
}
function tournamentMessage_v2063(text){const el=document.getElementById('adminMsg');if(el)el.textContent=text;}
async function tournamentCount_v2063(table){
  const r=await client.from(table).select('id',{count:'exact',head:true});
  if(r.error||!Number.isSafeInteger(r.count))throw new Error('Lecture '+table+' non confirmée : '+(r.error?.message||'nombre de lignes indisponible'));
  return r.count;
}
function clearTournamentRuntime_v2063(full=true){
  clearAllVolleyLocalStorage_v173x();
  if(full){try{localStorage.removeItem('csm_favorite_team_v1');}catch(_){}window.csmFavoriteReset_v2063?.();}
  activeScoreMatchId=null;matchEditCodes={};
  const dialog=document.getElementById('teamHistoryDialog');if(dialog?.open)dialog.close();
  resetPlanningFilters_v2042();
}
async function generateBrassage1_v2063(){
  if(!tournamentAdminAvailable_v2063())return;
  tournamentMutationBusy_v2063=true;
  const panel=document.getElementById('adminPanel');
  try{
    if(!(await loadData()))throw new Error('Données serveur indisponibles.');
    const invalid=validateFormat_v2059(settings);if(invalid)throw new Error(invalid);
    const list=registeredTeams_v2060();
    if(list.length!==registeredCount_v2060()||list.some(t=>!String(t.name||'').trim()||!String(t.level||'').trim()))throw new Error('Enregistre ou importe toutes les équipes et leurs niveaux avant de générer le Brassage 1.');
    const started=matches.some(matchStarted_v2059);
    const rows=generateBrassage1Rows();
    if(!rows.length||!validatePhaseStructure_v2059(rows))throw new Error('Poules incohérentes : vérifie notamment les noms des équipes.');
    if(!confirm(started?
      `⚠️ Recommencer au Brassage 1 ? Tous les matchs et résultats existants seront supprimés (fais une sauvegarde avant). ${rows.length} matchs B1 seront créés ; les équipes, niveaux et pointages seront conservés.`:
      `Générer le Brassage 1 ? ${rows.length} matchs seront créés. Le planning non commencé sera remplacé. Les équipes, niveaux et pointages sont conservés.`))return;
    if(panel)panel.inert=true;
    tournamentMessage_v2063('Génération du Brassage 1 en cours…');
    const rpc=await client.rpc('reset_tournament_matches');
    if(rpc.error)throw new Error('Suppression des anciens matchs : '+rpc.error.message);
    if(await tournamentCount_v2063('matches')!==0)throw new Error('Des matchs restent en base. Aucun nouveau match généré.');
    const ins=await client.from('matches').insert(rows);
    if(ins.error)throw new Error('Création du Brassage 1 : '+ins.error.message);
    if(!(await loadData())||matches.length!==rows.length||matches.some(m=>m.phase!=='Brassage 1'))throw new Error('Génération non confirmée : actualise le tournoi.');
    clearTournamentRuntime_v2063(false);
    tournamentMessage_v2063(`Brassage 1 généré ✅ ${rows.length} matchs.`);
  }catch(e){tournamentMessage_v2063('Génération interrompue : '+e.message);alert(e.message);}
  finally{if(panel)panel.inert=false;tournamentMutationBusy_v2063=false;}
}
resetScores = async function(){
  if(!tournamentAdminAvailable_v2063())return;
  tournamentMutationBusy_v2063=true;
  const panel=document.getElementById('adminPanel');
  try{
    if(!(await loadData()))throw new Error('Données serveur indisponibles.');
    const teamCount=await tournamentCount_v2063('teams'),matchCount=await tournamentCount_v2063('matches');
    if(!confirm(`⚠️ RESET INTÉGRAL DU TOURNOI ?\n\n${teamCount} équipes et ${matchCount} matchs (archives comprises) seront supprimés définitivement : noms, niveaux, présences, absences, arbitrages, codes, scores, classements et sessions.\n\nAucun Brassage ne sera généré. La configuration (nombre prévu d’équipes, terrains, horaires et règles) sera conservée. Fais une sauvegarde au préalable.`))return;
    const code=prompt('Saisis la clé privée de reset V20.63 (fournie dans la migration SQL).','');
    if(code===null)return;
    if(!/^[a-f0-9]{64}$/.test(code.trim()))throw new Error('Clé de reset invalide (64 caractères hexadécimaux attendus).');
    if(panel)panel.inert=true;
    tournamentMessage_v2063('Reset intégral en cours…');
    const r=await client.rpc('csm_reset_tournament_v2063',{p_code:code.trim(),p_expected_teams:teamCount,p_expected_matches:matchCount});
    if(r.error)throw new Error(r.error.code==='PGRST202'||r.error.code==='42883'?'Migration SQL V20.63 non installée. Aucune suppression effectuée.':r.error.message);
    if(r.data?.reset!==true||r.data?.teams_remaining!==0||r.data?.matches_remaining!==0)throw new Error('Le serveur n’a pas confirmé le reset.');
    // Ne jamais afficher un succès sur la seule foi de la suppression demandée.
    const [remainingTeams,remainingMatches]=await Promise.all([tournamentCount_v2063('teams'),tournamentCount_v2063('matches')]);
    if(remainingTeams!==0||remainingMatches!==0)throw new Error('Des lignes restent en base ou ont été recréées : actualise et contrôle le tournoi.');
    if(!(await loadData())||teams.length||matches.length)throw new Error('Reset serveur confirmé mais actualisation incomplète. Recharge la page.');
    clearTournamentRuntime_v2063();
    renderAll();renderScoreSection();
    tournamentMessage_v2063('Reset intégral réussi ✅ 0 équipe · 0 match. Importe les inscriptions, puis génère le Brassage 1.');
  }catch(e){tournamentMessage_v2063('Reset non confirmé : '+e.message);alert(e.message);}
  finally{if(panel)panel.inert=false;tournamentMutationBusy_v2063=false;}
};

console.log(window.CSM_BUILD);


/* v20.16 - stabilisation complète après v20: fonctions intactes + admin clean + codes arbitres + badges arbitres retirés */
(function(){
  window.CSM_BUILD = 'v20.16-stable-admin-codes-2026-05-29';
  if (typeof BUILD_V20 === 'undefined') window.BUILD_V20 = window.CSM_BUILD;

  // Le bloc Actions rapides Admin était doublonné : on le neutralise définitivement.
  window.ensureAdminPriorityTools = function(){ return; };
  try { if (typeof ensureAdminPriorityTools !== 'undefined') ensureAdminPriorityTools = window.ensureAdminPriorityTools; } catch(e) {}

  // Affichage texte seul pour les arbitres : jamais de badge REG/DEP/LOISIR/NAT.
  window.stripTeamLevelBadgeFromHtml = function(value){
    let v = String(value || '');
    v = v.replace(/\s*<span[^>]*class=["'][^"']*team-level-badge[^"']*["'][^>]*>.*?<\/span>/gi, '');
    v = v.replace(/\s*<span[^>]*>\s*(REG|RÉG|DEP|DÉP|LOISIR|NAT)\s*<\/span>/gi, '');
    v = v.replace(/\s*[\[(]?\s*(REG|RÉG|DEP|DÉP|LOISIR|NAT)\s*[\])]\s*$/i, '');
    return v.trim();
  };
  window.teamPlainDisplay = function(name){
    const clean = window.stripTeamLevelBadgeFromHtml(name);
    if (typeof escapeHtml === 'function') return escapeHtml(clean);
    return String(clean || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
  };
  try { if (typeof teamPlainDisplay !== 'undefined') teamPlainDisplay = window.teamPlainDisplay; } catch(e) {}

  function renderCodesAdminStable(){
    const codesDiv = document.getElementById('codesAdmin');
    if (!codesDiv) return;
    if (!adminUnlocked) { codesDiv.innerHTML = '<div class="card">Déverrouille l’admin pour voir les codes arbitres.</div>'; return; }
    const list = (typeof activeTeams === 'function' ? activeTeams() : (teams || [])).slice();
    if(!list.length){codesDiv.innerHTML='<div class="card">Aucune équipe enregistrée. Aucun code arbitre.</div>';return;}
    const codeMap = typeof buildTeamRefCodeMap === 'function' ? buildTeamRefCodeMap(false) : {};
    const refCountByPhase = { 'Brassage 1': {}, 'Brassage 2': {} };
    ['Brassage 1','Brassage 2'].forEach(function(phase){
      list.forEach(function(t){ refCountByPhase[phase][t.name] = 0; });
      (matches || []).filter(function(m){ return m.phase === phase && m.referee_team; }).forEach(function(m){
        refCountByPhase[phase][m.referee_team] = (refCountByPhase[phase][m.referee_team] || 0) + 1;
      });
    });
    codesDiv.innerHTML = '<h3>Codes arbitres par équipe</h3>' +
      '<p class="small">Codes fixes par équipe. Les niveaux ne sont pas affichés ici volontairement.</p>' +
      '<table><tr><th>Équipe</th><th>Code arbitre</th><th>B1</th><th>B2</th></tr>' +
      list.map(function(t){
        const name = t.name || '';
        const code = codeMap[name] || (typeof defaultTeamCode === 'function' ? defaultTeamCode(t) : String(t.id || '').padStart(4,'0'));
        return '<tr><td>' + window.teamPlainDisplay(name) + '</td><td><input class="code-input" data-ref-code-team="' + escapeAttr(name) + '" value="' + escapeAttr(code) + '" inputmode="numeric" maxlength="4" placeholder="auto" /></td><td>' + (refCountByPhase['Brassage 1'][name] || 0) + '</td><td>' + (refCountByPhase['Brassage 2'][name] || 0) + '</td></tr>';
      }).join('') + '</table>' +
      '<button onclick="saveRefCodes()">Sauvegarder codes arbitres</button>' +
      '<button onclick="rebalanceRefereesForBrassages()">Rééquilibrer arbitres brassages</button>';
  }
  window.renderCodesAdminStable = renderCodesAdminStable;

  // Patch renderAdmin : on conserve la version v20.7 complète, on ajoute juste les codes et on enlève le doublon Actions rapides.
  const previousRenderAdmin = (typeof renderAdmin === 'function') ? renderAdmin : null;
  window.renderAdmin = renderAdmin = function(){
    if (previousRenderAdmin) previousRenderAdmin();
    try { renderCodesAdminStable(); } catch(e) { console.error('codes arbitres render', e); }
    try { document.querySelectorAll('.admin-priority-tools,.admin-quick-tools,.quick-admin-tools').forEach(function(el){ el.remove(); }); } catch(e) {}
  };

  // Patch léger pour les rendus publics restants : retire visuellement les badges qui seraient dans une zone arbitre.
  const css = document.createElement('style');
  css.textContent = '.public-callout em .team-level-badge,.launch-referee .team-level-badge,.public-ref .team-level-badge,.locked-box .team-level-badge,.admin-correction-sub .team-level-badge,td:nth-child(6) .team-level-badge{display:none!important;}';
  document.head.appendChild(css);

  console.log(window.CSM_BUILD);
})();

/* v20.17 - Fix définitif classement %V / ratio
   Le patch v19.18 avait réassigné poolStats avec l'ancien système score/diff.
   On force ici la version ratio en fin de fichier pour écraser tous les anciens overrides.
*/
(function(){
  function statEmptyV2017(){
    return { mj:0, v:0, d:0, pm:0, pe:0, diff:0, winPct:0, ratio:0, score:0 };
  }
  function finalizeStatsV2017(s){
    s.winPct = s.mj ? s.v / s.mj : 0;
    s.ratio = s.pe > 0 ? s.pm / s.pe : (s.pm > 0 ? 999 : 0);
    s.score = Math.round(s.winPct * 1000000) + Math.round(s.ratio * 1000) + s.pm;
    return s;
  }
  function completedMatchV2017(m){
    return m && m.status === 'done' && m.score_a !== null && m.score_a !== undefined && m.score_b !== null && m.score_b !== undefined;
  }
  window.fmtRatio = function(v){
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : '0.00';
  };
  window.poolStats = poolStats = function(phase, pool) {
    const teamNames = new Set();
    matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
      if (m.team_a && m.team_a !== 'À définir') teamNames.add(m.team_a);
      if (m.team_b && m.team_b !== 'À définir') teamNames.add(m.team_b);
    });
    const stats = {};
    [...teamNames].forEach(name => stats[name] = statEmptyV2017());
    matches.filter(m => m.phase === phase && m.pool === pool).forEach(m => {
      if (!completedMatchV2017(m)) return;
      if (!stats[m.team_a] || !stats[m.team_b]) return;
      const a = Number(m.score_a);
      const b = Number(m.score_b);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      stats[m.team_a].mj++; stats[m.team_b].mj++;
      stats[m.team_a].pm += a; stats[m.team_a].pe += b; stats[m.team_a].diff += a - b;
      stats[m.team_b].pm += b; stats[m.team_b].pe += a; stats[m.team_b].diff += b - a;
      if (a > b) { stats[m.team_a].v++; stats[m.team_b].d++; }
      else if (b > a) { stats[m.team_b].v++; stats[m.team_a].d++; }
    });
    Object.values(stats).forEach(finalizeStatsV2017);
    return Object.entries(stats).sort((a,b) => {
      const sa = a[1] || statEmptyV2017();
      const sb = b[1] || statEmptyV2017();
      return (sb.winPct - sa.winPct) || (sb.ratio - sa.ratio) || (sb.pm - sa.pm) || (sb.diff - sa.diff) || String(a[0]).localeCompare(String(b[0]));
    });
  };
  window.aggregatePhaseStats = aggregatePhaseStats = function(phase) {
    const stats = {};
    activeTeams().forEach(t => stats[t.name] = statEmptyV2017());
    matches.filter(m => m.phase === phase).forEach(m => {
      if (!completedMatchV2017(m)) return;
      if (!stats[m.team_a]) stats[m.team_a] = statEmptyV2017();
      if (!stats[m.team_b]) stats[m.team_b] = statEmptyV2017();
      const a = Number(m.score_a);
      const b = Number(m.score_b);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      stats[m.team_a].mj++; stats[m.team_b].mj++;
      stats[m.team_a].pm += a; stats[m.team_a].pe += b; stats[m.team_a].diff += a - b;
      stats[m.team_b].pm += b; stats[m.team_b].pe += a; stats[m.team_b].diff += b - a;
      if (a > b) { stats[m.team_a].v++; stats[m.team_b].d++; }
      else if (b > a) { stats[m.team_b].v++; stats[m.team_a].d++; }
    });
    Object.values(stats).forEach(finalizeStatsV2017);
    return stats;
  };
  window.CSM_BUILD = 'v20.17-classement-ratio-fix';
})();

/* v20.19 - Fix génération Brassage 2 adaptative 22-26 équipes
   Un ancien handler B2 attendait encore 36 matchs. On force ici le handler final.
*/
(function(){
  window.CSM_BUILD = 'v20.20-fix-tri-tableaux-arrondi';

  function expectedB1MatchCount_v2018(){
    const teamCount = (typeof getTournamentTeamCount === 'function') ? getTournamentTeamCount() : (teams || []).length;
    const courtCount = Number(settings && settings.courts_count) || 6;
    const sizes = (typeof poolSizesForCount === 'function') ? poolSizesForCount(teamCount, courtCount) : [4,4,4,4,4,4];
    return (typeof expectedRoundRobinMatchesForSizes === 'function')
      ? expectedRoundRobinMatchesForSizes(sizes)
      : sizes.reduce((sum, s) => sum + (s * (s - 1)) / 2, 0);
  }

  function completedMatch_v2018(m){
    return m && m.status === 'done' && m.score_a !== null && m.score_a !== undefined && m.score_b !== null && m.score_b !== undefined;
  }

  window.generateBrassage2 = generateBrassage2 = async function(){
    if (!adminUnlocked) return;
    const adminMsg = document.getElementById('adminMsg');
    try {
      const expected = expectedB1MatchCount_v2018();
      const b1Matches = (matches || []).filter(m => m.phase === 'Brassage 1');
      if (b1Matches.length !== expected) {
        if (adminMsg) adminMsg.innerText = `Impossible : il faut ${expected} matchs en Brassage 1, trouvés ${b1Matches.length}.`;
        return;
      }
      const unfinished = b1Matches.filter(m => !completedMatch_v2018(m));
      if (unfinished.length) {
        if (adminMsg) adminMsg.innerText = `Impossible : ${unfinished.length} match(s) de Brassage 1 ne sont pas terminés.`;
        return;
      }
      if (!confirm('Générer le Brassage 2 en serpentin ?\n\nLes matchs Brassage 2 existants seront supprimés puis recréés.')) return;

      const ranking = (typeof phaseGlobalRanking === 'function') ? phaseGlobalRanking('Brassage 1') : [];
      const teamCount = (typeof getTournamentTeamCount === 'function') ? getTournamentTeamCount() : ranking.length;
      const courtCount = Number(settings && settings.courts_count) || 6;
      const sizes = (typeof poolSizesForCount === 'function') ? poolSizesForCount(teamCount, courtCount) : [4,4,4,4,4,4];
      const pools = (typeof serpentinePoolsFromRanking === 'function')
        ? serpentinePoolsFromRanking(ranking, sizes)
        : [];
      const startB2 = (typeof getBrassage2StartTime === 'function') ? getBrassage2StartTime() : (settings && settings.start_time) || '09:30';
      const poolNames = 'GHIJKLMNOPQRSTUVWXYZ'.split('');
      let rows = [];
      pools.forEach((poolTeams, idx) => {
        rows.push(...generateRoundRobinRows('Brassage 2', poolNames[idx] || String(idx + 1), idx + 1, poolTeams, startB2));
      });
      if (typeof assignBalancedRefsInPools === 'function' && typeof previousRefCounts === 'function') {
        rows = assignBalancedRefsInPools(rows, previousRefCounts('Brassage 1'));
      }
      if (typeof withAccessCodes === 'function') {
        rows = withAccessCodes(rows, ((matches || []).filter(m => m.phase === 'Brassage 1').length || 0) + 1);
      }

      if (adminMsg) adminMsg.innerText = 'Nettoyage ancien Brassage 2...';
      const del = await client.from('matches').delete().eq('phase', 'Brassage 2');
      if (del.error) throw new Error('suppression ancien Brassage 2 : ' + del.error.message);

      const ins = await client.from('matches').insert(rows);
      if (ins.error) throw new Error('création Brassage 2 : ' + ins.error.message);
      if (adminMsg) adminMsg.innerText = `Brassage 2 généré ✅ Serpentin B1, ${rows.length} matchs créés.`;
      await loadData();
    } catch(e) {
      if (adminMsg) adminMsg.innerText = 'Impossible de générer Brassage 2 : ' + e.message;
      alert('Impossible de générer Brassage 2 : ' + e.message);
    }
  };

  // Sécurise aussi le bouton tableaux : il attend le nombre de matchs B2 réel, pas 36.
  const previousGenerateBrackets_v2018 = (typeof generateBrackets === 'function') ? generateBrackets : null;
  window.generateBrackets = generateBrackets = async function(){
    if (!adminUnlocked) return;
    const adminMsg = document.getElementById('adminMsg');
    const expected = expectedB1MatchCount_v2018();
    const b2Matches = (matches || []).filter(m => m.phase === 'Brassage 2');
    if (b2Matches.length !== expected) {
      if (adminMsg) adminMsg.innerText = `Impossible : il faut ${expected} matchs en Brassage 2, trouvés ${b2Matches.length}.`;
      return;
    }
    const unfinished = b2Matches.filter(m => !completedMatch_v2018(m));
    if (unfinished.length) {
      if (adminMsg) adminMsg.innerText = `Impossible : ${unfinished.length} match(s) de Brassage 2 ne sont pas terminés.`;
      return;
    }
    // On garde la génération v20 existante si elle existe : elle sait créer principal + consolante adaptatifs.
    if (previousGenerateBrackets_v2018) return previousGenerateBrackets_v2018();
  };

  console.log(window.CSM_BUILD);
})();

/* v20.21 - Fix doublons Brassage 2 / génération tableaux adaptative
   - Ne bloque plus si B2 a été généré deux fois : on déduplique les matchs par poule + ordre.
   - Le classement B1/B2 ignore les doublons.
   - La génération des tableaux utilise directement le classement global dédupliqué, sans repasser par un ancien handler qui attendait 36 matchs.
*/
(function(){
  window.CSM_BUILD = 'v20.21-b2-dedup-tableaux-adaptatifs';

  function expectedAdaptiveMatchCount_v2021(){
    const teamCount = (typeof getTournamentTeamCount === 'function') ? getTournamentTeamCount() : ((teams || []).length || 24);
    const courtCount = Number(settings && settings.courts_count) || 6;
    const sizes = (typeof poolSizesForCount === 'function') ? poolSizesForCount(teamCount, courtCount) : [4,4,4,4,4,4];
    return sizes.reduce((sum, s) => sum + (Number(s) * (Number(s) - 1)) / 2, 0);
  }

  function isCompleted_v2021(m){
    return !!m && m.status === 'done' && m.score_a !== null && m.score_a !== undefined && m.score_b !== null && m.score_b !== undefined;
  }

  function matchKey_v2021(m){
    const a = String(m.team_a || '').trim();
    const b = String(m.team_b || '').trim();
    const pair = [a,b].sort().join('||');
    return [m.phase || '', m.pool || '', m.round || '', m.match_order || '', pair].join('##');
  }

  function betterDuplicate_v2021(current, candidate){
    if (!current) return candidate;
    const cDone = isCompleted_v2021(current);
    const nDone = isCompleted_v2021(candidate);
    if (nDone && !cDone) return candidate;
    if (!nDone && cDone) return current;
    return (Number(candidate.id || 0) > Number(current.id || 0)) ? candidate : current;
  }

  window.uniquePhaseMatches = function uniquePhaseMatches(phase){
    const map = new Map();
    (matches || []).filter(m => m.phase === phase).forEach(m => {
      const key = matchKey_v2021(m);
      map.set(key, betterDuplicate_v2021(map.get(key), m));
    });
    return Array.from(map.values()).sort((a,b) =>
      String(a.pool || '').localeCompare(String(b.pool || '')) ||
      (Number(a.match_order || 0) - Number(b.match_order || 0)) ||
      (Number(a.id || 0) - Number(b.id || 0))
    );
  };

  window.aggregatePhaseStats = aggregatePhaseStats = function(phase){
    const empty = (typeof statEmptyV2017 === 'function') ? statEmptyV2017 : (typeof statEmpty === 'function' ? statEmpty : () => ({ mj:0,v:0,d:0,pm:0,pe:0,diff:0,winPct:0,ratio:0 }));
    const finalize = (typeof finalizeStatsV2017 === 'function') ? finalizeStatsV2017 : (typeof finalizeStats === 'function' ? finalizeStats : (s => { s.winPct = s.mj ? s.v / s.mj : 0; s.ratio = s.pe ? s.pm / s.pe : (s.pm ? 999 : 0); }));
    const stats = {};
    (typeof activeTeams === 'function' ? activeTeams() : (teams || [])).forEach(t => stats[t.name] = empty());
    (window.uniquePhaseMatches ? window.uniquePhaseMatches(phase) : (matches || []).filter(m => m.phase === phase)).forEach(m => {
      if (!isCompleted_v2021(m)) return;
      if (!stats[m.team_a]) stats[m.team_a] = empty();
      if (!stats[m.team_b]) stats[m.team_b] = empty();
      const a = Number(m.score_a), b = Number(m.score_b);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      stats[m.team_a].mj++; stats[m.team_b].mj++;
      stats[m.team_a].pm += a; stats[m.team_a].pe += b; stats[m.team_a].diff += a - b;
      stats[m.team_b].pm += b; stats[m.team_b].pe += a; stats[m.team_b].diff += b - a;
      if (a > b) { stats[m.team_a].v++; stats[m.team_b].d++; }
      else if (b > a) { stats[m.team_b].v++; stats[m.team_a].d++; }
    });
    Object.values(stats).forEach(finalize);
    return stats;
  };

  window.phaseGlobalRanking = phaseGlobalRanking = function(phase){
    const stats = aggregatePhaseStats(phase);
    return Object.entries(stats).map(([name,s]) => ({ name, ...s })).sort((a,b)=>
      (Number(b.winPct || 0)-Number(a.winPct || 0)) ||
      (Number(b.ratio || 0)-Number(a.ratio || 0)) ||
      (Number(b.pm || 0)-Number(a.pm || 0)) ||
      (Number(b.diff || 0)-Number(a.diff || 0)) ||
      ((typeof teamNumberFromName === 'function' ? teamNumberFromName(a.name) : 0) - (typeof teamNumberFromName === 'function' ? teamNumberFromName(b.name) : 0)) ||
      String(a.name).localeCompare(String(b.name))
    );
  };

  window.globalRanking = globalRanking = function(){
    const b2 = aggregatePhaseStats('Brassage 2');
    const b1 = aggregatePhaseStats('Brassage 1');
    const active = (typeof activeTeams === 'function' ? activeTeams() : (teams || []));
    const pct = v => Math.round((Number(v) || 0) * 100);
    const rat = v => Math.round((Number(v) || 0) * 100);
    return active.map(t => ({
      name: t.name,
      b2WinPct: b2[t.name]?.winPct || 0,
      b2Ratio: b2[t.name]?.ratio || 0,
      b2Pm: b2[t.name]?.pm || 0,
      b1WinPct: b1[t.name]?.winPct || 0,
      b1Ratio: b1[t.name]?.ratio || 0,
      b1Pm: b1[t.name]?.pm || 0
    })).sort((a,b) =>
      (pct(b.b2WinPct) - pct(a.b2WinPct)) ||
      (rat(b.b2Ratio) - rat(a.b2Ratio)) ||
      (pct(b.b1WinPct) - pct(a.b1WinPct)) ||
      (rat(b.b1Ratio) - rat(a.b1Ratio)) ||
      ((Number(b.b2Pm)||0) - (Number(a.b2Pm)||0)) ||
      ((Number(b.b1Pm)||0) - (Number(a.b1Pm)||0)) ||
      ((typeof teamNumberFromName === 'function' ? teamNumberFromName(a.name) : 0) - (typeof teamNumberFromName === 'function' ? teamNumberFromName(b.name) : 0)) ||
      String(a.name).localeCompare(String(b.name))
    );
  };

  window.generateBrackets = generateBrackets = async function(){
    if (!adminUnlocked) return;
    const adminMsg = document.getElementById('adminMsg');
    try {
      const expected = expectedAdaptiveMatchCount_v2021();
      const rawB2 = (matches || []).filter(m => m.phase === 'Brassage 2');
      const uniqueB2 = window.uniquePhaseMatches('Brassage 2');
      if (uniqueB2.length !== expected) {
        if (adminMsg) adminMsg.innerText = `Impossible : il faut ${expected} matchs uniques en Brassage 2, trouvés ${uniqueB2.length} (${rawB2.length} lignes en base).`;
        return;
      }
      const unfinished = uniqueB2.filter(m => !isCompleted_v2021(m));
      if (unfinished.length) {
        if (adminMsg) adminMsg.innerText = `Impossible : ${unfinished.length} match(s) de Brassage 2 ne sont pas terminés.`;
        return;
      }
      if (!confirm('Générer les tableaux ? Les tableaux existants seront supprimés.')) return;
      const rows = (typeof bracketRowsFromRanking === 'function') ? bracketRowsFromRanking(globalRanking()) : [];
      const del = await client.from('matches').delete().in('phase', ['Tableau principal','Consolante','Tableaux']);
      if (del.error) throw new Error('suppression anciens tableaux : ' + del.error.message);
      const ins = await client.from('matches').insert(rows);
      if (ins.error) throw new Error('création tableaux : ' + ins.error.message);
      if (adminMsg) adminMsg.innerText = `Tableaux générés ✅ ${rows.length} matchs créés.`;
      await loadData();
    } catch(e) {
      if (adminMsg) adminMsg.innerText = 'Impossible de générer les tableaux : ' + e.message;
      alert('Impossible de générer les tableaux : ' + e.message);
    }
  };

  console.log(window.CSM_BUILD);
})();

/* v20.22 - Fix Classement tableaux: scores B1/B2 affichés correctement même avant B2 */
(function(){
  window.CSM_BUILD = 'v20.22-fix-classement-tableaux-display';

  function csmPct2022(v){ return Math.round((Number(v) || 0) * 100); }
  function csmRat2022(v){ return Math.round((Number(v) || 0) * 100); }
  function csmFmtRatio2022(v){
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : '0.00';
  }
  function csmFmtScore2022(winPct, ratio, mj){
    const games = Number(mj || 0);
    if (!games) return '-';
    return `${csmPct2022(winPct)}% · R${csmFmtRatio2022(ratio)}`;
  }

  window.globalRanking = globalRanking = function(){
    const b2 = aggregatePhaseStats('Brassage 2');
    const b1 = aggregatePhaseStats('Brassage 1');
    const active = (typeof activeTeams === 'function' ? activeTeams() : (teams || []));

    return active.map(t => {
      const s2 = b2[t.name] || {};
      const s1 = b1[t.name] || {};
      return {
        name: t.name,
        b2WinPct: Number(s2.winPct || 0),
        b2Ratio: Number(s2.ratio || 0),
        b2Pm: Number(s2.pm || 0),
        b2Mj: Number(s2.mj || 0),
        b1WinPct: Number(s1.winPct || 0),
        b1Ratio: Number(s1.ratio || 0),
        b1Pm: Number(s1.pm || 0),
        b1Mj: Number(s1.mj || 0)
      };
    }).sort((a,b) =>
      (csmPct2022(b.b2WinPct) - csmPct2022(a.b2WinPct)) ||
      (csmRat2022(b.b2Ratio) - csmRat2022(a.b2Ratio)) ||
      ((Number(b.b2Pm)||0) - (Number(a.b2Pm)||0)) ||
      (csmPct2022(b.b1WinPct) - csmPct2022(a.b1WinPct)) ||
      (csmRat2022(b.b1Ratio) - csmRat2022(a.b1Ratio)) ||
      ((Number(b.b1Pm)||0) - (Number(a.b1Pm)||0)) ||
      ((typeof teamNumberFromName === 'function' ? teamNumberFromName(a.name) : 0) - (typeof teamNumberFromName === 'function' ? teamNumberFromName(b.name) : 0)) ||
      String(a.name).localeCompare(String(b.name))
    ).map((r,idx) => ({
      ...r,
      rank: idx + 1,
      b2Score: csmFmtScore2022(r.b2WinPct, r.b2Ratio, r.b2Mj),
      b1Score: csmFmtScore2022(r.b1WinPct, r.b1Ratio, r.b1Mj)
    }));
  };

  console.log(window.CSM_BUILD);
})();

/* v20.23 - Fix définitif doublons Brassage 2 avant génération tableaux
   Problème: si B2 est généré deux fois avec des répartitions différentes, la déduplication par paire ne suffit pas.
   Solution: pour Brassage 2, l'application ne garde que la DERNIÈRE génération complète (derniers IDs), puis ignore l'ancien B2.
*/
(function(){
  window.CSM_BUILD = 'v20.23-fix-doublons-b2-derniere-generation';

  function expectedCountV2023(){
    try {
      if (typeof expectedAdaptiveMatchCount_v2021 === 'function') return expectedAdaptiveMatchCount_v2021();
      if (typeof expectedBrassageMatches === 'function') return expectedBrassageMatches();
      if (typeof expectedB1MatchCount_v2018 === 'function') return expectedB1MatchCount_v2018();
    } catch(e) {}
    const teamCount = (typeof getTournamentTeamCount === 'function') ? Number(getTournamentTeamCount()) : ((teams || []).length || 24);
    const courtCount = Number(settings && settings.courts_count) || 6;
    const sizes = (typeof poolSizesForCount === 'function') ? poolSizesForCount(teamCount, courtCount) : [4,4,4,4,4,4];
    return sizes.reduce((sum, s) => sum + (Number(s) * (Number(s) - 1)) / 2, 0);
  }

  function completedV2023(m){
    return !!m && m.status === 'done' && m.score_a !== null && m.score_a !== undefined && m.score_b !== null && m.score_b !== undefined;
  }

  function sortPhaseRowsV2023(list){
    return [...list].sort((a,b) =>
      String(a.pool || '').localeCompare(String(b.pool || '')) ||
      (Number(a.match_order || 0) - Number(b.match_order || 0)) ||
      (Number(a.scheduled_time ? String(a.scheduled_time).replace(':','') : 0) - Number(b.scheduled_time ? String(b.scheduled_time).replace(':','') : 0)) ||
      (Number(a.id || 0) - Number(b.id || 0))
    );
  }

  function latestGenerationRowsV2023(phase){
    const raw = (matches || []).filter(m => m.phase === phase);
    if (phase !== 'Brassage 2') return sortPhaseRowsV2023(raw);

    const expected = expectedCountV2023();
    if (raw.length <= expected) return sortPhaseRowsV2023(raw);

    // Cas fréquent : 72/80 lignes après double génération. On prend le dernier lot complet par ID.
    const latest = [...raw]
      .sort((a,b) => Number(b.id || 0) - Number(a.id || 0))
      .slice(0, expected);
    return sortPhaseRowsV2023(latest);
  }

  window.uniquePhaseMatches = function uniquePhaseMatches(phase){
    return latestGenerationRowsV2023(phase);
  };

  window.aggregatePhaseStats = aggregatePhaseStats = function(phase){
    const makeEmpty = () => ({ mj:0, v:0, d:0, pm:0, pe:0, diff:0, winPct:0, ratio:0 });
    const stats = {};
    (typeof activeTeams === 'function' ? activeTeams() : (teams || [])).forEach(t => stats[t.name] = makeEmpty());

    latestGenerationRowsV2023(phase).forEach(m => {
      if (!completedV2023(m)) return;
      if (!stats[m.team_a]) stats[m.team_a] = makeEmpty();
      if (!stats[m.team_b]) stats[m.team_b] = makeEmpty();
      const a = Number(m.score_a), b = Number(m.score_b);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      stats[m.team_a].mj++; stats[m.team_b].mj++;
      stats[m.team_a].pm += a; stats[m.team_a].pe += b; stats[m.team_a].diff += a - b;
      stats[m.team_b].pm += b; stats[m.team_b].pe += a; stats[m.team_b].diff += b - a;
      if (a > b) { stats[m.team_a].v++; stats[m.team_b].d++; }
      else if (b > a) { stats[m.team_b].v++; stats[m.team_a].d++; }
    });

    Object.values(stats).forEach(s => {
      s.winPct = s.mj ? s.v / s.mj : 0;
      s.ratio = s.pe > 0 ? s.pm / s.pe : (s.pm > 0 ? 999 : 0);
    });
    return stats;
  };

  function fmtPct(v){ return Math.round((Number(v)||0) * 100); }
  function fmtRatSort(v){ return Math.round((Number(v)||0) * 100); }
  function fmtRatio(v){ const n = Number(v); return Number.isFinite(n) ? n.toFixed(2) : '0.00'; }
  function fmtScore(wp, ratio, mj){ return Number(mj||0) ? `${fmtPct(wp)}% · R${fmtRatio(ratio)}` : '-'; }

  window.globalRanking = globalRanking = function(){
    const b2 = aggregatePhaseStats('Brassage 2');
    const b1 = aggregatePhaseStats('Brassage 1');
    const active = (typeof activeTeams === 'function' ? activeTeams() : (teams || []));
    return active.map(t => {
      const s2 = b2[t.name] || {};
      const s1 = b1[t.name] || {};
      return {
        name: t.name,
        b2WinPct: Number(s2.winPct || 0), b2Ratio: Number(s2.ratio || 0), b2Pm: Number(s2.pm || 0), b2Mj: Number(s2.mj || 0),
        b1WinPct: Number(s1.winPct || 0), b1Ratio: Number(s1.ratio || 0), b1Pm: Number(s1.pm || 0), b1Mj: Number(s1.mj || 0)
      };
    }).sort((a,b) =>
      (fmtPct(b.b2WinPct) - fmtPct(a.b2WinPct)) ||
      (fmtRatSort(b.b2Ratio) - fmtRatSort(a.b2Ratio)) ||
      (fmtPct(b.b1WinPct) - fmtPct(a.b1WinPct)) ||
      (fmtRatSort(b.b1Ratio) - fmtRatSort(a.b1Ratio)) ||
      ((Number(b.b2Pm)||0) - (Number(a.b2Pm)||0)) ||
      ((Number(b.b1Pm)||0) - (Number(a.b1Pm)||0)) ||
      ((typeof teamNumberFromName === 'function' ? teamNumberFromName(a.name) : 0) - (typeof teamNumberFromName === 'function' ? teamNumberFromName(b.name) : 0)) ||
      String(a.name).localeCompare(String(b.name))
    ).map((r,idx) => ({
      ...r,
      rank: idx + 1,
      b2Score: fmtScore(r.b2WinPct, r.b2Ratio, r.b2Mj),
      b1Score: fmtScore(r.b1WinPct, r.b1Ratio, r.b1Mj)
    }));
  };

  window.generateBrackets = generateBrackets = async function(){
    if (!adminUnlocked) return;
    const adminMsg = document.getElementById('adminMsg');
    try {
      const expected = expectedCountV2023();
      const rawB2 = (matches || []).filter(m => m.phase === 'Brassage 2');
      const b2 = latestGenerationRowsV2023('Brassage 2');
      if (b2.length !== expected) {
        if (adminMsg) adminMsg.innerText = `Impossible : il faut ${expected} matchs en Brassage 2, trouvés ${b2.length} (${rawB2.length} lignes en base).`;
        return;
      }
      const unfinished = b2.filter(m => !completedV2023(m));
      if (unfinished.length) {
        if (adminMsg) adminMsg.innerText = `Impossible : ${unfinished.length} match(s) de Brassage 2 ne sont pas terminés.`;
        return;
      }
      if (!confirm('Générer les tableaux ? Les tableaux existants seront supprimés.')) return;

      // Nettoyage optionnel de l'ancien B2 pour éviter que le problème revienne dans les écrans suivants.
      if (rawB2.length > expected) {
        const keepIds = new Set(b2.map(m => Number(m.id)));
        const deleteIds = rawB2.map(m => Number(m.id)).filter(id => id && !keepIds.has(id));
        if (deleteIds.length) {
          const delDup = await client.from('matches').delete().in('id', deleteIds);
          if (delDup.error && adminMsg) adminMsg.innerText = `Attention : doublons B2 ignorés mais non supprimés (${delDup.error.message}).`;
        }
      }

      const rows = (typeof bracketRowsFromRanking === 'function') ? bracketRowsFromRanking(globalRanking()) : [];
      const del = await client.from('matches').delete().in('phase', ['Tableau principal','Consolante','Tableaux']);
      if (del.error) throw new Error('suppression anciens tableaux : ' + del.error.message);
      const ins = await client.from('matches').insert(rows);
      if (ins.error) throw new Error('création tableaux : ' + ins.error.message);
      if (adminMsg) adminMsg.innerText = `Tableaux générés ✅ ${rows.length} matchs créés.` + (rawB2.length > expected ? ` Doublons B2 nettoyés/ignorés (${rawB2.length} → ${expected}).` : '');
      await loadData();
    } catch(e) {
      if (adminMsg) adminMsg.innerText = 'Impossible de générer les tableaux : ' + e.message;
      alert('Impossible de générer les tableaux : ' + e.message);
    }
  };

  console.log(window.CSM_BUILD);
})();

/* v20.25 - affichage tableaux complet + ordre lisible
   - On affiche tous les matchs, même avec À définir.
   - Ordre forcé : Principal 1/8 -> Quart -> Demi -> 3e place -> Finale,
     puis Consolante Barrage -> Quart -> Demi -> Finale.
*/
window.CSM_BUILD = 'v20.25-tableaux-complets-ordre';

function bracketGroupOrderKey_v2025(m) {
  const bracket = String(m && (m.bracket || m.phase) || '');
  const round = String(m && m.round || '');
  const isPrincipal = bracket.includes('Principal') || String(m && m.phase || '').includes('Tableau principal');
  const isConsolante = bracket.includes('Consolante') || String(m && m.phase || '').includes('Consolante');

  let base = 99;
  if (isPrincipal) base = 0;
  else if (isConsolante) base = 100;

  let roundRank = 50;
  if (round.includes('1/8')) roundRank = 0;
  else if (round.includes('Barrage')) roundRank = 0;
  else if (round.includes('Quart')) roundRank = 10;
  else if (round.includes('Demi')) roundRank = 20;
  else if (round.includes('3e') || round.includes('3ème') || round.includes('Petite')) roundRank = 30;
  else if (round.includes('Finale')) roundRank = 40;

  return base + roundRank;
}

function bracketGroupTitle_v2025(m) {
  const bracket = String(m && (m.bracket || m.phase) || 'Tableau');
  const round = String(m && m.round || 'Tour');
  return `${bracket} — ${round}`;
}

function renderBrackets() {
  const rankDiv = document.getElementById('globalRankingView');
  const bracketDiv = document.getElementById('bracketsView');
  if (!rankDiv || !bracketDiv) return;

  const ranking = (typeof globalRanking === 'function') ? globalRanking() : [];
  const topSeeds = ranking.slice(0,3).map((r,i) => `
    <div class="global-top-card rank-${i+1}">
      <span class="ranking-medal">${i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
      <strong>${typeof teamDisplay === 'function' ? teamDisplay(r.name) : (r.name || '')}</strong>
      <small>B2 ${r.b2Score || '-'} · B1 ${r.b1Score || '-'}</small>
    </div>
  `).join('');
  rankDiv.innerHTML = `<section class="global-ranking-card">
    <div class="ranking-phase-title"><span>Classement tableaux</span><small>Tri : B2 prioritaire, puis B1 en cas d'égalité</small></div>
    <div class="global-top3">${topSeeds}</div>
    <div class="table-scroll"><table class="ranking-table global-ranking-table">
      <tr><th>Rang</th><th>Équipe</th><th>B1</th><th>B2</th></tr>
      ${ranking.map((r,i) => `<tr class="rank-row ${i < 3 ? 'rank-highlight' : ''}"><td><span class="rank-badge">${i+1}</span></td><td class="team-cell"><b>${typeof teamDisplay === 'function' ? teamDisplay(r.name) : (r.name || '')}</b></td><td>${r.b1Score || '-'}</td><td class="score-cell">${r.b2Score || '-'}</td></tr>`).join('')}
    </table></div>
  </section>`;

  const bracketMatches = (matches || [])
    .filter(m => m.bracket || m.phase === 'Tableau principal' || m.phase === 'Consolante')
    .slice()
    .sort((a,b) =>
      bracketGroupOrderKey_v2025(a) - bracketGroupOrderKey_v2025(b) ||
      (Number(a.match_order || 0) - Number(b.match_order || 0)) ||
      (Number(a.id || 0) - Number(b.id || 0))
    );

  if (!bracketMatches.length) {
    bracketDiv.innerHTML = '<div class="card">Aucun tableau généré pour le moment.</div>';
    return;
  }

  const groups = [];
  const groupIndex = new Map();
  bracketMatches.forEach(m => {
    const key = bracketGroupTitle_v2025(m);
    if (!groupIndex.has(key)) {
      groupIndex.set(key, groups.length);
      groups.push({ title: key, order: bracketGroupOrderKey_v2025(m), list: [] });
    }
    groups[groupIndex.get(key)].list.push(m);
  });
  groups.sort((a,b) => a.order - b.order || String(a.title).localeCompare(String(b.title)));

  const displayTeam = (name) => typeof teamDisplay === 'function' ? teamDisplay(name || 'À définir') : (name || 'À définir');
  bracketDiv.innerHTML = groups.map(group => `
    <div class="bracket-title">${typeof escapeHtml === 'function' ? escapeHtml(group.title) : group.title}</div>
    ${group.list.map(m => `<div class="card">
      <span class="seed">Match ${m.match_order || '-'} · Terrain ${m.court || '-'} · ${(typeof computedScheduledTime === 'function' && computedScheduledTime(m)) || 'Horaire à définir'}</span><br>
      <b>${displayTeam(m.team_a)}</b> vs <b>${displayTeam(m.team_b)}</b><br>
      Gagnant : ${m.winner ? displayTeam(m.winner) : '-'} · ${(typeof statusText === 'function' ? statusText(m) : (m.status || ''))}
    </div>`).join('')}
  `).join('');
}

/* v20.26 - ordre tableaux robuste tous formats (23/24/25/26 équipes)
   Affiche tous les matchs générés, même avec À définir, mais force l'ordre métier :
   Principal : 1/8 -> Quart -> Demi -> 3e place -> Finale
   Consolante : Barrage -> Quart -> Demi -> Finale
*/
window.CSM_BUILD = 'v20.27-consolante-7-demies-fix';

function normalizeText_v2026(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function bracketNameRank_v2026(m) {
  const s = normalizeText_v2026((m && m.bracket) || (m && m.phase) || '');
  if (s.includes('principal') || s.includes('tableau principal')) return 0;
  if (s.includes('consolante')) return 1;
  return 9;
}

function roundRank_v2026(m) {
  const r=normalizeText_v2026(m?.round||'');
  if(r.includes('barrage')||r.includes('prelim'))return 0;
  if(r.includes('1/16')||r.includes('seizi'))return 1;
  if(r.includes('1/8')||r.includes('huit'))return 2;
  if(r.includes('quart'))return 3;
  if(r.includes('demi'))return 4;
  if(r.includes('3e')||r.includes('3eme')||r.includes('troisieme')||r.includes('petite'))return 5;
  if(r.includes('final'))return 6;
  return 50;
}
function bracketGroupTitle_v2026(m) {
  const bRank = bracketNameRank_v2026(m);
  const bracket = bRank === 0 ? 'Principal' : (bRank === 1 ? 'Consolante' : String((m && (m.bracket || m.phase)) || 'Tableau'));
  const round = String((m && m.round) || 'Tour');
  return `${bracket} — ${round}`;
}

function renderBrackets() {
  const rankDiv = document.getElementById('globalRankingView');
  const bracketDiv = document.getElementById('bracketsView');
  if (!rankDiv || !bracketDiv) return;

  if(!matches.length){rankDiv.innerHTML='<div class="card">Aucun classement disponible.</div>';bracketDiv.innerHTML='<div class="card">Aucun tableau généré pour le moment.</div>';return;}
  const ranking = (typeof globalRanking === 'function') ? globalRanking() : [];
  const td = teamHistoryLink_v2029;
  const esc = (v) => (typeof escapeHtml === 'function') ? escapeHtml(v) : String(v || '');
  const st = (m) => (typeof statusText === 'function') ? statusText(m) : String((m && m.status) || '');
  const sched = (m) => (typeof computedScheduledTime === 'function' && computedScheduledTime(m)) || 'Horaire à définir';

  const topSeeds = ranking.slice(0,3).map((r,i) => `
    <div class="global-top-card rank-${i+1}">
      <span class="ranking-medal">${i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
      <strong>${td(r.name)}</strong>
      <small>B2 ${r.b2Score || '-'} · B1 ${r.b1Score || '-'}</small>
    </div>
  `).join('');

  rankDiv.innerHTML = `<section class="global-ranking-card">
    <div class="ranking-phase-title"><span>Classement tableaux</span><small>Tri : B2 prioritaire, puis B1 en cas d'égalité</small></div>
    <p class="team-history-hint">Clique sur une équipe pour consulter son historique de matchs.</p>
    <div class="global-top3">${topSeeds}</div>
    <div class="table-scroll"><table class="ranking-table global-ranking-table">
      <tr><th>Rang</th><th>Équipe</th><th>B1</th><th>B2</th></tr>
      ${ranking.map((r,i) => `<tr class="rank-row ${i < 3 ? 'rank-highlight' : ''}"><td><span class="rank-badge">${i+1}</span></td><td class="team-cell"><b>${td(r.name)}</b></td><td>${r.b1Score || '-'}</td><td class="score-cell">${r.b2Score || '-'}</td></tr>`).join('')}
    </table></div>
  </section>`;

  const bracketMatches = (matches || [])
    .filter(m => m && (m.bracket || m.phase === 'Tableau principal' || m.phase === 'Consolante'))
    .slice()
    .sort((a,b) =>
      bracketNameRank_v2026(a) - bracketNameRank_v2026(b) ||
      roundRank_v2026(a) - roundRank_v2026(b) ||
      Number(a.match_order || 0) - Number(b.match_order || 0) ||
      Number(a.id || 0) - Number(b.id || 0)
    );

  refreshTeamHistory_v2029();
  if (!bracketMatches.length) {
    bracketDiv.innerHTML = '<div class="card">Aucun tableau généré pour le moment.</div>';
    return;
  }

  const groups = [];
  const groupIndex = new Map();
  bracketMatches.forEach(m => {
    const key = bracketGroupTitle_v2026(m);
    if (!groupIndex.has(key)) {
      groupIndex.set(key, groups.length);
      groups.push({
        title: key,
        bRank: bracketNameRank_v2026(m),
        rRank: roundRank_v2026(m),
        list: []
      });
    }
    groups[groupIndex.get(key)].list.push(m);
  });

  groups.sort((a,b) => a.bRank - b.bRank || a.rRank - b.rRank || String(a.title).localeCompare(String(b.title)));

  bracketDiv.innerHTML = groups.map(group => `
    <div class="bracket-title">${esc(group.title)}</div>
    ${group.list.map(m => `<div class="card">
      <span class="seed">Match ${m.match_order || '-'} · Terrain ${m.court || '-'} · ${sched(m)}</span><br>
      <b>${td(m.team_a)}</b> vs <b>${td(m.team_b)}</b><br>
      Gagnant : ${m.winner ? td(m.winner) : '-'} · ${st(m)}
    </div>`).join('')}
  `).join('');
}

/* v20.28 - Pointage des arrivées, indépendant des phases et des scores. */
(function () {
  const pending = new Map();
  let resetting = false;
  let revision = 0;
  let refreshing = false;
  let message = '';
  let messageError = false;
  const getRows = () => [...document.querySelectorAll('#teamsAdmin .team-edit-level')];
  const getTeam = id => (teams || []).find(t => String(t.id) === String(id));
  const hasArrival = t => t && typeof t.arrived === 'boolean';

  function setMessage(text, error = false) {
    message = text;
    messageError = error;
    const el = document.getElementById('arrivalStatus');
    if (el) {
      el.textContent = text;
      el.classList.toggle('arrival-error', error);
    }
  }

  function paintArrivals() {
    const rows = getRows();
    let present = 0, absent = 0, unregistered = 0, unavailable = 0;
    rows.forEach(row => {
      const checkbox = row.querySelector('[data-arrival-id]');
      if (!checkbox) return;
      const id = checkbox.dataset.arrivalId;
      const team = id ? getTeam(id) : null;
      const available = !!id && hasArrival(team);
      const busy = pending.has(id);
      if (!id) unregistered++;
      else if (!available) unavailable++;
      const excluded=team?.absent===true; if(excluded)absent++;
      const arrived = available && !excluded && (busy ? pending.get(id) : team.arrived);
      if (arrived) present++;
      checkbox.checked = !!arrived;
      checkbox.disabled = !adminUnlocked || !available || busy || resetting || excluded || absenceBusy_v2060;
      checkbox.hidden=excluded;
      row.classList.toggle('arrival-absent',excluded);
      const absenceButton=row.querySelector('[data-absence-id]');
      if(absenceButton){absenceButton.textContent=excluded?'Réintégrer':'Déclarer absente';absenceButton.disabled=!available||typeof team?.absent!=='boolean'||busy||resetting||absenceBusy_v2060||matches.some(matchStarted_v2059);}
      row.classList.toggle('arrival-present', !!arrived);
      row.classList.toggle('arrival-saving', busy);
      const label = row.querySelector('.arrival-label-text');
      label.textContent = !id ? 'À enregistrer' : !available ? 'Indisponible' : busy ? 'En cours…' : excluded ? 'Absente' : arrived ? 'Arrivée' : 'En attente';
    });
    const summary = document.getElementById('arrivalSummary');
    if (summary) summary.textContent = unavailable ? 'Pointage indisponible pour '+unavailable+' équipe(s)' : `${present} / ${rows.length-absent} participantes arrivées · ${rows.length-present-absent-unregistered} en attente · ${absent} absente(s)${unregistered ? ` · ${unregistered} à enregistrer` : ''}`;
    const progress = document.getElementById('arrivalProgress');
    if (progress) {
      progress.max = Math.max(1, rows.length-absent);
      progress.value = present;
      progress.setAttribute('aria-valuetext', `${present} équipes arrivées sur ${rows.length-absent}`);
    }
    const reset = document.getElementById('arrivalReset');
    if (reset) reset.disabled = !adminUnlocked || resetting || pending.size > 0 || !rows.length || unavailable > 0 || !(teams || []).some(t => hasArrival(t) && t.arrived);
  }

  async function saveArrival(id, value) {
    const t = getTeam(id);
    if (!adminUnlocked || !hasArrival(t) || t.absent===true || absenceBusy_v2060 || pending.has(id) || resetting) { paintArrivals(); return; }
    pending.set(id, value);
    revision++;
    paintArrivals();
    try {
      const result = await client.from('teams').update({ arrived: value }).eq('id', t.id).select('id,arrived').single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data || result.data.arrived !== value) throw new Error('Enregistrement non confirmé par la base.');
      const current = getTeam(id);
      if (current) current.arrived = result.data.arrived;
      setMessage('Pointage enregistré.');
    } catch (e) {
      setMessage('Pointage non enregistré : ' + (e.message || e), true);
    } finally {
      pending.delete(id);
      revision++;
      paintArrivals();
    }
  }

  async function resetArrivals() {
    if (!adminUnlocked || resetting || pending.size) return;
    const ids = (teams || []).filter(hasArrival).map(t => t.id);
    if (!ids.length || !confirm('Réinitialiser les présences de toutes les équipes enregistrées ?\n\nLes noms, niveaux, matchs et scores restent inchangés.')) return;
    resetting = true;
    revision++;
    paintArrivals();
    try {
      const result = await client.from('teams').update({ arrived: false }).in('id', ids).select('id,arrived');
      if (result.error) throw new Error(result.error.message);
      (result.data || []).forEach(r => { const t = getTeam(r.id); if (t) t.arrived = r.arrived; });
      if (!result.data || result.data.length !== ids.length || result.data.some(r => r.arrived !== false)) throw new Error('Réinitialisation incomplète. Vérifie les droits Supabase.');
      setMessage('Toutes les présences ont été réinitialisées.');
    } catch (e) {
      setMessage('Réinitialisation non confirmée : ' + (e.message || e), true);
    } finally {
      resetting = false;
      revision++;
      paintArrivals();
    }
  }

  async function refreshArrivals() {
    if (!adminUnlocked || currentSection !== 'admin' || refreshing || resetting || pending.size) return;
    refreshing = true;
    const startRevision = revision;
    try {
      const result = await client.from('teams').select('id,arrived');
      if (startRevision !== revision || resetting || pending.size) return;
      if (result.error) throw new Error(result.error.message);
      (result.data || []).forEach(r => { const t = getTeam(r.id); if (t) t.arrived = r.arrived; });
      paintArrivals();
    } catch (e) {
      if (startRevision === revision) setMessage('Synchronisation du pointage indisponible : ' + (e.message || e), true);
    } finally { refreshing = false; }
  }

  const previousRenderAdmin = renderAdmin;
  window.renderAdmin = renderAdmin = function () {
    previousRenderAdmin();
    if (!adminUnlocked || !settings) return;
    const list = document.getElementById('teamsAdmin');
    if (!list) return;
    const rows = getRows();
    const toolbar = document.createElement('div');
    toolbar.className = 'arrival-toolbar';
    toolbar.innerHTML = '<div class="arrival-toolbar-head"><strong id="arrivalSummary" aria-live="polite"></strong><button type="button" id="arrivalReset">Réinitialiser les présences</button></div><progress id="arrivalProgress" aria-label="Équipes arrivées" max="1" value="0"></progress><p class="small">Coche une équipe dès son arrivée. Déclare absentes uniquement les équipes qui ne participent pas. Les équipes en attente restent dans le tournoi. Absences modifiables avant le premier match. La génération du B1 conserve les statuts ; le reset intégral supprime les inscriptions.</p><p id="arrivalStatus" class="small" role="status"></p>';
    list.prepend(toolbar);
    toolbar.querySelector('#arrivalReset').addEventListener('click', resetArrivals);
    rows.forEach(row => {
      const input = row.querySelector('[data-team-real-id]');
      if (!input) return;
      const id = input.dataset.teamRealId || '';
      const label = document.createElement('label');
      label.className = 'arrival-label';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.arrivalId = id;
      checkbox.setAttribute('aria-label', 'Équipe arrivée : ' + input.value);
      checkbox.addEventListener('change', () => saveArrival(id, checkbox.checked));
      const text = document.createElement('span');
      text.className = 'arrival-label-text';
      label.append(checkbox, text);
      row.append(label);
      const absenceButton=document.createElement('button');absenceButton.type='button';absenceButton.className='absence-button';absenceButton.dataset.absenceId=id;
      absenceButton.addEventListener('click',()=>{if(!pending.size&&!resetting)void changeAbsence_v2060(id);});row.append(absenceButton);
    });
    if ((teams || []).some(t => !hasArrival(t))) {
      toolbar.querySelector('.small').textContent = 'Le pointage nécessite la colonne arrived dans Supabase (migration SQL fournie).';
    }
    setMessage(message, messageError);
    paintArrivals();
  };
  setInterval(refreshArrivals, 12000);
  window.addEventListener('focus', refreshArrivals);
  window.CSM_BUILD = 'v20.28-pointage-equipes';
})();

/* v20.31 - Historique par équipe et arbitrages depuis Tableaux et Classements. */
let teamHistoryName_v2029 = null;
let teamHistoryOrigin_v2029 = null;
function teamHistoryLink_v2029(name, plain = false) {
  const label = name || 'À définir';
  const content = plain ? teamPlainDisplay(label) : teamDisplay(label);
  if (label === 'À définir' || !name || !(teams || []).some(t => String(t.name) === String(name))) return content;
  return `<button type="button" class="team-history-link" data-history-team="${escapeHtml(name)}" aria-label="Historique des matchs de ${escapeHtml(name)}" aria-haspopup="dialog">${content}</button>`;
}
function teamHistoryRows_v2029(name, asReferee = false) {
  // Reprendre les générations B1/B2 retenues par le classement existant.
  const poolRows = ['Brassage 1','Brassage 2'].flatMap(phase => window.uniquePhaseMatches(phase));
  const finalRows = (matches || []).filter(m => m && (m.bracket || ['Tableau principal','Consolante','Tableaux'].includes(m.phase)) && m.phase !== 'Archive');
  const seen = new Set();
  const phaseRank = m => m.phase === 'Brassage 1' ? 0 : m.phase === 'Brassage 2' ? 1 : 2;
  return [...poolRows, ...finalRows].filter(m => {
    if (!m || (asReferee ? m.referee_team !== name : (m.team_a !== name && m.team_b !== name))) return false;
    if (m.id != null) { const id = String(m.id); if (seen.has(id)) return false; seen.add(id); }
    return true;
  }).sort((a,b) => phaseRank(a) - phaseRank(b) ||
    (phaseRank(a) === 2 ? roundRank_v2026(a) - roundRank_v2026(b) : 0) ||
    matchSortTimeMinutes(a) - matchSortTimeMinutes(b) || Number(a.match_order || 0) - Number(b.match_order || 0) || Number(a.id || 0) - Number(b.id || 0));
}
function teamHistoryResult_v2029(m, name) {
  const first = m.team_a === name;
  const opponent = (first ? m.team_b : m.team_a) || 'À définir';
  const a = first ? m.score_a : m.score_b;
  const b = first ? m.score_b : m.score_a;
  const done = isDoneMatch(m);
  const live = !done && isLiveMatchStatus(m);
  const validScore = a != null && b != null && a !== '' && b !== '' && Number.isFinite(Number(a)) && Number.isFinite(Number(b));
  let result = 'À jouer', type = 'pending';
  if (done) {
    if (!validScore) { result = 'Terminé'; type = 'neutral'; }
    else if (Number(a) > Number(b)) { result = 'Victoire'; type = 'win'; }
    else if (Number(a) < Number(b)) { result = 'Défaite'; type = 'loss'; }
    else { result = 'Égalité'; type = 'draw'; }
  } else if (live) { result = 'En cours'; type = 'live'; }
  return {opponent, result, type, done, live, score: (done || live) && validScore ? `${a} – ${b}` : '—'};
}
function teamHistoryRefereeLabel_v2031(m) {
  return m.referee_team ? escapeHtml(m.referee_team) : (isBracketMatch(m) ? 'Arbitrage libre' : 'À définir');
}
function teamHistoryMeta_v2031(m, includePhase = false) {
  return [includePhase ? (m.phase || m.bracket || '') : '', m.round || (m.pool ? `Poule ${m.pool}` : ''), m.court ? `Terrain ${m.court}` : '', computedScheduledTime(m) || ''].filter(Boolean).join(' · ');
}
function teamHistoryRefereeSection_v2031(name) {
  const assigned = teamHistoryRows_v2029(name, true);
  const done = assigned.filter(isDoneMatch).length;
  const remaining = assigned.length - done;
  const rows = [...assigned].sort((a,b) => Number(isDoneMatch(a)) - Number(isDoneMatch(b)) || Number(isLiveMatchStatus(b)) - Number(isLiveMatchStatus(a)) || matchSortTimeMinutes(a) - matchSortTimeMinutes(b) || Number(a.id || 0) - Number(b.id || 0));
  return `<section class="th-ref-duties" aria-label="Arbitrages de l’équipe"><div class="th-ref-heading"><h3>⚑ Mes arbitrages</h3><span>${remaining} à assurer · ${done} terminé${done > 1 ? 's' : ''}</span></div>${rows.length ? rows.map(m => {
    const finished = isDoneMatch(m), live = !finished && isLiveMatchStatus(m);
    return `<article class="th-duty-row"><div class="th-opponent"><small>${escapeHtml(teamHistoryMeta_v2031(m,true))}</small><strong>${escapeHtml(m.team_a || 'À définir')} vs ${escapeHtml(m.team_b || 'À définir')}</strong></div><span class="th-result th-${finished ? 'neutral' : live ? 'live' : 'duty'}">${finished ? 'Terminé' : live ? 'En cours' : 'À arbitrer'}</span></article>`;
  }).join('') : '<p class="th-ref-empty">Aucun arbitrage attribué à cette équipe.</p>'}</section>`;
}
/* v20.43 — Classements en lecture seule dans la popup équipe. */
function teamHistoryRanking_v2043(name) {
  const b1Rows = (matches || []).filter(m => m.phase === 'Brassage 1');
  const b2Rows = window.uniquePhaseMatches('Brassage 2');
  const global = globalRanking();
  const ranks = new Map(global.map(r => [r.name, r.rank]));
  const overall = global.find(r => r.name === name);
  const b2Stats = b2Rows.length ? aggregatePhaseStats('Brassage 2') : {};
  const hasScore = m => completedMatch(m) && m.score_a != null && m.score_b != null && Number.isFinite(Number(m.score_a)) && Number.isFinite(Number(m.score_b));
  const hasResults = [...b1Rows, ...b2Rows].some(hasScore);
  const cards = [['Brassage 1', b1Rows], ['Brassage 2', b2Rows]].flatMap(([phase, phaseRows]) => {
    const pools = [...new Set(phaseRows.filter(m => m.team_a === name || m.team_b === name).map(m => m.pool))].sort();
    return pools.map(pool => {
      const isB2 = phase === 'Brassage 2';
      const poolRows = isB2 ? standingsB2PoolRows_v2034(pool, b2Rows, b2Stats, ranks) : poolStats(phase, pool);
      const idx = poolRows.findIndex(([n]) => n === name);
      if (idx < 0) return '';
      const stats = poolRows[idx][1];
      const fixtures = phaseRows.filter(m => m.pool === pool);
      const started = fixtures.some(hasScore);
      const final = fixtures.length > 0 && fixtures.every(hasScore);
      const seeded = isB2 && hasResults;
      const showRank = started || seeded;
      const state = final ? 'Poule terminée' : started ? 'Provisoire' : seeded ? 'Ordre initial · départage B1' : 'En attente de résultats';
      return `<article class="th-ranking-card"><div class="th-ranking-label">${escapeHtml(phase)} · Poule ${escapeHtml(pool ?? '—')}</div><strong class="th-ranking-position">${showRank ? `${idx+1}<small> / ${poolRows.length}</small>` : '—'}</strong><span class="th-ranking-state">${state}</span><div class="th-ranking-metrics"><span>${Math.round(stats.winPct*100)} % V</span><span>Ratio ${fmtRatio(stats.ratio)}</span><span>${stats.mj} MJ</span></div></article>`;
    });
  }).filter(Boolean);
  if (!cards.length) return '<section class="th-ranking-section"><h3>Classements</h3><p class="th-ranking-empty">Aucune poule générée pour cette équipe.</p></section>';
  const expected = expectedBrassageMatches();
  const b2Complete = expected > 0 && b1Rows.length === expected && b2Rows.length === expected && b1Rows.every(hasScore) && b2Rows.every(hasScore);
  const general = overall ? `<article class="th-ranking-card th-ranking-global"><div class="th-ranking-label">Classement général des brassages</div><strong class="th-ranking-position">${hasResults ? `${overall.rank}<small> / ${global.length}</small>` : '—'}</strong><span class="th-ranking-state">${!hasResults ? 'En attente de résultats' : b2Complete ? 'Brassages terminés' : 'Provisoire · ordre des tableaux'}</span><div class="th-ranking-metrics"><span>B1 : ${escapeHtml(overall.b1Score || '—')}</span><span>B2 : ${escapeHtml(overall.b2Score || '—')}</span></div></article>` : '';
  return `<section class="th-ranking-section" aria-label="Classements de l’équipe"><h3>Classements de l’équipe</h3><div class="th-ranking-grid">${cards.join('')}${general}</div><p class="th-ranking-empty">Rangs selon les classements officiels de l’application, hors résultats des phases finales.</p></section>`;
}
function refreshTeamHistory_v2029() {
  const dialog = document.getElementById('teamHistoryDialog');
  if (!dialog || !dialog.open || teamHistoryName_v2029 === null) return;
  const name = teamHistoryName_v2029;
  document.getElementById('teamHistoryTitle').textContent = name;
  const rows = teamHistoryRows_v2029(name).map(m => ({m, ...teamHistoryResult_v2029(m,name)}));
  const count = key => rows.filter(r => r.type === key).length;
  const groups = new Map();
  rows.forEach(r => {
    const title = r.m.phase === 'Brassage 1' || r.m.phase === 'Brassage 2' ? r.m.phase : (r.m.phase === 'Consolante' || r.m.bracket === 'Consolante' ? 'Consolante' : 'Tableau principal');
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(r);
  });
  const body = document.getElementById('teamHistoryBody');
  const previousScroll = body.scrollTop;
  const refCodes = buildTeamRefCodeMap(false);
  const refCode = Object.prototype.hasOwnProperty.call(refCodes, name) ? refCodes[name] : '';
  const publicCode = isValidRefCode(refCode) ? `<div class="th-public-ref-code" aria-label="Code arbitre de l’équipe"><span>Code arbitre</span><strong>${escapeHtml(refCode)}</strong></div>` : '';
  body.innerHTML = publicCode + `<div class="team-history-stats">
    <div><strong>${rows.filter(r=>r.done).length}</strong><span>Joués</span></div>
    <div class="th-stat-win"><strong>${count('win')}</strong><span>Victoires</span></div>
    <div class="th-stat-loss"><strong>${count('loss')}</strong><span>Défaites</span></div>
    <div><strong>${count('draw')}</strong><span>Égalités</span></div>
  </div><p class="team-history-note">Scores affichés du point de vue de ${escapeHtml(name)}. ${count('pending')} à jouer${count('live') ? ` · ${count('live')} en cours` : ''}.</p>` +
  teamHistoryRanking_v2043(name) + teamHistoryRefereeSection_v2031(name) + (rows.length ? [...groups].map(([title,list]) => `<section class="team-history-group"><h3>${escapeHtml(title)}</h3>${list.map(r => {
    const m = r.m;
    const meta = teamHistoryMeta_v2031(m);
    return `<article class="team-history-match"><div class="th-opponent"><small>${escapeHtml(meta)}</small><strong>vs ${teamDisplay(r.opponent)}</strong><span class="th-match-ref">⚑ Arbitre : <b>${teamHistoryRefereeLabel_v2031(m)}</b></span></div><strong class="th-score">${escapeHtml(r.score)}</strong><span class="th-result th-${r.type}">${r.result}</span></article>`;
  }).join('')}</section>`).join('') : '<p class="team-history-empty">Aucun match enregistré pour cette équipe.</p>');
  body.scrollTop = previousScroll;
}
(function initTeamHistory_v2029(){
  const dialog = document.getElementById('teamHistoryDialog');
  const brackets = document.getElementById('brackets');
  const standings = document.getElementById('standings');
  if (!dialog || !brackets || !standings) return;
  let originSection = null;
  function openHistory(event) {
    const button = event.target.closest('[data-history-team]');
    if (!button) return;
    originSection = event.currentTarget;
    teamHistoryOrigin_v2029 = button;
    teamHistoryName_v2029 = button.dataset.historyTeam;
    dialog.showModal();
    refreshTeamHistory_v2029();
    document.getElementById('teamHistoryBody').scrollTop = 0;
    document.getElementById('teamHistoryClose').focus();
  }
  brackets.addEventListener('click', openHistory);
  standings.addEventListener('click', openHistory);
  document.getElementById('planning')?.addEventListener('click', openHistory);
  document.getElementById('favoriteTeamBar')?.addEventListener('click', openHistory);
  document.getElementById('teamHistoryClose').addEventListener('click', () => dialog.close());
  document.getElementById('teamHistoryCloseBottom').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    const name = teamHistoryName_v2029;
    const target = teamHistoryOrigin_v2029?.isConnected ? teamHistoryOrigin_v2029 : [...(originSection || brackets).querySelectorAll('[data-history-team]')].find(b => b.dataset.historyTeam === name);
    teamHistoryName_v2029 = null;
    teamHistoryOrigin_v2029 = null;
    originSection = null;
    if (target) target.focus({preventScroll:true});
  });
})();
/* v20.37 — Mode des brassages : temps ou plafond en points. */
function refreshBrassageConfig_v2037() {
  for(const suffix of ['', '2']){
    const el=id=>document.getElementById(id+suffix), mode=el('cfgBrassageMode'),target=el('cfgBrassageTarget');if(!mode||!target)continue;
    const points=mode.value==='points',advantage=el('cfgBrassageWinByTwo');
    target.disabled=!points;advantage.disabled=!points;el('cfgBrassageTargetRow').hidden=!points;el('cfgBrassageWinByTwoRow').hidden=!points;
    el('cfgBrassageTargetLabel').textContent=points&&advantage.checked?'Points à atteindre':'Points maximum';
    el('cfgDurationLabel').textContent=points?'Durée estimée par match (min)':'Durée du match (min)';
    el('cfgBrassageHelp').textContent=points?(advantage.checked?'Deux points d’écart, sans plafond.':'Premier au plafond, sans écart obligatoire.')+' Horaires prévisionnels.':'Matchs chronométrés.';
  }
}
const renderAdminBefore_v2037=renderAdmin;
window.renderAdmin=renderAdmin=function(){
  renderAdminBefore_v2037();if(!settings)return;
  for(const phase of ['Brassage 1','Brassage 2']){
    const suffix=isB2_v2056(phase)?'2':'',el=id=>document.getElementById(id+suffix);
    el('cfgBrassageMode').value=brassageMode_v2037(phase);el('cfgBrassageTarget').value=brassageTarget_v2037(phase);el('cfgBrassageWinByTwo').checked=brassageWinByTwo_v2038(phase);
    el('cfgDuration').value=phaseDuration_v2056(phase);el('cfgBreak').value=phaseBreak_v2056(phase);
  }
  document.getElementById('cfgRoundBreak').value=settings.break_between_rounds??15;
  document.getElementById('cfgPoolCount').value=settings.csm_pool_count??'';
  document.getElementById('cfgMainCount').value=settings.csm_main_count??'';
  document.getElementById('cfgConsolante').checked=settings.csm_consolante!==false;
  refreshFormat_v2059();
  document.getElementById('cfgBracketTarget').value=bracketTarget_v2057();
  for(const r of bracketRounds_v2058)document.getElementById(r.id).value=bracketTarget_v2057({round:r.round});
  refreshBrassageConfig_v2037();
};
const renderPlanningBefore_v2037=renderPlanning;
renderPlanning=function(){
  renderPlanningBefore_v2037();const notice=document.getElementById('brassagePlanningNotice');if(!notice)return;
  const phases=['Brassage 1','Brassage 2'].filter(p=>brassageMode_v2037(p)==='points');
  notice.hidden=!phases.length;notice.textContent=phases.map(p=>`${p} : ${brassageTarget_v2037(p)} points${brassageWinByTwo_v2038(p)?' avec 2 points d’écart':''}`).join(' · ')+' — horaires prévisionnels, selon la durée réelle des matchs.';
};
window.CSM_BUILD = 'v20.38-brassages-deux-points-ecart';


/* v20.41 — Programme de l’équipe favorite, lecture seule. */
function favoriteUpcomingRows_v2041() {
  const pools = ['Brassage 1', 'Brassage 2'].flatMap(p => window.uniquePhaseMatches(p));
  const finals = (matches || []).filter(m => m && (m.bracket || ['Tableau principal','Consolante','Tableaux'].includes(m.phase)));
  return [...pools, ...finals].filter(m => m && m.phase !== 'Archive' && !isDoneMatch(m) && m.team_a && m.team_b && m.team_a !== 'À définir' && m.team_b !== 'À définir');
}
function favoriteUpcomingTime_v2041(m) {
  return scheduledTimelineMinutes_v2065(m);
}
function favoriteUpcomingNow_v2041(now, planned) {
  return nightTimelineMinutes_v2065(now.getHours()*60+now.getMinutes(),planned);
}
function favoriteUpcomingPick_v2041(name, asReferee) {
  return teamHistoryRows_v2029(name, asReferee).filter(m => !isDoneMatch(m) && m.team_a && m.team_b && m.team_a !== 'À définir' && m.team_b !== 'À définir')
    .sort((a,b) => {
      const phaseRank = m => m.phase === 'Brassage 1' ? 0 : m.phase === 'Brassage 2' ? 1 : 2;
      return Number(isLiveMatchStatus(b)) - Number(isLiveMatchStatus(a)) || phaseRank(a) - phaseRank(b) ||
        (phaseRank(a) === 2 ? roundRank_v2026(a) - roundRank_v2026(b) : 0) ||
        (favoriteUpcomingTime_v2041(a) ?? Infinity) - (favoriteUpcomingTime_v2041(b) ?? Infinity) ||
        Number(a.match_order || 0) - Number(b.match_order || 0) || Number(a.id || 0) - Number(b.id || 0);
    })[0] || null;
}
function favoriteUpcomingState_v2041(m, rows, now) {
  if (isLiveMatchStatus(m)) return {kind:'live', text:'En cours'};
  const planned = favoriteUpcomingTime_v2041(m);
  const occupied = m.court && rows.some(x => String(x.id) !== String(m.id) && Number(x.court) === Number(m.court) && isLiveMatchStatus(x));
  if (planned == null) return {kind:'neutral', text: occupied ? 'Terrain occupé · horaire à confirmer' : 'Horaire à confirmer'};
  const delta = planned - favoriteUpcomingNow_v2041(now, planned);
  if (occupied && delta <= 5) return {kind:'soon', text:'Terrain occupé · attendre l’appel'};
  // La configuration ne contient pas de date de tournoi. Ne pas annoncer un appel réel à partir de l’heure seule.
  if (delta <= 0) return {kind:'late', text:'Horaire prévu atteint ou dépassé'};
  if (delta <= 5) return {kind:'soon', text:`Dans ${delta} min (prévu)`};
  return {kind:'neutral', text: delta >= 60 ? `Dans ${Math.floor(delta/60)} h ${String(delta%60).padStart(2,'0')} (prévu)` : `Dans ${delta} min (prévu)`};
}
function favoriteUpcomingCard_v2041(name, m, rows, now, referee) {
  const heading = referee ? '⚑ Prochain arbitrage' : '🏐 Prochain match';
  if (!m) return `<article class="favorite-upcoming-card"><h3>${heading}</h3><p class="favorite-upcoming-empty">${referee ? 'Aucun arbitrage restant attribué' : 'Aucun match restant programmé'}</p><small>Les prochaines phases apparaîtront après génération.</small></article>`;
  const live = isLiveMatchStatus(m);
  const planned = favoriteUpcomingTime_v2041(m);
  const time = planned == null ? 'À confirmer' : timeFromMinutesOfDay(planned);
  const state = favoriteUpcomingState_v2041(m, rows, now);
  const opponent = referee ? `${m.team_a} – ${m.team_b}` : `vs ${m.team_a === name ? m.team_b : m.team_a}`;
  const score = live ? (referee ? (m.score_a != null && m.score_b != null ? `${m.score_a} – ${m.score_b}` : '—') : teamHistoryResult_v2029(m,name).score) : '';
  return `<article class="favorite-upcoming-card is-${state.kind}"><h3>${live ? (referee ? '⚑ Arbitrage en cours' : '🏐 Match en cours') : heading}</h3><div class="favorite-upcoming-time">${escapeHtml(live ? (score === '—' ? 'En cours' : score) : time)} <span>${escapeHtml(m.court ? 'Terrain ' + m.court : 'Terrain à définir')}</span></div><strong class="favorite-upcoming-opponent">${escapeHtml(opponent)}</strong><small>${escapeHtml([m.phase, m.round || (m.pool ? 'Poule ' + m.pool : '')].filter(Boolean).join(' · '))}</small><div class="favorite-upcoming-state">${escapeHtml(state.text)}</div></article>`;
}
let favoriteUpcomingName_v2041 = null;
function refreshFavoriteUpcoming_v2041(name) {
  favoriteUpcomingName_v2041 = name;
  const panel = document.getElementById('favoriteUpcoming');
  const cards = document.getElementById('favoriteUpcomingCards');
  if (!panel || !cards) return;
  panel.hidden = !name || currentSection === 'publicView';
  if (panel.hidden) { if (cards.innerHTML) cards.innerHTML = ''; return; }
  const rows = favoriteUpcomingRows_v2041();
  const now = new Date();
  const html = [false,true].map(ref => favoriteUpcomingCard_v2041(name, favoriteUpcomingPick_v2041(name,ref), rows, now, ref)).join('');
  if (cards.innerHTML !== html) cards.innerHTML = html;
}
(function initFavoriteUpcoming_v2041(){
  const toggle = document.getElementById('favoriteUpcomingToggle');
  const body = document.getElementById('favoriteUpcomingBody');
  if (!toggle || !body) return;
  const key = 'csm_favorite_program_collapsed_v1';
  function setCollapsed(collapsed) {
    body.hidden = collapsed;
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.innerHTML = `Mon programme <span aria-hidden="true">${collapsed ? '▸' : '▾'}</span>`;
  }
  try { setCollapsed(localStorage.getItem(key) === '1'); } catch(e) { setCollapsed(false); }
  toggle.addEventListener('click', () => {
    setCollapsed(!body.hidden);
    try { localStorage.setItem(key, body.hidden ? '1' : '0'); } catch(e) {}
  });
  // Actualise les indications horaires sans recharger les données ni toucher aux formulaires Admin.
  setInterval(() => { if (favoriteUpcomingName_v2041 && !body.hidden) refreshFavoriteUpcoming_v2041(favoriteUpcomingName_v2041); }, 15000);
})();

/* v20.39 — Équipe favorite locale, raccourci vers la popup existante. */
(function initFavoriteTeam_v2039() {
  const select = document.getElementById('favoriteTeamSelect');
  const open = document.getElementById('favoriteTeamOpen');
  const status = document.getElementById('favoriteTeamStatus');
  if (!select || !open || !status) return;
  const key = 'csm_favorite_team_v1';
  let favorite = null;
  let listSignature = null;
  let storageUnavailable = false;
  try { favorite = JSON.parse(localStorage.getItem(key) || 'null'); }
  catch(e) { favorite = null; }
  function availableTeams() {
    return activeTeams().filter(t => t.id != null && typeof t.name === 'string' && t.name.trim() && t.name !== 'À définir');
  }
  function refresh() {
    const list = availableTeams();
    if(settings&&!teams.length&&favorite){favorite=null;try{localStorage.removeItem(key);}catch(_){}}
    const signature = JSON.stringify(list.map(t => [String(t.id), t.name]));
    if (signature !== listSignature) {
      select.replaceChildren(new Option('Choisir une équipe', ''));
      list.forEach(t => select.add(new Option(t.name, String(t.id))));
      listSignature = signature;
    }
    // Les identifiants sont réutilisables : ne pas sélectionner une autre équipe par erreur.
    const chosen = favorite && list.find(t => String(t.id) === favorite.id && t.name === favorite.name);
    select.value = chosen ? String(chosen.id) : '';
    select.disabled = !list.length;
    open.disabled = !chosen;
    const previousName = open.dataset.historyTeam || '';
    if (chosen) {
      open.dataset.historyTeam = chosen.name;
      open.setAttribute('aria-label', 'Historique des matchs et arbitrages de ' + chosen.name);
    } else {
      delete open.dataset.historyTeam;
      open.setAttribute('aria-label', 'Choisis d’abord une équipe favorite');
    }
    const message = storageUnavailable ? 'Mémorisation indisponible sur cet appareil.' :
      (favorite && !chosen && list.length ? 'Équipe non retrouvée : choisis à nouveau ton équipe.' : '');
    status.textContent = message;
    status.hidden = !message;
    refreshFavoriteUpcoming_v2041(chosen ? chosen.name : null);
    if (previousName !== (chosen ? chosen.name : '')) renderPlanning();
  }
  select.addEventListener('change', () => {
    const chosen = availableTeams().find(t => String(t.id) === select.value);
    favorite = chosen ? {id: String(chosen.id), name: chosen.name} : null;
    try {
      if (favorite) localStorage.setItem(key, JSON.stringify(favorite));
      else localStorage.removeItem(key);
      storageUnavailable = false;
    } catch(e) { storageUnavailable = true; }
    refresh();
  });
  window.csmFavoriteReset_v2063=()=>{favorite=null;refresh();};
  const before = renderAll;
  renderAll = function() { before(); refresh(); };
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    try { favorite = JSON.parse(localStorage.getItem(key) || 'null'); } catch(e) { favorite = null; }
    refresh();
  });
  refresh();
})();
window.CSM_BUILD = 'v20.43-classements-popup';


/* v20.44 — Maintien de l’écran pendant la saisie terrain (API native, sans effet sur les scores). */
(function initScoreWakeLock_v2044() {
  const panel = document.getElementById('scoreWakeLock');
  const status = document.getElementById('scoreWakeLockStatus');
  const retry = document.getElementById('scoreWakeLockRetry');
  if (!panel || !status || !retry) return;
  let lock = null;
  let pending = false;
  let attemptedKey = null;
  let pageAway = false;
  const supported = () => window.isSecureContext && typeof navigator.wakeLock?.request === 'function';

  function eligibleMatch() {
    if (pageAway || document.visibilityState !== 'visible' || currentSection !== 'score' || activeScoreMatchId == null) return null;
    const m = (matches || []).find(x => String(x.id) === String(activeScoreMatchId));
    return m && !isDoneMatch(m) && isLiveMatchStatus(m) && canEditMatch(m) ? String(m.id) : null;
  }
  function display(state, text, canRetry = false) {
    panel.hidden = state === 'hidden';
    panel.dataset.state = state;
    if (status.textContent !== text) status.textContent = text;
    retry.hidden = !canRetry;
  }
  async function releaseLock(sentinel) {
    if (!sentinel || sentinel.released) return;
    try { await sentinel.release(); } catch (_) { /* Le navigateur gère aussi la libération automatique. */ }
  }
  async function sync() {
    const key = eligibleMatch();
    if (key === null) {
      attemptedKey = null;
      const previous = lock;
      lock = null;
      display('hidden', '');
      await releaseLock(previous);
      return;
    }
    if (!supported()) {
      display('unavailable', 'Maintien de l’écran non pris en charge. Vérifie la mise en veille du téléphone.');
      return;
    }
    if (lock && !lock.released) {
      attemptedKey = key;
      display('active', 'Écran maintenu allumé');
      return;
    }
    if (pending) return;
    if (attemptedKey === key) return; // Ne pas relancer à chaque rafraîchissement Supabase.
    attemptedKey = key;
    pending = true;
    display('pending', 'Activation du maintien de l’écran…');
    try {
      const acquired = await navigator.wakeLock.request('screen');
      if (eligibleMatch() === null) {
        await releaseLock(acquired);
        return;
      }
      lock = acquired;
      attemptedKey = eligibleMatch();
      acquired.addEventListener('release', () => {
        if (lock !== acquired) return;
        lock = null;
        if (eligibleMatch() !== null) display('unavailable', 'Maintien interrompu par le téléphone.', true);
        else void sync();
      }, {once: true});
      if (acquired.released) {
        lock = null;
        display('unavailable', 'Maintien interrompu par le téléphone.', true);
      } else display('active', 'Écran maintenu allumé');
    } catch (_) {
      if (eligibleMatch() !== null) display('unavailable', 'Maintien refusé par le téléphone. Vérifie la batterie ou les réglages.', true);
    } finally {
      pending = false;
      // Une navigation ou un retour au premier plan a pu survenir pendant la demande.
      void sync();
    }
  }
  retry.addEventListener('click', () => { attemptedKey = null; void sync(); });
  document.addEventListener('visibilitychange', () => { attemptedKey = null; void sync(); });
  window.addEventListener('pagehide', () => { pageAway = true; void sync(); });
  window.addEventListener('pageshow', () => { pageAway = false; attemptedKey = null; void sync(); });
  const renderScoreBefore = renderScoreSection;
  renderScoreSection = function() { renderScoreBefore(); void sync(); };
  const renderAllBefore = renderAll;
  renderAll = function() { renderAllBefore(); void sync(); };
  // Fin de match réussie ou reset : libération dès que la session locale est effacée.
  const clearSessionBefore = clearLocalMatchSession;
  clearLocalMatchSession = function(id) { clearSessionBefore(id); void sync(); };
  void sync();
})();
window.CSM_BUILD = 'v20.44-maintien-ecran-arbitrage';

window.CSM_BUILD = 'v20.46-saisie-match';


/* v20.47 — Brouillons Admin locaux, indépendants de la synchronisation du tournoi. */
(function initAdminDrafts_v2047() {
  const panel = document.getElementById('adminPanel');
  const notice = document.getElementById('adminDraftNotice');
  const text = document.getElementById('adminDraftText');
  const cancel = document.getElementById('adminDraftDiscard');
  if (!panel || !notice || !text || !cancel) return;
  const selector = 'input[id^="cfg"], select[id^="cfg"], [data-team-index], [data-team-level-index], [data-ref-code-team], input[id^="fixA_"], input[id^="fixB_"]';
  const drafts = new Map(), baseline = new Map(), remote = new Map();
  let busy = false, checking = false, rendering = false;
  function identity(el) {
    if (el.id.startsWith('cfg')) return {key:el.id, group:'settings'};
    if (el.hasAttribute('data-ref-code-team')) {const group='code:'+el.dataset.refCodeTeam; return {key:group,group};}
    if (el.id.startsWith('fixA_') || el.id.startsWith('fixB_')) return {key:el.id,group:'score:'+el.id.slice(5)};
    const input=el.hasAttribute('data-team-index') ? el : el.closest('.team-edit-level')?.querySelector('[data-team-index]');
    if (!input) return null;
    const group='team:'+(input.dataset.teamRealId ? 'id:'+input.dataset.teamRealId : 'new:'+input.dataset.teamIndex);
    return {key:group+(el===input?':name':':level'),group};
  }
  const value = el => el.type === 'checkbox' ? el.checked : el.value;
  function fields() {
    const map=new Map();
    for (const el of panel.querySelectorAll(selector)) { const id=identity(el); if (id) map.set(id.key,{...id,el}); }
    return map;
  }
  function snapshot() {
    if (!adminUnlocked || busy || checking || rendering) return;
    for (const [key,f] of fields()) {
      if (!baseline.has(key)) continue;
      const current=value(f.el), original=baseline.get(key);
      if (current===remote.get(key) && !f.el.validity?.badInput) { drafts.delete(key); baseline.set(key,current); }
      else if (current===original && !f.el.validity?.badInput && (!drafts.has(key) || remote.get(key)===original)) drafts.delete(key);
      else drafts.set(key,{group:f.group, value:current, original, invalid:!!f.el.validity?.badInput});
    }
  }
  function conflict(key,d) {
    return !remote.has(key) || (remote.get(key)!==d.original && remote.get(key)!==d.value);
  }
  function paint() {
    const conflicts=[...drafts].filter(([key,d])=>conflict(key,d)).length;
    notice.hidden=!adminUnlocked || (!drafts.size && !busy && !checking);
    text.textContent=checking?'Vérification des données avant enregistrement…':busy?'Enregistrement en cours…':conflicts?`${drafts.size} champ(s) non enregistré(s) — ${conflicts} conflit(s) : une donnée a changé ou disparu sur un autre appareil. Annule les modifications avant de les ressaisir.`:`${drafts.size} champ(s) non enregistré(s) — tes saisies sont protégées pendant les actualisations.`;
    notice.classList.toggle('admin-draft-conflict',conflicts>0);
    cancel.disabled=busy||checking;
    for (const [key,f] of fields()) {
      f.el.classList.toggle('admin-draft-field',drafts.has(key));
      f.el.classList.toggle('admin-draft-field-conflict',drafts.has(key)&&conflict(key,drafts.get(key)));
    }
  }
  function restore() {
    const current=fields(); remote.clear();
    for (const [key,f] of current) remote.set(key,value(f.el));
    for (const key of [...baseline.keys()]) if (!current.has(key) && !drafts.has(key)) baseline.delete(key);
    for (const [key,f] of current) {
      const d=drafts.get(key), fresh=remote.get(key);
      if (!d || fresh===d.value) { drafts.delete(key); baseline.set(key,fresh); continue; }
      baseline.set(key,d.original);
      if (f.el.type==='checkbox') f.el.checked=d.value;
      else f.el.value=d.value;
    }
    refreshBrassageConfig_v2037();
    refreshFormat_v2059();
    paint();
  }
  const renderBefore=renderAdmin;
  window.renderAdmin=renderAdmin=function() {
    if (busy) return; // les autres écrans continuent d'être rendus par renderAll.
    if (!adminUnlocked) { drafts.clear(); baseline.clear(); remote.clear(); renderBefore(); paint(); return; }
    snapshot();
    const active=document.activeElement;
    const focused=active && panel.contains(active) && active.matches(selector) ? identity(active) : null;
    // Un nombre partiellement saisi (ex. « - ») n'est pas récupérable via .value.
    // Reporter uniquement ce rendu Admin jusqu'à la fin de la saisie.
    if (focused && active.validity?.badInput) { paint(); return; }
    const start=focused?active.selectionStart:null, end=focused?active.selectionEnd:null;
    rendering=true;
    try {
    renderBefore();
    if (!settings) { paint(); return; }
    restore();
    if (focused && currentSection==='admin') {
      const el=fields().get(focused.key)?.el;
      if (el && document.activeElement!==el) el.focus({preventScroll:true});
      if (el && start!=null && end!=null) try {el.setSelectionRange(start,end);} catch (_) {}
    }
    } finally {rendering=false;}
  };
  panel.addEventListener('input',e=>{if(e.target.matches(selector)){snapshot();paint();}});
  panel.addEventListener('change',e=>{if(e.target.matches(selector)){snapshot();paint();}});
  function discard() { drafts.clear(); baseline.clear(); remote.clear(); renderAdmin(); }
  cancel.addEventListener('click',()=>{if(!busy && !checking && confirm('Annuler toutes les modifications Admin non enregistrées ?')) discard();});
  function canLeave() {
    if(busy||checking){alert('Un enregistrement est en cours.');return false;}
    snapshot();
    if(!drafts.size)return true;
    if(!confirm('Des modifications Admin ne sont pas enregistrées. Les abandonner ?'))return false;
    discard();return true;
  }
  const showBefore=show;
  show=function(id){if(currentSection==='admin' && id!=='admin' && !canLeave())return; return showBefore(id);};
  const quitBefore=quitAdmin_v2033;
  quitAdmin_v2033=function(){if(!canLeave())return;return quitBefore();};
  window.addEventListener('beforeunload',e=>{snapshot();if(adminUnlocked&&(busy||checking||drafts.size)){e.preventDefault();e.returnValue='';}});
  function commit(group) {
    for (const [key,d] of [...drafts]) if(d.group===group){drafts.delete(key);baseline.set(key,d.value);}
  }
  window.adminDraftCommit_v2047=commit;
  window.adminDraftDirty_v2047=group=>[...drafts.values()].some(d=>d.group===group);
  window.adminDraftCanRestore_v2049=()=>{snapshot();return !busy && !checking && !drafts.size;};
  function wrap(fn,groups) {
    return async function(...args) {
      if(!adminUnlocked||busy||checking)return;
      snapshot();
      const belongs=groups(...args);
      const invalid=()=>[...drafts].some(([key,d])=>belongs(d.group)&&!(/^cfgBrassage(?:Target|WinByTwo)2?$/.test(key)&&document.getElementById(key)?.disabled)&&(conflict(key,d)||d.invalid));
      if(invalid()){alert('Saisie en conflit ou invalide. Annule ou corrige les champs concernés avant de sauvegarder.');return;}
      // Relire la base même si la publication Realtime des équipes n'est pas activée.
      checking=true;panel.inert=true;paint();
      let fresh=false;
      try {fresh=(await loadData())===true;} catch (_) {}
      finally {checking=false;panel.inert=false;paint();}
      if(!fresh){alert('Données serveur indisponibles : enregistrement reporté. Tes saisies sont conservées.');return;}
      if(invalid()){alert('Une donnée a changé sur le serveur. Vérifie le conflit avant de sauvegarder.');return;}
      busy=true;panel.inert=true;paint();
      let ok=false;
      try {ok=(await fn.apply(this,args))===true;}
      catch(e){document.getElementById('adminMsg').textContent='Enregistrement non confirmé : '+(e.message||e);}
      finally {
        if(ok)for(const d of [...drafts.values()])if(belongs(d.group))commit(d.group);
        // Ne pas reprendre les anciennes valeurs DOM après un succès ou un enregistrement partiel.
        baseline.clear();busy=false;panel.inert=false;renderAdmin();
      }
    };
  }
  saveSettings=wrap(saveSettings,()=>g=>g==='settings');
  saveTeams=wrap(saveTeams,()=>g=>g.startsWith('team:'));
  saveRefCodes=wrap(saveRefCodes,()=>g=>g.startsWith('code:'));
  adminUpdateScore=wrap(adminUpdateScore,id=>g=>g==='score:'+id);
  paint();
})();
window.CSM_BUILD = 'v20.47-protection-saisies-admin';

/* v20.48 — Export en lecture seule des tables du tournoi, indépendant du cache local. */
(function initTournamentBackup_v2048() {
  const button = document.getElementById('adminBackupDownload');
  const status = document.getElementById('adminBackupStatus');
  if (!button || !status) return;
  const tables = ['settings', 'teams', 'matches'];
  const pageSize = 250;
  let busy = false;
  const allowed = () => adminUnlocked && currentSection === 'admin';
  function requireAdmin() {
    if (!allowed()) throw new Error('Export annulé : mode Admin quitté.');
  }
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    }
    return value;
  }
  async function readTable(table) {
    const rows = [], ids = new Set();
    let total = null;
    do {
      requireAdmin();
      const {data, error, count} = await client.from(table).select('*', {count:'exact'}).order('id', {ascending:true}).range(rows.length, rows.length + pageSize - 1);
      requireAdmin();
      if (error) throw new Error(`Lecture ${table} impossible : ${error.message}`);
      if (!Array.isArray(data) || !Number.isSafeInteger(count) || count < 0) throw new Error(`Lecture ${table} incomplète.`);
      if (total === null) total = count;
      if (count !== total || rows.length + data.length > total || (!data.length && rows.length < total)) throw new Error(`Données ${table} modifiées pendant la lecture. Réessaie lorsque le tournoi est stable.`);
      for (const row of data) {
        if (row.id == null || ids.has(String(row.id))) throw new Error(`Identifiants ${table} incohérents. Export annulé.`);
        ids.add(String(row.id)); rows.push(row);
      }
    } while (rows.length < total);
    return rows;
  }
  async function readSnapshot() {
    const snapshot = {};
    for (const table of tables) snapshot[table] = await readTable(table);
    if (!snapshot.settings.some(row => String(row.id) === '1')) throw new Error('Configuration principale du tournoi introuvable.');
    return snapshot;
  }
  function download(payload, prefix = 'CSM_tournoi_sauvegarde') {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${prefix}_${payload.exported_at.replace(/[:.]/g,'-')}.json`;
    try { document.body.appendChild(link); link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
  }
  async function stableSnapshot() {
    const first = await readSnapshot();
    const second = await readSnapshot();
    requireAdmin();
    if (JSON.stringify(canonical(first)) !== JSON.stringify(canonical(second))) throw new Error('Les données ont changé pendant la lecture. Réessaie entre deux matchs.');
    return second;
  }
  function makePayload(snapshot) {
    return {format:'csm-volley-tournament-backup', schema_version:1, app_version:window.CSM_BUILD, exported_at:new Date().toISOString(), consistency:'two_identical_reads_non_transactional', scope:'supabase_rows_visible_to_current_client', counts:Object.fromEntries(tables.map(t=>[t,snapshot[t].length])), tables:snapshot};
  }
  button.addEventListener('click', async () => {
    if (busy || !allowed()) return;
    busy = true; button.disabled = true;
    status.dataset.state = 'busy';
    status.textContent = 'Lecture des données enregistrées dans Supabase…';
    try {
      const payload = makePayload(await stableSnapshot());
      const counts = payload.counts;
      download(payload);
      status.dataset.state = 'success';
      status.textContent = `Téléchargement lancé : ${counts.teams} équipes, ${counts.matches} matchs (archives comprises), ${counts.settings} ligne(s) de configuration. Vérifie le fichier dans tes téléchargements.`;
    } catch (e) {
      status.dataset.state = 'error';
      status.textContent = `Sauvegarde non créée : ${e.message || e}`;
    } finally { busy = false; button.disabled = false; }
  });
  // v20.49 — Prévisualisation locale, sauvegarde préalable, remplacement atomique via RPC.
  const get = id => document.getElementById(id);
  const file = get('adminRestoreFile'), preview = get('adminRestorePreview'), prepare = get('adminRestorePrepare');
  const confirmBox = get('adminRestoreConfirm'), checked = get('adminRestoreChecked'), code = get('adminRestoreCode');
  const word = get('adminRestoreWord'), apply = get('adminRestoreApply'), restoreStatus = get('adminRestoreStatus');
  const panel = get('adminPanel');
  if (!file || !preview || !prepare || !confirmBox || !checked || !code || !word || !apply || !restoreStatus || !panel) return;
  let target = null, expected = null, restoring = false, fileRevision = 0;
  const tell = (message, state='') => { restoreStatus.textContent = message; restoreStatus.dataset.state = state; };
  const sortRows = rows => [...rows].sort((a,b)=>a.id-b.id);
  function validateBackup(payload) {
    if (!payload || payload.format !== 'csm-volley-tournament-backup' || payload.schema_version !== 1 || !payload.tables || !payload.counts || !Number.isFinite(Date.parse(payload.exported_at))) throw new Error('Format de sauvegarde non reconnu (version JSON 1 attendue).');
    if (Object.keys(payload.tables).length !== tables.length || Object.keys(payload.counts).length !== tables.length) throw new Error('Tables inattendues dans le fichier.');
    const result = {};
    for (const t of tables) {
      const rows = payload.tables[t], ids = new Set();
      if (!Array.isArray(rows) || rows.length !== payload.counts[t] || rows.length > 50000) throw new Error(`Nombre de lignes ${t} incohérent.`);
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row) || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id)) throw new Error(`Identifiants ${t} invalides ou dupliqués.`);
        ids.add(row.id);
      }
      result[t] = sortRows(rows);
    }
    if (!result.settings.some(r=>r.id===1)) throw new Error('Configuration principale absente.');
    requireStopped(result);
    return result;
  }
  function requireStopped(snapshot) {
    if (snapshot.matches.some(m=>{
      const s=String(m.status??'').trim().toLowerCase();
      return !['pending','done','finished','completed','closed','termine','terminé','archived','reset_archived'].includes(s) || (s==='pending' && (Number(m.score_a||0)!==0 || Number(m.score_b||0)!==0));
    })) throw new Error('Match en cours, non finalisé ou statut inconnu. Restauration interdite.');
  }
  function clearConfirmation() {
    expected=null; checked.checked=false; code.value=''; word.value=''; confirmBox.hidden=true; apply.disabled=true;
  }
  function clearSelection() {
    ++fileRevision; target=null; clearConfirmation(); file.value=''; preview.hidden=true; preview.textContent=''; prepare.disabled=true;
  }
  function canStart() {
    if (!allowed()) throw new Error('Mode Admin requis.');
    if (window.csmPointHasPending_v2051?.()) throw new Error('Des points sont encore en attente sur cet appareil. Vérifie leur synchronisation.');
    if (!window.adminDraftCanRestore_v2049?.()) throw new Error('Enregistre ou annule les saisies Admin avant la restauration.');
  }
  function lock(value) {
    restoring=value; busy=value; panel.inert=value; button.disabled=value; file.disabled=value;
    prepare.disabled=value||!target; updateApply();
  }
  function updateApply() { apply.disabled=busy||!target||!expected||!checked.checked||word.value!=='RESTAURER'||!(/^[a-f0-9]{64}$/.test(code.value.trim())); }
  for (const el of [checked,code,word]) { el.addEventListener('input',updateApply); el.addEventListener('change',updateApply); }
  file.addEventListener('change',async()=>{
    const revision=++fileRevision; target=null; clearConfirmation(); preview.hidden=true; preview.textContent=''; prepare.disabled=true; tell('');
    const selected=file.files?.[0]; if (!selected || !allowed() || busy) return;
    try {
      if(selected.size>10*1024*1024)throw new Error('Fichier trop volumineux (10 Mo maximum).');
      const payload=JSON.parse(await selected.text());
      if(revision!==fileRevision||!allowed())return;
      target=validateBackup(payload);
      const active=target.matches.filter(m=>!['Archive','__ARCHIVE__'].includes(m.phase)&&!['archived','reset_archived'].includes(m.status));
      const details=[`Sauvegarde du ${new Date(payload.exported_at).toLocaleString('fr-FR')}`,`Version : ${String(payload.app_version||'inconnue').slice(0,100)}`,`${target.teams.length} équipes (${target.teams.filter(t=>t.arrived===true).length} présentes)`,`${active.length} matchs actifs / ${target.matches.length} au total (archives incluses)`,`${target.settings.length} ligne(s) de configuration`];
      for(const line of details){const p=document.createElement('p');p.textContent=line;preview.appendChild(p);}
      preview.hidden=false; prepare.disabled=false; tell('Fichier reconnu. La compatibilité exacte du schéma sera vérifiée par Supabase avant toute modification.');
    } catch(e){if(revision===fileRevision)tell('Fichier refusé : '+(e.message||e),'error');}
  });
  prepare.addEventListener('click',async()=>{
    if(busy||!target)return;
    clearConfirmation();
    try{canStart();}catch(e){tell(e.message,'error');return;}
    lock(true);tell('Lecture et vérification de la sauvegarde de sécurité…','busy');
    try {
      const snapshot=await stableSnapshot();requireStopped(snapshot);requireAdmin();
      download(makePayload(snapshot),'CSM_tournoi_AVANT_RESTAURATION');
      expected=snapshot;confirmBox.hidden=false;tell('Sauvegarde de sécurité téléchargée : vérifie que le fichier est présent, puis confirme le remplacement.','success');
    }catch(e){clearConfirmation();tell('Préparation interrompue : '+(e.message||e),'error');}
    finally{lock(false);}
  });
  apply.addEventListener('click',async()=>{
    if(apply.disabled||busy)return;
    try{canStart();}catch(e){tell(e.message,'error');return;}
    if(!confirm('Remplacer TOUTES les données du tournoi par cette sauvegarde ? Les autres appareils doivent être déconnectés.'))return;
    const secret=code.value.trim(), restoreTarget=target, before=expected;
    lock(true);code.value='';word.value='';tell('Restauration transactionnelle en cours…','busy');
    try{
      // Les sauvegardes antérieures à la V20.50 ne contiennent pas le verrou de session.
      // Une restauration ne doit jamais réactiver une ancienne session d'arbitrage.
      const targetForRestore={...restoreTarget,teams:restoreTarget.teams.map(t=>({...t,absent:t.absent??false})),settings:restoreTarget.settings.map(r=>({...r,csm_pool_count:r.csm_pool_count??null,csm_main_count:r.csm_main_count??null,csm_consolante:r.csm_consolante??true,bracket_target_points:r.bracket_target_points??25,bracket_target_barrage:r.bracket_target_barrage??null,bracket_target_eighth:r.bracket_target_eighth??null,bracket_target_quarter:r.bracket_target_quarter??null,bracket_target_semi:r.bracket_target_semi??null,bracket_target_third:r.bracket_target_third??null,bracket_target_final:r.bracket_target_final??null,brassage2_mode:r.brassage2_mode??r.brassage_mode??'time',brassage2_target_points:r.brassage2_target_points??r.brassage_target_points??15,brassage2_win_by_two:r.brassage2_win_by_two??r.brassage_win_by_two??false,brassage2_duration:r.brassage2_duration??r.match_duration??12,brassage2_break:r.brassage2_break??r.break_duration??3})),matches:restoreTarget.matches.map(m=>({...m,ref_session_id:null,point_actions:{}}))};
      const response=await client.rpc('csm_restore_tournament_v2049',{p_target:targetForRestore,p_expected:before,p_code:secret});
      if(response.error)throw new Error(response.error.message||'Réponse serveur en erreur');
      if(!response.data || response.data.restored!==true)throw new Error('Confirmation du serveur manquante.');
      clearAllVolleyLocalStorage_v173x();
      activeScoreMatchId=null;matchEditCodes={};
      clearSelection();
      tell('Restauration confirmée. Recharge la page avant de continuer le tournoi.','success');
      // Éviter les anciens chronos, brouillons, caches et sessions d'arbitrage dans cet onglet.
      try { await loadData(); } catch (_) {}
      alert('Restauration confirmée. La page va être rechargée. Sur les autres appareils, efface les données locales du site avant de les rouvrir.');
      window.location.reload();
    }catch(e){clearConfirmation();tell('Restauration non confirmée : '+(e.message||e)+'. Vérifie les données actuelles avant de refaire une sauvegarde de sécurité.','error');}
    finally{lock(false);}
  });
  const previousShow=show;
  show=function(id){if(restoring&&id!=='admin'){alert('Opération de restauration en cours.');return;}const r=previousShow(id);if(currentSection!=='admin')clearSelection();return r;};
  const previousQuit=quitAdmin_v2033;
  quitAdmin_v2033=function(){if(restoring){alert('Opération de restauration en cours.');return;}const r=previousQuit();if(!adminUnlocked)clearSelection();return r;};
  window.addEventListener('beforeunload',event=>{if(restoring){event.preventDefault();event.returnValue='';}});

})();


/* v20.48.1 — Sélecteur de reset défilant, toutes phases, lecture paginée. */
async function chooseResetMatch_v20481(manage=false) {
  const dialog=document.getElementById('adminResetDialog');
  if (!dialog || dialog.open || !adminUnlocked || currentSection !== 'admin') return null;
  const phase=document.getElementById('adminResetPhaseFilter'), status=document.getElementById('adminResetStatusFilter'), search=document.getElementById('adminResetSearch'), results=document.getElementById('adminResetResults'), count=document.getElementById('adminResetCount');
  const close=document.getElementById('adminResetClose'), cancel=document.getElementById('adminResetCancel');
  let rows=[], selected=null, alive=true;
  document.getElementById('adminResetTitle').textContent=manage?'Gérer un match en cours':'Reset match sécurisé';
  document.getElementById('adminResetIntro').textContent=manage?'Sélectionne le match à débloquer. Le score reste intact tant que tu ne le modifies pas.':'Attention : le reset efface le score du match choisi et le remet à jouer.';
  status.hidden=manage;
  status.parentElement.hidden=manage;
  const key=m=>isLiveMatchStatus(m)?'live':isDoneMatch(m)?'done':'pending';
  const label=m=>({live:'En cours',done:'Terminé',pending:'À jouer'})[key(m)];
  const order={live:0,pending:1,done:2};
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function render(){
    const q=norm(search.value).trim();
    const visible=rows.filter(m=>(!manage||key(m)==='live')&&(phase.value==='all'||m.phase===phase.value)&&(status.value==='all'||key(m)===status.value)&&(!q||norm([m.id,m.phase,m.bracket,m.round,'Terrain '+m.court,m.team_a,m.team_b].join(' ')).includes(q)));
    count.textContent=`${visible.length} / ${rows.length} matchs · ${rows.filter(m=>key(m)==='live').length} en cours`;
    results.replaceChildren();
    for(const m of visible){
      const button=document.createElement('button'); button.type='button';button.className='admin-reset-row '+(key(m)==='live'?'is-live':'');
      button.innerHTML=`<span class="admin-reset-meta">${escapeHtml(m.phase||'—')}${m.round?' · '+escapeHtml(m.round):''} · T${escapeHtml(m.court||'—')} · #${escapeHtml(m.id)}<strong>${label(m)}</strong></span><span class="admin-reset-teams">${escapeHtml(m.team_a||'À définir')} <b>${escapeHtml(m.score_a??0)} – ${escapeHtml(m.score_b??0)}</b> ${escapeHtml(m.team_b||'À définir')}</span>`;
      button.onclick=()=>{if(!adminUnlocked||currentSection!=='admin'){dialog.close();return;}selected=m;dialog.close();};
      results.append(button);
    }
    if(!visible.length)results.textContent=manage?'Aucun match en cours correspondant aux filtres.':'Aucun match ne correspond aux filtres.';
  }
  const closed=new Promise(resolve=>dialog.addEventListener('close',()=>{alive=false;resolve(selected);},{once:true}));
  close.onclick=cancel.onclick=()=>dialog.close();
  phase.onchange=status.onchange=search.oninput=render;
  status.value='all'; phase.replaceChildren(new Option('Toutes les phases','all')); search.value='';
  results.replaceChildren(); count.textContent='Lecture des matchs dans Supabase…';
  phase.disabled=status.disabled=search.disabled=true;
  dialog.showModal();
  (async()=>{
    try{
      const ids=new Set();let offset=0,total=null;
      do{
        const r=await client.from('matches').select('*',{count:'exact'}).order('id',{ascending:true}).range(offset,offset+249);
        if(!alive)return;
        if(r.error)throw new Error(r.error.message);
        if(!Array.isArray(r.data)||!Number.isSafeInteger(r.count)||r.count<0||(total!==null&&r.count!==total)||(!r.data.length&&offset<r.count))throw new Error('Lecture incomplète ou données modifiées. Ferme et réessaie.');
        total=r.count;
        for(const m of r.data){if(ids.has(String(m.id)))throw new Error('Liste modifiée pendant la lecture. Réessaie.');ids.add(String(m.id));if(!isArchivedMatch_v173y(m)&&(isLiveMatchStatus(m)||(m.team_a&&m.team_b&&m.team_a!=='À définir'&&m.team_b!=='À définir')))rows.push(m);}
        offset+=r.data.length;
      }while(offset<total);
      if(!alive)return;
      rows.sort((a,b)=>order[key(a)]-order[key(b)]||String(a.phase||'').localeCompare(String(b.phase||''))||Number(a.court||999)-Number(b.court||999)||Number(a.match_order||0)-Number(b.match_order||0)||Number(a.id)-Number(b.id));
      for(const value of [...new Set(rows.map(m=>m.phase).filter(Boolean))].sort())phase.add(new Option(value,value));
      status.value=manage||rows.some(m=>key(m)==='live')?'live':'all';
      phase.disabled=status.disabled=search.disabled=false;render();
    }catch(e){if(alive){results.replaceChildren();count.textContent='Impossible de charger la liste : '+(e.message||e);}}
  })();
  return closed;
}

window.CSM_BUILD = 'v20.49-restauration-tournoi';

/* v20.50 — Session d'arbitrage partagée, reprise Admin et validation atomique. */
(function initMatchOwnership_v2050(){
  const key=id=>'volley_ref_session_v2050_'+id;
  const busy=new Set();
  const find=id=>(matches||[]).find(m=>String(m.id)===String(id));
  const num=(m,side)=>Number(m['score_'+side]??0);
  const read=id=>{try{return JSON.parse(localStorage.getItem(key(id))||'null');}catch(_){return null;}};
  function sessionMatches(m){const s=m&&read(m.id);return !!(m&&m.status==='live'&&m.ref_session_id&&s&&s.token===m.ref_session_id);}
  function save(m,token,code,admin=false){
    // La session suit cet appareil, même après actualisation. Pas de code Admin stocké.
    localStorage.setItem(key(m.id),JSON.stringify({token,admin}));
    setLocalMatchSession(m.id,code);
    if(!read(m.id)||read(m.id).token!==token)throw new Error('Stockage local indisponible : utilise la reprise Admin sur un autre appareil.');
  }
  const ballBefore=serviceBall;
  serviceBall=function(m,side){
    // Historique des services local : après un transfert, ne pas inventer l'équipe au service.
    if(m&&m.status==='live'&&m.ref_session_id&&!getServiceHistory(m.id).length)return '';
    return ballBefore(m,side);
  };
  const clearBefore=clearLocalMatchSession;
  clearLocalMatchSession=function(id){if(id!=null)try{localStorage.removeItem(key(id));}catch(_){};return clearBefore(id);};
  hasLocalMatchSession=function(id){return sessionMatches(find(id));};
  canEditMatch=function(m){return sessionMatches(m)&&(read(m.id).admin===true||validateCodeForMatch(m,codeForMatch(m)));};
  lockedMatchHtml=function(m){return `<div class="locked-box">🔒 Saisie verrouillée<br><span>Arbitre : <b>${escapeHtml(m.referee_team||'—')}</b></span><br><span>Pour débloquer ce match, utilise Admin → Gérer un match en cours.</span></div>`;};
  const readStartBefore=readAnyStartedAtForMatch;
  readAnyStartedAtForMatch=function(m){if(m&&Object.hasOwn(m,'ref_session_id')&&m.status==='live')return m.started_at||'';return readStartBefore(m);};
  const warnBefore=maybeWarnChronoEnded;
  maybeWarnChronoEnded=function(m){if(canEditMatch(m))return warnBefore(m);};
  async function fresh(id){const r=await client.from('matches').select('*').eq('id',id).single();if(r.error||!r.data)throw new Error(r.error?.message||'Match introuvable.');if(!Object.hasOwn(r.data,'ref_session_id')||!Object.hasOwn(r.data,'point_actions'))throw new Error('Migration SQL V20.51 manquante.');return r.data;}
  function filterValue(q,col,value){return value==null?q.is(col,null):q.eq(col,value);}
  async function cas(m,payload){
    let q=client.from('matches').update(payload).eq('id',m.id).eq('status',m.status);
    for(const c of ['ref_session_id','score_a','score_b','started_at','team_a','team_b'])q=filterValue(q,c,m[c]);
    const r=await q.select('*').maybeSingle();
    if(r.error){
      // L'index unique partiel PostgreSQL arbitre les démarrages simultanés,
      // y compris si les deux vérifications préalables ont vu un terrain libre.
      if(payload.status==='live' && m.status==='pending' && r.error.code==='23505' &&
         `${r.error.message||''} ${r.error.details||''}`.includes('csm_one_live_match_per_court')){
        throw new Error(`Terrain ${m.court} déjà occupé : un autre match vient d’être lancé. Aucun changement sur ce match. Attends que le terrain se libère.`);
      }
      throw new Error(r.error.message);
    }
    if(!r.data)throw new Error('Le match a changé ou la session a été reprise. Actualise avant de réessayer.');
    return r.data;
  }
  function assertOwner(m){if(!canEditMatch(m))throw new Error('Cette session d’arbitrage a été reprise ou le match est terminé.');}
  function token(){return crypto.randomUUID();}
  async function guarded(id,fn){const k=String(id);if(busy.has(k))return;busy.add(k);try{return await fn();}catch(e){alert(e.message||String(e));try{await loadData();}catch(_){};}finally{busy.delete(k);}}
  function clearRuntime(m){clearMatchRuntimeLocalState(m.id);if(String(activeScoreMatchId)===String(m.id))activeScoreMatchId=null;}
  launchMatch=async function(id){return guarded(id,async()=>{
    const m=await fresh(id);
    if(m.status==='live'){if(canEditMatch(m)){activeScoreMatchId=m.id;await loadData();return;}throw new Error('Match déjà en cours. Utilise Admin → Gérer un match en cours.');}
    if(m.status!=='pending'||isArchivedMatch_v173y(m)||!m.team_a||!m.team_b||[m.team_a,m.team_b].includes('À définir'))throw new Error('Match non disponible.');
    if(!Number.isSafeInteger(Number(m.court))||Number(m.court)<=0)throw new Error('Aucun terrain valide n’est affecté à ce match.');
    // Les vérifications serveur donnent un message convivial ; l'index unique
    // csm_one_live_match_per_court garantit l'exclusivité lors de l'écriture.
    async function checkCourt(){
      const r=await client.from('matches').select('id,team_a,team_b').eq('court',m.court).eq('status','live').neq('id',m.id).limit(1);
      if(r.error)throw new Error(r.error.message);
      if(r.data?.length){const x=r.data[0];throw new Error(`Terrain ${m.court} déjà occupé : ${x.team_a||'—'} – ${x.team_b||'—'}. Attends la fin du match en cours.`);}
    }
    await checkCourt();
    const code=askRefCodeForMatch(m);if(!code)return;
    await checkCourt();
    const t=token(),payload={status:'live',ref_session_id:t,point_actions:{}};
    if(isBracketMatch(m)){const r=teamNameFromRefCode(code);if(r)payload.referee_team=r;}
    const updated=await cas(m,payload);
    clearRuntime(m);try{saveServiceHistory(m.id,[]);}catch(_){};save(updated,t,code);activeScoreMatchId=m.id;await loadData();
  });};
  openLiveMatch=function(id){return guarded(id,async()=>{const m=await fresh(id);assertOwner(m);activeScoreMatchId=m.id;await loadData();});};
  startMatchChrono=async function(id){return guarded(id,async()=>{const m=await fresh(id);assertOwner(m);if(!isTimedScoreMatch_v1919(m)||m.started_at)return;const t=new Date().toISOString();await cas(m,{started_at:t});saveLocalStartedTime(m.id,t);await loadData();});};
  function finalError(m,a,b){if(![a,b].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647))return 'Saisis deux scores entiers positifs ou nuls.';return validateFinalScore({...m,score_a:a,score_b:b});}
  async function finish(m,a,b){
    assertOwner(m);const invalid=finalError(m,a,b);if(invalid)throw new Error(invalid);
    const result=await client.rpc('csm_finish_match_v2050',{p_id:m.id,p_session:m.ref_session_id,p_old_a:num(m,'a'),p_old_b:num(m,'b'),p_a:a,p_b:b});
    if(result.error||result.data?.finished!==true)throw new Error(result.error?.message||'Validation non confirmée.');
    clearRuntime(m);saveLocalCompletedTime(m.id,result.data.completed_at);return await loadData();
  }
  finishMatch=async function(id){return guarded(id,async()=>{
    const m=await fresh(id);assertOwner(m);const a=num(m,'a'),b=num(m,'b'),invalid=finalError(m,a,b);if(invalid)throw new Error(invalid);
    if(!confirm(`Confirmer le score ?\n${m.team_a} ${a} – ${b} ${m.team_b}`))return;
    const refreshed=await finish(m,a,b);
    // Le score est déjà validé côté serveur : une erreur d'affichage du match
    // suivant ne doit jamais être confondue avec un échec d'enregistrement.
    if(refreshed)try{proposeNextMatchAfterFinish(m);}catch(e){console.warn('Score validé, proposition du match suivant indisponible',e);alert('Score enregistré. Sélectionne le prochain match dans Saisie match.');}
    else alert('Score enregistré. Actualisation indisponible : recharge la page avant de lancer un autre match.');
  });};
  // Reprise : aucun effacement du score ni du chronomètre. L'ancien jeton ne peut plus écrire.
  async function take(m){const wasLocal=sessionMatches(m);const t=token();const updated=await cas(m,{ref_session_id:t});clearRuntime(m);if(!wasLocal)try{saveServiceHistory(m.id,[]);}catch(_){};save(updated,t,'',true);activeScoreMatchId=m.id;if(updated.started_at)saveLocalStartedTime(m.id,updated.started_at);return updated;}
  const dialog=document.getElementById('adminLiveDialog');
  let selected=null,working=false;
  const el=id=>document.getElementById(id);
  const buttons=['adminLiveTake','adminLiveFinish','adminLiveCorrect','adminLiveReset','adminLiveClose','adminLiveCancel'];
  function setWorking(v){working=v;buttons.forEach(id=>el(id).disabled=v);el('adminLiveScoreA').disabled=v;el('adminLiveScoreB').disabled=v;}
  function paint(m){selected=m;el('adminLiveMeta').textContent=`${m.phase} · ${m.round||m.pool||''} · Terrain ${m.court||'—'} · Arbitre : ${m.referee_team||'libre'}`;el('adminLiveA').textContent=m.team_a;el('adminLiveB').textContent=m.team_b;el('adminLiveScoreA').value=num(m,'a');el('adminLiveScoreB').value=num(m,'b');}
  window.adminManageLive_v2050=async function(){
    if(!adminUnlocked||currentSection!=='admin'||working||dialog.open)return;
    if(window.csmPointHasPending_v2051?.())return alert('Des points sont en attente sur cet appareil. Vérifie leur synchronisation dans Saisie match.');
    if(!window.adminDraftCanRestore_v2049?.())return alert('Enregistre ou annule les saisies Admin avant de gérer un match.');
    const choice=await chooseResetMatch_v20481(true);if(!choice||!adminUnlocked||currentSection!=='admin')return;
    try{const m=await fresh(choice.id);if(m.status!=='live')throw new Error('Ce match n’est plus en cours.');paint(m);el('adminLiveStatus').textContent='';dialog.showModal();}catch(e){alert(e.message||e);}
  };
  el('adminLiveClose').onclick=el('adminLiveCancel').onclick=()=>{if(!working)dialog.close();};
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
  async function action(kind){
    if(working||!selected||!adminUnlocked||currentSection!=='admin')return;
    if(window.csmPointHasPending_v2051?.())return alert('Des points sont en attente sur cet appareil. Vérifie leur synchronisation dans Saisie match.');
    if(!window.adminDraftCanRestore_v2049?.())return alert('Enregistre ou annule les saisies Admin.');
    const aInput=el('adminLiveScoreA'),bInput=el('adminLiveScoreB');
    const a=kind==='correct'?(aInput.value===''?NaN:Number(aInput.value)):num(selected,'a');
    const b=kind==='correct'?(bInput.value===''?NaN:Number(bInput.value)):num(selected,'b');
    setWorking(true);el('adminLiveStatus').textContent='Vérification du match…';
    try{
      const m=await fresh(selected.id);
      if(m.status!=='live')throw new Error('Ce match n’est plus en cours.');
      if(['ref_session_id','score_a','score_b','started_at','team_a','team_b'].some(c=>m[c]!==selected[c])){paint(m);throw new Error('Le match a changé. Vérifie les scores actualisés et recommence.');}
      if(kind==='finish'||kind==='correct'){const invalid=finalError(m,a,b);if(invalid)throw new Error(invalid);}
      const message=kind==='reset'?'Réinitialiser à 0–0 ? Le score et le chrono seront perdus.':kind==='take'?`Reprendre le contrôle du match à ${a}–${b} ? L’ancien appareil sera verrouillé. Vérifie avec l’arbitre qu’aucun point n’est encore en attente.`:`Valider ${m.team_a} ${a} – ${b} ${m.team_b} ?`;
      if(!confirm(message)){el('adminLiveStatus').textContent='Action annulée.';return;}
      if(kind==='reset'){await cas(m,{score_a:0,score_b:0,status:'pending',winner:null,started_at:null,completed_at:null,ref_session_id:null,point_actions:{}});clearRuntime(m);await loadData();dialog.close();return;}
      const owned=await take(m);selected=owned;
      if(kind==='take'){await loadData();dialog.close();show('score');return;}
      await finish(owned,a,b);dialog.close();
    }catch(e){el('adminLiveStatus').textContent=(e.message||e)+' Si la reprise a réussi, le match reste accessible sur cet appareil.';try{const m=await fresh(selected.id);if(m.status==='live')paint(m);await loadData();}catch(_){};}
    finally{setWorking(false);}
  }
  el('adminLiveTake').onclick=()=>action('take');el('adminLiveFinish').onclick=()=>action('finish');el('adminLiveCorrect').onclick=()=>action('correct');el('adminLiveReset').onclick=()=>action('reset');
  /* V20.51 : file FIFO persistante dans cet onglet, et action idempotente côté serveur. */
  const queueKey='volley_point_queue_v2051';
  const statusPanel=el('pointSyncPanel'), statusTextEl=el('pointSyncStatus');
  const retryButton=el('pointSyncRetry'), discardButton=el('pointSyncDiscard');
  let queues={}; let storageError=''; let connectedAt=0; let readFailed=false;
  try { queues=JSON.parse(sessionStorage.getItem(queueKey)||'{}'); if(!queues||typeof queues!=='object'||Array.isArray(queues))throw Error(); }
  catch(_){queues={};storageError='File locale inaccessible. Vérifie le stockage du navigateur.';}
  const workers=new Set(), finishing=new Set(), blocked=new Map(), failures=new Map();
  const pendingFor=id=>queues[String(id)]?.actions||[];
  const totalPending=()=>Object.values(queues).reduce((n,q)=>n+q.actions.length,0);
  function persist(next){try{sessionStorage.setItem(queueKey,JSON.stringify(next));queues=next;storageError='';return true;}catch(_){storageError='Impossible de sauvegarder les actions sur cet appareil. Aucun nouveau clic accepté.';return false;}}
  function confirmedRow(m){return m&&m.point_actions&&typeof m.point_actions==='object'?m.point_actions:{};}
  // V20.55 : seuls les points ordonnés et non retirés sont annulables.
  // Les anciennes entrées sans seq restent valides pour la déduplication, pas pour l'ordre.
  function activeRallies(actions){
    const entries=Object.entries(actions||{});
    const removed=new Set(entries.map(([,e])=>e?.undo_of).filter(Boolean));
    return entries.filter(([id,e])=>e&&Number.isSafeInteger(e.seq)&&e.seq>0&&e.delta===1&&['a','b'].includes(e.side)&&!removed.has(id))
      .sort((x,y)=>x[1].seq-y[1].seq).map(([id,e])=>({id,side:e.side}));
  }
  function projected(m){
    const q=queues[String(m.id)]; if(!q||q.token!==m.ref_session_id||m.status!=='live'||blocked.has(String(m.id)))return m;
    const applied={...confirmedRow(m)};let a=num(m,'a'),b=num(m,'b');
    for(const action of q.actions){
      if(Object.hasOwn(applied,action.id))continue;
      const rallies=activeRallies(applied), undo=action.side.startsWith('undo:');
      const last=undo?rallies.at(-1):action.delta<0?rallies.filter(x=>x.side===action.side).at(-1):null;
      if(undo&&(!last||last.id!==action.side.slice(5)))break;
      const side=undo?last.side:action.side;
      if(!['a','b'].includes(side)||(side==='a'?a:b)+action.delta<0)break;
      if(side==='a')a+=action.delta;else b+=action.delta;
      applied[action.id]={side,delta:action.delta,seq:Object.keys(applied).length+1,undo_of:last?.id||null};
    }
    return {...m,point_actions:applied,score_a:a,score_b:b,started_at:m.started_at||(isTimedScoreMatch_v1919(m)?q.actions.find(x=>x.delta===1)?.clickedAt||null:null)};
  }
  const legacyBall=serviceBall;
  serviceBall=function(m,side){
    if(m?.status==='live'&&Object.values(confirmedRow(m)).some(e=>Number.isSafeInteger(e?.seq))){
      const last=activeRallies(confirmedRow(m)).at(-1);
      // Si tous les points connus sont retirés, ne pas inventer le service ancien.
      return last?.side===side?'<span class="service-ball" title="Au service">🏐</span>':'';
    }
    return legacyBall(m,side);
  };
  function paintSync(){
    const m=find(activeScoreMatchId), count=totalPending();
    statusPanel.hidden=currentSection!=='score'||(!count&&!m&&!storageError);
    if(statusPanel.hidden)return;
    let state='pending', msg='Vérification de la connexion…';
    const firstBlocked=[...blocked.entries()].find(([id])=>pendingFor(id).length);
    const firstFailure=[...failures.entries()].find(([id])=>pendingFor(id).length);
    if(storageError){state='error';msg=storageError;}
    else if(firstBlocked){state='error';msg=`Match #${firstBlocked[0]} : ${firstBlocked[1]} · ${count} action(s) à vérifier.`;}
    else if(count){state='pending';msg=`${count} action(s) en attente de confirmation${navigator.onLine===false?' — hors connexion':firstFailure?' — nouvelle tentative nécessaire ou en cours':'…'}`;}
    else if(navigator.onLine===false||readFailed||Date.now()-connectedAt>20000){state='pending';msg='Connexion non confirmée — les prochains points seront mis en attente.';}
    else if(m&&!canEditMatch(m)){state='error';msg='Saisie verrouillée — aucune action en attente sur cet appareil.';}
    else {state='ok';msg='✓ Tous les points saisis sur cet appareil sont enregistrés.';}
    statusPanel.dataset.state=state;statusTextEl.textContent=msg;
    retryButton.hidden=!count&&!readFailed&&!storageError;
    discardButton.hidden=!firstBlocked;
    // La validation du score et le démarrage manuel du chrono attendent la confirmation des actions.
    if(m&&(pendingFor(m.id).length||navigator.onLine===false||finishing.has(String(m.id))))document.querySelectorAll('#courtView button.finish-btn').forEach(b=>b.disabled=true);
    if(m&&(blocked.has(String(m.id))||finishing.has(String(m.id))))document.querySelectorAll('#courtView button.score-action, #courtView button.undo-last-point').forEach(b=>b.disabled=true);
    if(m&&finishing.has(String(m.id))){statusPanel.dataset.state='pending';statusTextEl.textContent='Validation du match en cours…';}
  }
  function repaint(){if(currentSection==='score')renderScoreSection();else paintSync();}
  window.csmPointSyncRead_v2051=function(ok){readFailed=!ok;if(ok){connectedAt=Date.now();if(!teams.length&&!matches.length&&totalPending()){persist({});blocked.clear();failures.clear();}}paintSync();};
  // En cas de retour réseau ou de lecture concurrente, ne jamais reculer un score confirmé
  // de la même session en raison d'une réponse ancienne. Une nouvelle session prime toujours.
  window.csmPointMerge_v2051=function(rows){return rows.map(m=>{const old=find(m.id);if(old&&old.status==='live'&&m.status==='live'&&old.ref_session_id===m.ref_session_id&&Object.keys(confirmedRow(old)).length>Object.keys(confirmedRow(m)).length)return old;return m;});};
  const renderBefore=renderMatchScoreboard;
  renderMatchScoreboard=function(m){
    if(!m)return renderBefore(m);
    const p=projected(m),html=renderBefore(p);
    if(!canEditMatch(m)||m.status!=='live')return html;
    const last=activeRallies(confirmedRow(p)).at(-1);
    const enabled=last&&num(p,last.side)>0&&!blocked.has(String(m.id))&&!finishing.has(String(m.id));
    const tip=last?'Annuler le dernier point de '+p['team_'+last.side]:'Aucun point récent à annuler';
    const button=`<button type="button" class="undo-last-point" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}" ${enabled?`onclick="undoPoint(${Number(m.id)})"`:'disabled'}>↶ Annuler dernier point</button>`;
    // Insérer dans la colonne centrale, après le bouton de fin/démarrage, sans nouveau bandeau.
    return html.replace(/(<button\b[^>]*class="[^"]*finish-btn[^"]*"[^>]*>[\s\S]*?<\/button>)/, (_match,control)=>control+button);
  };
  const sectionBefore=renderScoreSection;
  renderScoreSection=function(){sectionBefore();paintSync();};
  function applyConfirmed(row){
    if(!row)return; const current=find(row.id);
    if(current&&current.ref_session_id===row.ref_session_id&&current.status==='live'&&Object.keys(confirmedRow(current)).length<=Object.keys(confirmedRow(row)).length){matches=matches.map(m=>String(m.id)===String(row.id)?row:m);}
  }
  function removeHead(id,action){const q=queues[id];if(!q||q.actions[0]?.id!==action.id)return false;const next={...queues};const rest=q.actions.slice(1);if(rest.length)next[id]={...q,actions:rest};else delete next[id];return persist(next);}
  async function sendWithTimeout(args){
    let timer;const controller=new AbortController();
    try{let request=client.rpc('csm_apply_point_v2051',args);if(typeof request.abortSignal==='function')request=request.abortSignal(controller.signal);
      return await Promise.race([Promise.resolve(request),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Délai réseau dépassé'));},10000);})]);
    }finally{clearTimeout(timer);}
  }
  async function pump(id){
    id=String(id);if(workers.has(id)||busy.has(id)||blocked.has(id)||!pendingFor(id).length||navigator.onLine===false)return;
    workers.add(id);
    try{
      while(pendingFor(id).length&&navigator.onLine!==false&&!blocked.has(id)){
        const q=queues[id],action=q.actions[0];
        // Le token stocké localement est la session autorisée. Une reprise ne doit pas rejouer les anciennes actions.
        if(read(id)?.token!==q.token){blocked.set(id,'Session locale remplacée. Compare le score officiel.');break;}
        let response;
        try{response=await sendWithTimeout({p_id:Number(id),p_session:q.token,p_action:action.id,p_side:action.side,p_delta:action.delta,p_clicked_at:action.clickedAt});}
        catch(e){failures.set(id,e.message||String(e));readFailed=true;break;}
        if(response.error){const msg=response.error.message||'Erreur serveur';failures.set(id,msg);readFailed=true;
          if(response.error.code==='PGRST202'||response.error.code==='42883'||response.error.code==='42501')blocked.set(id,'Fonction de score indisponible : vérifie la migration V20.51.');break;}
        if(response.data?.ok!==true||!response.data.match||!response.data.action){blocked.set(id,response.data?.message||'Réponse serveur non confirmée.');void loadData();break;}
        const row=response.data.match, result=response.data.action;
        if(String(row.id)!==id||row.ref_session_id!==q.token||!Object.hasOwn(confirmedRow(row),action.id)){blocked.set(id,'Confirmation incohérente. Vérifie le score officiel.');break;}
        applyConfirmed(row);connectedAt=Date.now();readFailed=false;failures.delete(id);
        if(!removeHead(id,action))break;
        try{syncServiceHistoryAfterPoint(row,result.side,result.delta,result.a,result.b);if(row.started_at)saveLocalStartedTime(row.id,row.started_at);}catch(_){}
        repaint();
      }
    }finally{workers.delete(id);repaint();}
    // Recharger les autres écrans après la rafale, sans bloquer la file ni déclencher d'alerte réseau.
    if(!pendingFor(id).length&&navigator.onLine!==false)void loadData();
  }
  changePoint=function(id,side,delta){
    const k=String(id),m=find(id),undo=typeof side==='string'&&side.startsWith('undo:');if(!m||!canEditMatch(m)||finishing.has(k)||(!['a','b'].includes(side)&&!(undo&&delta===-1))||![-1,1].includes(delta))return;
    if(!Object.hasOwn(m,'point_actions')){storageError='Migration SQL V20.51 nécessaire avant de saisir les points.';paintSync();return;}
    const q=queues[k];if(blocked.has(k)||(q&&q.token!==m.ref_session_id)){blocked.set(k,'Actions d’une ancienne session à vérifier.');paintSync();return;}
    const p=projected(m),a=num(p,'a'),b=num(p,'b');
    if(delta>0&&isPointsBrassage_v2037(m)&&pointsReached_v2038(a,b,m))return;
    if(undo){const last=activeRallies(confirmedRow(p)).at(-1);if(!last||last.id!==side.slice(5)||num(p,last.side)<=0)return;}
    else if(delta<0&&num(p,side)<=0)return;
    if(pendingFor(k).length>=250){storageError='250 actions non confirmées : vérifie la connexion avant de continuer.';paintSync();return;}
    const action={id:crypto.randomUUID(),side,delta,clickedAt:new Date().toISOString()};
    if(!persist({...queues,[k]:{token:m.ref_session_id,actions:[...pendingFor(k),action]}})){paintSync();return;}
    repaint();void pump(k);
  };
  addPoint=function(id,side){return changePoint(id,side,1);};
  undoPoint=function(id){const m=find(id);if(m&&canEditMatch(m)){const p=projected(m),last=activeRallies(confirmedRow(p)).at(-1);if(last)return changePoint(id,'undo:'+last.id,-1);}};
  const finishBefore=finishMatch;
  finishMatch=async function(id){const k=String(id);if(finishing.has(k))return;if(pendingFor(id).length||navigator.onLine===false||busy.has(k)){paintSync();return alert('Attends la confirmation de tous les points et le retour de la connexion avant de terminer le match.');}finishing.add(k);paintSync();try{return await finishBefore(id);}finally{finishing.delete(k);repaint();}};
  const startBefore=startMatchChrono;
  startMatchChrono=async function(id){if(pendingFor(id).length)return;try{return await startBefore(id);}finally{void pump(String(id));}};
  retryButton.onclick=()=>{for(const id of Object.keys(queues)){blocked.delete(id);failures.delete(id);void pump(id);}void loadData();repaint();};
  discardButton.onclick=async()=>{
    const id=[...blocked.keys()].find(id=>pendingFor(id).length);if(!id||workers.has(id))return;
    if(!confirm(`Abandonner les ${pendingFor(id).length} actions non confirmées du match #${id} ? Vérifie le score officiel avec l’arbitre. Les actions déjà enregistrées ne seront pas annulées.`))return;
    // Un rejet explicite est requis, et le score serveur doit être accessible avant abandon.
    if(navigator.onLine===false||!(await loadData()))return alert('Impossible de vérifier le score serveur. Les actions restent conservées.');
    const next={...queues};delete next[id];if(persist(next)){blocked.delete(id);failures.delete(id);}repaint();
  };
  window.addEventListener('beforeunload',event=>{if(totalPending()){event.preventDefault();event.returnValue='';}});
  window.addEventListener('offline',()=>{readFailed=true;paintSync();});
  window.addEventListener('online',()=>{Object.keys(queues).forEach(id=>void pump(id));void loadData();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&(currentSection==='score'||totalPending())){Object.keys(queues).forEach(id=>void pump(id));void loadData();}});
  setInterval(()=>{if(currentSection==='score'||totalPending()){Object.keys(queues).forEach(id=>void pump(id));if(currentSection==='score'&&navigator.onLine!==false&&Date.now()-connectedAt>15000)void loadData();paintSync();}},3000);
  // Les actions sont limitées à l'onglet courant et à son jeton. L'Admin doit arbitrer les actions en attente avant une reprise.
  window.csmPointHasPending_v2051=()=>totalPending()>0;
  window.CSM_BUILD='v20.57.1-affichage-brassages';

})();

window.CSM_BUILD="v20.59-moteur-adaptatif";

/* v20.59 — formats adaptatifs, sans modification de l'arbitrage. */
function readFormatFields_v2059(){
  const el=id=>document.getElementById(id), opt=id=>el(id).value.trim()===''?null:Number(el(id).value);
  return {csm_pool_count:opt('cfgPoolCount'),csm_main_count:opt('cfgMainCount'),csm_consolante:el('cfgConsolante').checked};
}
function refreshFormat_v2059(){
  const el=id=>document.getElementById(id);if(!el('formatPreview2059'))return;
  const cfg={...settings,...readFormatFields_v2059(),teams_count:Number(el('cfgTeams').value),courts_count:Number(el('cfgCourts').value)};
  const {n,courts,pools,cons,main}=formatConfig_v2059(cfg), err=validateFormat_v2059(cfg);
  el('cfgMainCount').disabled=!cons;
  el('cfgPoolCount').placeholder=String(pools)+' (auto si vide)';el('cfgMainCount').placeholder=String(main)+' (auto si vide)';
  if(err){el('formatPreview2059').textContent=err;return;}
  const sizes=Array.from({length:pools},(_,i)=>Math.floor(n/pools)+(i<n%pools?1:0));
  el('formatPreview2059').textContent=`${n} participantes${absentCount_v2060(cfg)?` (${absentCount_v2060(cfg)} absente(s))`:""} · ${pools} poule(s) : ${sizes.join(' / ')} équipes · ${expectedRoundRobinMatchesForSizes(sizes)} matchs par brassage · Principal : ${main}${cons?' · Consolante : '+(n-main):' · Sans consolante'}. ${courts-pools>0?`${courts-pools} terrain(s) libre(s) pendant les brassages.`:''}`;
}
function matchStarted_v2059(m){return !isArchivedMatch_v173y(m)&&(m.status!=='pending'||Number(m.score_a||0)!==0||Number(m.score_b||0)!==0||!!m.winner||!!m.started_at||!!m.completed_at||!!m.ref_session_id);}
function updateCourtFilter_v2059(){
  const el=document.getElementById('courtFilter');if(!el||!settings)return;
  const n=Math.max(1,Math.min(12,Number(settings.courts_count)||6));if(el.options.length===n+1)return;
  const old=el.value;el.innerHTML='<option value="">Tous les terrains</option>'+Array.from({length:n},(_,i)=>`<option value="${i+1}">Terrain ${i+1}</option>`).join('');el.value=Number(old)<=n?old:'';
}
function seededSlots_v2059(size){
  if(size===2)return [1,2];if(size===4)return [1,4,3,2];
  if(size===8)return [1,8,4,5,3,6,2,7];
  if(size===16)return [1,16,8,9,5,12,4,13,3,14,6,11,7,10,2,15];
  return seededSlots_v2059(size/2).flatMap(seed=>[seed,size+1-seed]);
}
function knockoutRows_v2059(names,principal){
  if(names.length<2)throw new Error('Un tableau nécessite au moins deux équipes.');
  const size=2**Math.ceil(Math.log2(names.length)), phase=principal?'Tableau principal':'Consolante',bracket=principal?'Principal':'Consolante';
  const nodes=[];let layer=seededSlots_v2059(size).map(seed=>names[seed-1]?{name:names[seed-1]}:null);
  const labels={2:'Finale',4:'Demi',8:'Quart',16:'1/8 finale',32:'1/16 finale',64:'Barrage'};
  for(let width=size;width>=2;width/=2){
    const next=[];
    for(let i=0;i<layer.length;i+=2){
      const a=layer[i],b=layer[i+1];if(!a||!b){next.push(a||b);continue;}
      const round=width===size&&size>=16&&names.length<size?'Barrage':labels[width];
      const node={a,b,row:{phase,bracket,round,match_order:(principal?1:101)+nodes.length,team_a:a.name||'À définir',team_b:b.name||'À définir',scheduled_time:null,status:'pending',referee_team:null,access_code:null,score_a:null,score_b:null,winner:null}};
      for(const [child,slot] of [[a,'A'],[b,'B']])if(child.row){child.row.next_match_order=node.row.match_order;child.row.next_slot=slot;}
      nodes.push(node);next.push(node);
    }layer=next;
  }
  const root=layer[0];
  if(principal&&names.length>=4&&root?.a?.row&&root?.b?.row){
    const third={phase,bracket,round:'3e place',match_order:1+nodes.length,team_a:'À définir',team_b:'À définir',scheduled_time:null,status:'pending',referee_team:null,access_code:null,score_a:null,score_b:null,winner:null};
    for(const [child,slot] of [[root.a,'A'],[root.b,'B']]){child.row.loser_next_match_order=third.match_order;child.row.loser_next_slot=slot;}
    nodes.push({row:third});
  }
  return nodes.map(x=>x.row);
}
bracketRowsFromRanking=function(ranking){
  const err=validateFormat_v2059(settings);if(err)throw new Error(err);
  const {n,courts,main,cons}=formatConfig_v2059(settings), names=ranking.map(x=>x.name);
  if(names.length!==n||new Set(names).size!==n||names.some(x=>!x||x==='À définir'))throw new Error('Classement incomplet ou noms d’équipes en doublon.');
  const a=knockoutRows_v2059(names.slice(0,main),true),b=cons?knockoutRows_v2059(names.slice(main),false):[];
  const aCourts=b.length&&courts>1?Math.max(1,Math.min(courts-1,Math.round(courts*main/n))):courts;
  const bCourts=Math.max(1,courts-aCourts), bStart=courts===1?1:aCourts+1;
  a.forEach((m,i)=>m.court=1+i%aCourts);b.forEach((m,i)=>m.court=bStart+i%bCourts);
  // Preserve the familiar court assignment for the exact historic 16+8 / six-court format.
  if(main===16&&n-main===8&&cons&&courts===6)for(const m of [...a,...b])m.court=balancedCourtForBracket_v1913(m);
  return [...a,...b];
};
// Never show six matches on the same court instead of one per free court.
nextPlayableMatches=function(limit=6){
  const candidates=(matches||[]).filter(m=>isPlayableMatch(m)&&!isArchivedMatch_v173y(m)&&m.team_a!=='À définir'&&m.team_b!=='À définir');
  candidates.sort(comparePlayableMatches_v2064);
  const selected=[],seen=new Set();for(const m of candidates){if(!seen.has(m.court)){seen.add(m.court);selected.push(m);}}
  return selected.slice(0,limit);
};
function validatePhaseStructure_v2059(rows){
  const {n,courts,pools}=formatConfig_v2059(settings),names=activeTeams().map(t=>t.name), groups=new Map(), participants=new Set(),courtSet=new Set();
  if(names.length!==n||new Set(names).size!==n||rows.length!==expectedBrassageMatches())return false;
  for(const m of rows){if(!names.includes(m.team_a)||!names.includes(m.team_b)||m.team_a===m.team_b||!m.pool||Number(m.court)<1||Number(m.court)>courts)return false;const key=m.pool;if(!groups.has(key))groups.set(key,{court:Number(m.court),names:new Set(),pairs:new Set()});const g=groups.get(key),pair=JSON.stringify([m.team_a,m.team_b].sort());if(g.court!==Number(m.court)||g.pairs.has(pair)||!m.referee_team||m.referee_team===m.team_a||m.referee_team===m.team_b)return false;g.pairs.add(pair);g.names.add(m.team_a);g.names.add(m.team_b);}
  if(groups.size!==pools)return false;
  for(const g of groups.values()){if(courtSet.has(g.court)||g.pairs.size!==g.names.size*(g.names.size-1)/2)return false;courtSet.add(g.court);for(const name of g.names){if(participants.has(name))return false;participants.add(name);}}
  return participants.size===n&&JSON.stringify([...groups.values()].map(g=>g.names.size).sort((a,b)=>a-b))===JSON.stringify(poolSizesForCount(n,courts).sort((a,b)=>a-b))&&rows.every(m=>groups.get(m.pool).names.has(m.referee_team));
}
// Replace generation with checked, atomic phase replacement. The server verifies that the read snapshot still matches.
let generating_v2059=false;
async function generateNext_v2059(stage){
  if(!adminUnlocked||generating_v2059)return;generating_v2059=true;
  try{
    if(!(await loadData()))throw new Error('Données serveur indisponibles.');
    const err=validateFormat_v2059(settings);if(err)throw new Error(err);
    const source=stage==='b2'?'Brassage 1':'Brassage 2';
    const sourceRows=matches.filter(m=>m.phase===source);
    if(!validatePhaseStructure_v2059(sourceRows)||sourceRows.some(m=>!completedMatch(m)))throw new Error(source+' : tous les matchs d’une génération valide doivent être terminés.');
    if(stage==='brackets'){const b1=matches.filter(m=>m.phase==='Brassage 1');if(!validatePhaseStructure_v2059(b1)||b1.some(m=>!completedMatch(m)))throw new Error('Brassage 1 incomplet : classement général non confirmé.');}
    const targetPhases=stage==='b2'?['Brassage 2','Tableau principal','Consolante','Tableaux']:['Tableau principal','Consolante','Tableaux'];
    if(matches.some(m=>targetPhases.includes(m.phase)&&matchStarted_v2059(m)))throw new Error('Une phase suivante a déjà commencé. Aucun résultat n’a été modifié.');
    let rows=[];
    if(stage==='b2'){
      const pools=serpentinePoolsFromRanking(phaseGlobalRanking('Brassage 1'),poolSizesForCount(getTournamentTeamCount(),settings.courts_count));
      const start=getBrassage2StartTime();pools.forEach((names,i)=>rows.push(...generateRoundRobinRows('Brassage 2','GHIJKLMNOPQRSTUVWXYZ'[i],i+1,names,start)));
      rows=withAccessCodes(assignBalancedRefsInPools(rows,previousRefCounts('Brassage 1')));
      if(!validatePhaseStructure_v2059(rows))throw new Error('La génération B2 est incohérente.');
    }else rows=bracketRowsFromRanking(globalRanking());
    if(!confirm(`Générer ${stage==='b2'?'le Brassage 2':'les tableaux'} ? ${rows.length} matchs seront créés. Les phases suivantes non commencées seront remplacées.`))return;
    const signature=m=>({id:m.id,phase:m.phase,status:m.status,team_a:m.team_a,team_b:m.team_b,score_a:m.score_a??null,score_b:m.score_b??null,pool:m.pool??null,court:m.court??null,referee_team:m.referee_team??null,access_code:m.access_code??null});
    const response=await client.rpc('csm_generate_phase_v2059',{p_stage:stage,p_rows:rows,p_expected:matches.filter(m=>m.phase==='Brassage 1'||m.phase===source||targetPhases.includes(m.phase)).map(signature),p_team_names:activeTeams().map(t=>({id:t.id,name:t.name})),p_config:{teams_count:settings.teams_count,courts_count:settings.courts_count,csm_pool_count:settings.csm_pool_count??null,csm_main_count:settings.csm_main_count??null,csm_consolante:settings.csm_consolante!==false,match_duration:settings.match_duration,break_duration:settings.break_duration,brassage2_duration:settings.brassage2_duration,brassage2_break:settings.brassage2_break,start_time:settings.start_time,break_between_rounds:settings.break_between_rounds}});
    if(response.error||response.data?.generated!==rows.length)throw new Error(response.error?.message||'Génération non confirmée.');
    await loadData();document.getElementById('adminMsg').textContent=`${rows.length} matchs créés ✅`;
  }catch(e){document.getElementById('adminMsg').textContent=e.message;alert(e.message);}finally{generating_v2059=false;}
}
generateBrassage2=()=>generateNext_v2059('b2');generateBrackets=()=>generateNext_v2059('brackets');
window.CSM_BUILD='v20.59-moteur-adaptatif';

/* V20.60 — absence avant le premier match, transaction avec régénération B1. */
let absenceBusy_v2060=false;
async function changeAbsence_v2060(id){
  if(!adminUnlocked||absenceBusy_v2060||!id)return;
  absenceBusy_v2060=true;
  const msg=t=>{const el=document.getElementById('adminMsg');if(el)el.textContent=t;};
  try{
    const displayed=teams.find(t=>String(t.id)===String(id));if(!displayed||typeof displayed.absent!=='boolean')throw new Error('Migration V20.60 nécessaire.');
    const expectedAbsent=displayed.absent;
    if(!(await loadData()))throw new Error('Données serveur indisponibles.');
    const selected=registeredTeams_v2060(),team=selected.find(t=>String(t.id)===String(id));
    if(!team||team.absent!==expectedAbsent)throw new Error('Le statut a changé. Réessaie.');
    if(matches.some(matchStarted_v2059))throw new Error('Le tournoi a déjà commencé : les absences ne sont plus modifiables.');
    if(selected.length!==registeredCount_v2060())throw new Error('Enregistre d’abord toutes les inscriptions.');
    const value=!team.absent,oldTeams=teams,expectedIds=matches.map(m=>Number(m.id)).sort((a,b)=>a-b);
    let rows=[],n;
    try{
      teams=teams.map(t=>String(t.id)===String(id)?{...t,absent:value,arrived:false}:t);
      n=getTournamentTeamCount();const err=validateFormat_v2059(settings);
      if(err)throw new Error('Configuration avec '+n+' participantes incompatible. '+err+' Ajuste les paramètres du tournoi avant de modifier ce statut.');
      if(expectedIds.length){rows=generateBrassage1Rows();if(!validatePhaseStructure_v2059(rows))throw new Error('Poules incohérentes : vérifie les noms des équipes.');}
    }finally{teams=oldTeams;}
    if(!confirm(`${value?'Déclarer absente':'Réintégrer'} : ${team.name} ? ${n} équipes participeront. ${expectedIds.length?'Le planning non commencé sera remplacé par '+rows.length+' matchs de Brassage 1.':'Le prochain planning utilisera ce nouvel effectif.'} L’inscription est conservée.`))return;
    const signature=t=>({id:t.id,name:t.name,level:t.level??null,arrived:t.arrived,absent:t.absent});
    const configKeys=['teams_count','courts_count','csm_pool_count','csm_main_count','csm_consolante','match_duration','break_duration','start_time'];
    const config=Object.fromEntries(configKeys.map(k=>[k,settings[k]??null]));
    const response=await client.rpc('csm_set_absence_v2060',{p_id:Number(id),p_absent:value,p_teams:selected.map(signature),p_config:config,p_match_ids:expectedIds,p_rows:rows});
    if(response.error||response.data?.absent!==value||response.data?.generated!==rows.length)throw new Error(response.error?.message||'Modification non confirmée. Actualise le tournoi avant de réessayer.');
    await loadData();msg(`${team.name} : ${value?'absente':'réintégrée'} · ${n} participantes${rows.length?' · planning B1 régénéré':''}.`);
  }catch(e){msg(e.message);alert(e.message);}finally{absenceBusy_v2060=false;renderAdmin();}
}
window.CSM_BUILD='v20.60-absences';

// V20.68 — retrait de la consultation Planning, moteur tournoi conservé.
window.CSM_BUILD='v20.68-sans-planning';
