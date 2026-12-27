// BotArena app: arena (live duel), replay, leaderboard, version comparison,
// developer page with duel-log export/import. All state derives from the
// deterministic engine in duel-engine.js — no network, works offline.

import { playDuel, exportDuelLogJSON, importDuelLogJSON, START_CAPACITY } from './duel-engine.js';
import { BOTS, botById } from './bots.js';
import { soundBid, soundWin, soundPass, soundFanfare, setMuted, isMuted } from './sound.js';

const $ = (id) => document.getElementById(id);
const SHOT_MODE = new URLSearchParams(location.search).has('shot');
const FACES = { sprint: '🏎️', marge: '🧮', taktik: '♟️', 'taktik-v2': '♞', 'zufall-fix': '🎲', kapitan: '⚓' };
const face = (bot) => FACES[bot.id] || '🤖';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Flatten a duel log into 60 steps (leg 1 orders, then leg 2 orders),
// each step carrying both bots' running totals in botA/botB terms.
function duelSteps(log) {
  const steps = [];
  let totalA = 0, totalB = 0;
  log.legs.forEach((leg, legIdx) => {
    for (const row of leg.rows) {
      const seatBot = leg.seatBots.map(botById);
      const winnerBot = row.winner >= 0 ? seatBot[row.winner] : null;
      if (winnerBot) { if (winnerBot.id === log.botA) totalA += row.profit; else totalB += row.profit; }
      steps.push({ leg: legIdx + 1, row, seatBot, winnerBot, totalA, totalB });
    }
  });
  return steps;
}

function botCardHTML(bot, bid, problem, capacity, score, isWinner, decided) {
  const bidHTML = bid === null
    ? '<div class="bid pass">PASS</div>'
    : '<div class="bid">' + bid + '</div>';
  const note = problem ? '<div class="muted">' + esc(problem) + '</div>' : '<div class="muted">valid bid</div>';
  return '<div class="bot-card' + (decided ? (isWinner ? ' winner' : ' loser') : '') + '">' +
    '<div class="bot-face">' + face(bot) + '</div>' +
    '<div class="bot-name">' + esc(bot.name) + '</div>' +
    '<div class="bot-blurb">' + esc(bot.blurb) + '</div>' + bidHTML + note +
    '<div class="meter"><div style="width:' + Math.round(capacity / START_CAPACITY * 100) + '%"></div></div>' +
    '<div class="stat-row"><span>capacity left</span><b>' + capacity + ' / ' + START_CAPACITY + '</b></div>' +
    '<div class="stat-row"><span>score</span><b>' + score + '</b></div></div>';
}

// Render the stage at a given step (0 = before order 1, 60 = finished).
function stageHTML(log, steps, at) {
  const botA = botById(log.botA), botB = botById(log.botB);
  if (at <= 0) {
    const empty = (bot) => botCardHTML(bot, null, 'waiting for order 1', START_CAPACITY, 0, false, false);
    return '<div class="stage">' + empty(botA) +
      '<div class="order-card"><div class="versus">VS</div><div class="big">30 orders × 2 legs</div>' +
      '<div class="why">Lowest valid bid wins. Press play or step.</div></div>' + empty(botB) + '</div>';
  }
  const step = steps[at - 1];
  const { row } = step;
  const cards = [0, 1].map((seat) => {
    const bot = step.seatBot[seat];
    const isA = bot.id === log.botA;
    return { bot, html: botCardHTML(bot, row.bids[seat], row.problems[seat],
      row.capacityAfter[seat], isA ? step.totalA : step.totalB, row.winner === seat, true), isA };
  });
  const left = cards.find((c) => c.isA), right = cards.find((c) => !c.isA);
  let banner = '';
  if (at >= steps.length) {
    const winner = log.winner ? botById(log.winner) : null;
    banner = '<div class="result-banner">' + (winner
      ? '🏆 <span class="gold">' + esc(winner.name) + ' wins the duel</span> ' +
        log.totals[log.botA] + ' : ' + log.totals[log.botB]
      : '🤝 Draw ' + log.totals[log.botA] + ' : ' + log.totals[log.botB]) + '</div>';
  }
  return banner + '<div class="stage">' + left.html +
    '<div class="order-card"><div class="versus">LEG ' + step.leg + ' · ORDER ' + (row.index + 1) + ' / 30</div>' +
    '<div class="big">📦 ' + row.size + ' units</div>' +
    '<div>ceiling <b>' + row.ceiling + '</b> · cost <b>' + row.cost + '</b></div>' +
    '<div class="why">' + esc(row.reason) + (row.profit ? ' (+' + row.profit + ')' : '') + '</div>' +
    '<div class="versus">step ' + at + ' / ' + steps.length + '</div></div>' + right.html + '</div>';
}

function logTableHTML(log, steps, at) {
  let html = '<table><tr><th>Leg</th><th>#</th><th>Size</th><th>Ceil</th><th>Cost</th><th>' +
    esc(botById(log.botA).name) + ' bid</th><th>' + esc(botById(log.botB).name) +
    ' bid</th><th>Winner</th><th>+</th><th>Why</th></tr>';
  steps.forEach((step, i) => {
    const { row } = step;
    if (row.index === 0) html += '<tr class="leg-head"><td colspan="10">Leg ' + step.leg +
      ' — seat priority: ' + esc(step.seatBot[0].name) + '</td></tr>';
    const bidOf = (botId) => {
      const seat = step.seatBot.findIndex((b) => b.id === botId);
      return row.bids[seat] === null ? 'pass' : row.bids[seat];
    };
    html += '<tr' + (i === at - 1 ? ' class="current"' : '') + '><td>' + step.leg + '</td><td>' +
      (row.index + 1) + '</td><td>' + row.size + '</td><td>' + row.ceiling + '</td><td>' + row.cost +
      '</td><td>' + bidOf(log.botA) + '</td><td>' + bidOf(log.botB) + '</td><td>' +
      (step.winnerBot ? esc(step.winnerBot.name) : '—') + '</td><td>' + (row.profit || '') +
      '</td><td>' + esc(row.reason) + '</td></tr>';
  });
  return html + '</table>';
}

// ---------- live duel ----------
const live = { log: null, steps: [], at: 0, timer: null };

function renderLive() {
  $('liveSeed').textContent = live.log.seed;
  $('liveHash').textContent = live.log.hash;
  $('liveStage').innerHTML = stageHTML(live.log, live.steps, live.at);
  $('liveLog').innerHTML = logTableHTML(live.log, live.steps, live.at);
  const cur = $('liveLog').querySelector('tr.current');
  if (cur && !SHOT_MODE) cur.scrollIntoView({ block: 'nearest' });
  $('playBtn').textContent = live.timer ? '⏸ Pause' : (live.at >= live.steps.length ? '↺ Replay duel' : '▶ Play');
}

function saveHistory(log) {
  try {
    const key = 'botarena-history';
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    list.unshift({ seed: log.seed, botA: log.botA, botB: log.botB, hash: log.hash,
      totals: log.totals, winner: log.winner, when: new Date().toISOString() });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
  } catch { /* history is a nicety */ }
}

function newDuel() {
  stopLive();
  const seed = Math.max(0, Math.floor(Number($('seedInput').value) || 0));
  live.log = playDuel(seed, botById($('botA').value), botById($('botB').value));
  live.steps = duelSteps(live.log);
  live.at = 0;
  saveHistory(live.log);
  renderLive();
  syncReplayFromLive();
}

function stepLive(delta, silent) {
  const next = Math.max(0, Math.min(live.steps.length, live.at + delta));
  if (next === live.at) return;
  live.at = next;
  if (!silent && delta > 0) {
    const step = live.steps[live.at - 1];
    if (step.winnerBot) soundWin(); else soundPass();
    if (live.at >= live.steps.length) soundFanfare();
  }
  renderLive();
}

function stopLive() {
  if (live.timer) { clearInterval(live.timer); live.timer = null; }
}

function togglePlay() {
  if (live.timer) { stopLive(); renderLive(); return; }
  if (live.at >= live.steps.length) live.at = 0;
  soundBid();
  live.timer = setInterval(() => {
    stepLive(1);
    if (live.at >= live.steps.length) { stopLive(); renderLive(); }
  }, Number($('speedSel').value));
  renderLive();
}

// ---------- replay ----------
const replay = { log: null, steps: [], at: 0 };

function renderReplay() {
  $('replaySeedOut').textContent = replay.log.seed;
  $('replayHash').textContent = replay.log.hash;
  $('replayScrub').max = replay.steps.length;
  $('replayScrub').value = replay.at;
  $('replayStage').innerHTML = stageHTML(replay.log, replay.steps, replay.at);
  $('replayLog').innerHTML = logTableHTML(replay.log, replay.steps, replay.at);
  const cur = $('replayLog').querySelector('tr.current');
  if (cur && !SHOT_MODE) cur.scrollIntoView({ block: 'nearest' });
}

function openReplay(log, at) {
  replay.log = log;
  replay.steps = duelSteps(log);
  replay.at = Math.max(0, Math.min(replay.steps.length, at ?? replay.steps.length));
  renderReplay();
}

function syncReplayFromLive() {
  $('replayBotA').value = live.log.botA;
  $('replayBotB').value = live.log.botB;
  $('replaySeed').value = live.log.seed;
  openReplay(live.log, Math.min(17, live.steps.length));
}

// ---------- leaderboard ----------
function runLeague() {
  const table = new Map(BOTS.map((bot) => [bot.id,
    { bot, w: 0, d: 0, l: 0, points: 0, scoreSum: 0, duels: 0 }]));
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      for (let seed = 1; seed <= 6; seed++) {
        const log = playDuel(seed, BOTS[i], BOTS[j]);
        const a = table.get(BOTS[i].id), b = table.get(BOTS[j].id);
        a.duels++; b.duels++;
        a.scoreSum += log.totals[BOTS[i].id];
        b.scoreSum += log.totals[BOTS[j].id];
        if (!log.winner) { a.d++; b.d++; a.points++; b.points++; }
        else if (log.winner === BOTS[i].id) { a.w++; b.l++; a.points += 3; }
        else { b.w++; a.l++; b.points += 3; }
      }
    }
  }
  const rows = [...table.values()].sort((x, y) =>
    y.points - x.points || (y.scoreSum / y.duels) - (x.scoreSum / x.duels));
  $('leagueTable').innerHTML = '<table class="grid"><tr><th>#</th><th>Bot</th><th class="num">W</th>' +
    '<th class="num">D</th><th class="num">L</th><th class="num">League points</th><th class="num">Avg score</th></tr>' +
    rows.map((r, i) => '<tr' + (i === 0 ? ' class="champion"' : '') + '><td>' + (i + 1) + '</td><td>' +
      face(r.bot) + ' <b>' + esc(r.bot.name) + '</b> <span class="muted">' + esc(r.bot.blurb) + '</span></td>' +
      '<td class="num">' + r.w + '</td><td class="num">' + r.d + '</td><td class="num">' + r.l +
      '</td><td class="num">' + r.points + '</td><td class="num">' + (r.scoreSum / r.duels).toFixed(1) +
      '</td></tr>').join('') + '</table>';
  renderHistory();
}

function renderHistory() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('botarena-history') || '[]'); } catch { list = []; }
  $('historyList').innerHTML = list.length
    ? '<table>' + list.map((h) => '<tr><td>seed ' + h.seed + '</td><td>' + esc(botById(h.botA).name) +
      ' vs ' + esc(botById(h.botB).name) + '</td><td>' + h.totals[h.botA] + ' : ' + h.totals[h.botB] +
      '</td><td>' + (h.winner ? '🏆 ' + esc(botById(h.winner).name) : 'draw') +
      '</td><td class="muted">hash ' + h.hash + '</td></tr>').join('') + '</table>'
    : '<p class="muted">No duels yet — run one in the Arena.</p>';
}

// ---------- version comparison ----------
function runCompare() {
  const botX = botById($('compareX').value);
  const botY = botById($('compareY').value);
  const opponents = ['sprint', 'marge', 'zufall-fix'].map(botById);
  const seeds = $('compareSeeds').value.split(/[,\s]+/).filter(Boolean).map(Number).filter(Number.isFinite);
  let sumX = 0, sumY = 0, winsX = 0, winsY = 0, draws = 0;
  const changed = [];
  const rows = [];
  for (const opp of opponents) {
    for (const seed of seeds) {
      const logX = playDuel(seed, botX, opp);
      const logY = playDuel(seed, botY, opp);
      const scoreX = logX.totals[botX.id], scoreY = logY.totals[botY.id];
      sumX += scoreX; sumY += scoreY;
      if (scoreX > scoreY) winsX++; else if (scoreY > scoreX) winsY++; else draws++;
      rows.push({ opp, seed, scoreX, scoreY, oppX: logX.totals[opp.id], oppY: logY.totals[opp.id] });
      const stepsX = duelSteps(logX), stepsY = duelSteps(logY);
      stepsX.forEach((step, i) => {
        const other = stepsY[i];
        const winX = step.winnerBot ? step.winnerBot.id : null;
        const winY = other.winnerBot ? other.winnerBot.id : null;
        const normX = winX === botX.id ? 'version' : winX;
        const normY = winY === botY.id ? 'version' : winY;
        if (normX !== normY) {
          changed.push({ opp, seed, leg: step.leg, index: step.row.index,
            size: step.row.size, ceiling: step.row.ceiling,
            x: step.winnerBot ? step.winnerBot.name : 'nobody',
            y: other.winnerBot ? other.winnerBot.name : 'nobody' });
        }
      });
    }
  }
  const delta = sumY - sumX;
  const deltaHTML = '<span class="' + (delta > 0 ? 'delta-pos' : delta < 0 ? 'delta-neg' : '') + '">' +
    (delta > 0 ? '+' : '') + delta + '</span>';
  $('compareOut').innerHTML =
    '<div class="result-banner">' + esc(botX.name) + ' ' + sumX + ' — ' + sumY + ' ' + esc(botY.name) +
    ' <span class="muted">(difference ' + deltaHTML + ' for ' + esc(botY.name) + ')</span></div>' +
    '<p class="muted">Per-duel score comparison over ' + rows.length + ' duels: ' + esc(botY.name) +
    ' scored higher in ' + winsY + ', ' + esc(botX.name) + ' in ' + winsX + ', tied ' + draws + '.</p>' +
    '<table class="grid"><tr><th>Opponent</th><th class="num">Seed</th><th class="num">' + esc(botX.name) +
    '</th><th class="num">' + esc(botY.name) + '</th><th class="num">Difference</th></tr>' +
    rows.map((r) => '<tr><td>' + face(r.opp) + ' ' + esc(r.opp.name) + '</td><td class="num">' + r.seed +
      '</td><td class="num">' + r.scoreX + ' (opp ' + r.oppX + ')</td><td class="num">' + r.scoreY +
      ' (opp ' + r.oppY + ')</td><td class="num">' + (r.scoreY - r.scoreX > 0 ? '+' : '') +
      (r.scoreY - r.scoreX) + '</td></tr>').join('') + '</table>' +
    '<h3>Orders where the result changed (' + changed.length + ')</h3>' +
    (changed.length
      ? '<div class="log"><table><tr><th>Opponent</th><th>Seed</th><th>Leg</th><th>Order</th><th>Size</th>' +
        '<th>Ceiling</th><th>Won by with ' + esc(botX.name) + '</th><th>Won by with ' + esc(botY.name) + '</th></tr>' +
        changed.slice(0, 40).map((c) => '<tr><td>' + esc(c.opp.name) + '</td><td>' + c.seed + '</td><td>' +
          c.leg + '</td><td>' + (c.index + 1) + '</td><td>' + c.size + '</td><td>' + c.ceiling +
          '</td><td>' + esc(c.x) + '</td><td>' + esc(c.y) + '</td></tr>').join('') + '</table></div>'
      : '<p class="muted">No order changed hands — the versions played identically on these seeds.</p>');
}

// ---------- wiring ----------
function fillBotSelects() {
  const options = BOTS.map((bot) => '<option value="' + bot.id + '">' + face(bot) + ' ' + esc(bot.name) + '</option>').join('');
  for (const id of ['botA', 'botB', 'replayBotA', 'replayBotB', 'compareX', 'compareY']) $(id).innerHTML = options;
  $('botA').value = 'taktik'; $('botB').value = 'sprint';
  $('compareX').value = 'taktik'; $('compareY').value = 'taktik-v2';
}

function showScreen(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  if (name === 'leaderboard') runLeague();
}

function init() {
  fillBotSelects();
  document.querySelectorAll('.tab').forEach((tab) =>
    tab.addEventListener('click', () => showScreen(tab.dataset.screen)));
  $('muteBtn').addEventListener('click', () => {
    setMuted(!isMuted());
    $('muteBtn').textContent = isMuted() ? '🔇' : '🔊';
  });
  $('newDuelBtn').addEventListener('click', newDuel);
  $('botA').addEventListener('change', newDuel);
  $('botB').addEventListener('change', newDuel);
  $('playBtn').addEventListener('click', togglePlay);
  $('stepFwdBtn').addEventListener('click', () => { stopLive(); stepLive(1); });
  $('stepBackBtn').addEventListener('click', () => { stopLive(); stepLive(-1, true); });
  $('loadReplayBtn').addEventListener('click', () => {
    const seed = Math.max(0, Math.floor(Number($('replaySeed').value) || 0));
    openReplay(playDuel(seed, botById($('replayBotA').value), botById($('replayBotB').value)), 0);
  });
  $('replayPrev').addEventListener('click', () => { replay.at = Math.max(0, replay.at - 1); renderReplay(); });
  $('replayNext').addEventListener('click', () => {
    replay.at = Math.min(replay.steps.length, replay.at + 1); soundBid(); renderReplay();
  });
  $('replayScrub').addEventListener('input', (e) => { replay.at = Number(e.target.value); renderReplay(); });
  $('rerunLeagueBtn').addEventListener('click', runLeague);
  $('runCompareBtn').addEventListener('click', runCompare);
  $('exportBtn').addEventListener('click', () => {
    $('logText').value = exportDuelLogJSON(live.log);
    $('ioStatus').textContent = 'exported seed ' + live.log.seed + ' · hash ' + live.log.hash;
  });
  $('downloadBtn').addEventListener('click', () => {
    if (!$('logText').value) $('logText').value = exportDuelLogJSON(live.log);
    const blob = new Blob([$('logText').value], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-duel-seed' + live.log.seed + '-' + live.log.hash + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('importBtn').addEventListener('click', () => {
    try {
      const log = importDuelLogJSON($('logText').value);
      $('ioStatus').textContent = 'imported seed ' + log.seed + ' · hash ' + log.hash + ' ✓';
      showScreen('replay');
      openReplay(log, 0);
    } catch (err) {
      $('ioStatus').textContent = 'import refused: ' + err.message;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.key === 'ArrowRight') { stopLive(); stepLive(1); }
    if (e.key === 'ArrowLeft') { stopLive(); stepLive(-1, true); }
  });

  newDuel();
  runCompare();

  // Screenshot states: ?shot=live|replay|leaderboard|compare&seed=7
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot) {
    const seed = Math.max(0, Math.floor(Number(params.get('seed')) || 7));
    $('seedInput').value = seed;
    $('replaySeed').value = seed;
    newDuel();
    if (shot === 'live') { live.at = 14; renderLive(); }
    if (shot === 'replay') { showScreen('replay'); openReplay(live.log, 44); }
    window.scrollTo(0, 0);
    if (shot === 'leaderboard') showScreen('leaderboard');
    if (shot === 'compare') { showScreen('compare'); runCompare(); }
  }
  // Determinism probe for headless tests.
  window.__botarena = { playDuel, BOTS, live, replay };
}

init();
